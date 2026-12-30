import { spawn } from "child_process";
import * as fs from "fs-extra";
import * as path from "path";

export type Track = {
  /** Identifiant de la vidéo YouTube. */
  id: string;
  title: string;
  /** Secondes ; 0 quand YouTube ne l'a pas dit. */
  duration: number;
};

export type AudioStatus =
  | { type: "missing" }
  | { type: "loading"; progress: number }
  | { type: "ready" }
  | {
      type: "error";
      message: string;
      /** Cette vidéo seule est en cause : une playlist peut passer à la suivante. */
      isTrackFault: boolean;
    };

type RunResult = { code: number | null; stdout: string; stderr: string };
/** Lance yt-dlp ; rejette avec `ENOENT` quand il n'est pas installé. */
export type Run = (
  args: Array<string>,
  options: { timeoutMs: number; onLine?: (line: string) => void }
) => Promise<RunResult>;

export class YouTubeAudioError extends Error {
  isTrackFault: boolean;
  constructor(message: string, isTrackFault = false) {
    super(message);
    this.isTrackFault = isTrackFault;
  }
}

const MAX_TRACKS = 300;
const MAX_CACHE_BYTES = 3 * 1024 * 1024 * 1024;
const LIST_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;
const VIDEO_ID = /^[\w-]{11}$/;
const EXTENSIONS = ["m4a", "webm", "mp3", "ogg", "opus", "mp4"];
const PROGRESS = "navis-progress:";
/**
 * Le m4a se lit partout. Une ambiance de dix heures y pèserait trop : elle
 * passe alors dans la qualité la plus légère.
 */
const FORMAT =
  "bestaudio[ext=m4a][filesize<?200M]/worstaudio[filesize<?400M]/worst[filesize<?400M]";

const COMMON_ARGS = [
  // les réglages personnels de la machine ne doivent pas s'en mêler
  "--ignore-config",
  "--no-warnings",
  // YouTube demande d'exécuter son JavaScript ; Node est déjà là
  "--js-runtimes",
  `node:${process.execPath}`,
];

export const createRun =
  (binary: string): Run =>
  (args, { timeoutMs, onLine }) =>
    new Promise((resolve, reject) => {
      const child = spawn(binary, args, {
        stdio: ["ignore", "pipe", "pipe"],
        timeout: timeoutMs,
      });
      let stdout = "";
      let stderr = "";
      let pending = "";
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
        if (!onLine) {
          stdout += chunk;
          return;
        }
        const lines = (pending + chunk).split("\n");
        pending = lines.pop() ?? "";
        lines.forEach(onLine);
      });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
        stderr = (stderr + chunk).slice(-8000);
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    });

/** Ce que yt-dlp a répondu, dit au MJ. */
export const explainFailure = (stderr: string): YouTubeAudioError => {
  const has = (pattern: RegExp) => pattern.test(stderr);
  if (has(/confirm you.re not a bot|HTTP Error 429|Too Many Requests/i)) {
    return new YouTubeAudioError(
      "YouTube refuse pour l'instant les demandes de ce serveur. Réessayez plus tard, ou importez le fichier audio."
    );
  }
  if (has(/confirm your age|age.restricted/i)) {
    return new YouTubeAudioError(
      "Cette vidéo est réservée aux adultes connectés à YouTube.",
      true
    );
  }
  if (
    has(/private video|video unavailable|not available|removed|terminated/i)
  ) {
    return new YouTubeAudioError(
      "Cette vidéo n'existe plus, est privée, ou n'est pas disponible ici.",
      true
    );
  }
  if (has(/live event|premieres in/i)) {
    return new YouTubeAudioError("Cette vidéo n'a pas encore commencé.", true);
  }
  if (has(/requested format is not available/i)) {
    return new YouTubeAudioError(
      "Cette vidéo est trop longue pour être diffusée par le serveur.",
      true
    );
  }
  return new YouTubeAudioError(
    "Le serveur n'a pas pu récupérer cette musique. Réessayez, ou importez le fichier audio."
  );
};

const toError = (error: any): YouTubeAudioError => {
  if (error instanceof YouTubeAudioError) return error;
  if (error?.code === "ENOENT") {
    return new YouTubeAudioError(
      "yt-dlp n'est pas installé sur le serveur : lui seul permet de diffuser YouTube."
    );
  }
  console.error("yt-dlp :", error);
  return explainFailure("");
};

const toTrack = (entry: any): Track | null => {
  if (typeof entry?.id !== "string" || !VIDEO_ID.test(entry.id)) return null;
  // une vidéo retirée garde sa place dans la liste, sans son titre
  if (/^\[(private|deleted) video\]$/i.test(entry.title ?? "")) return null;
  return {
    id: entry.id,
    title: String(entry.title ?? "Sans titre").slice(0, 200),
    duration:
      Number.isFinite(entry.duration) && entry.duration > 0
        ? entry.duration
        : 0,
  };
};

export type YouTubeAudioListener = {
  /** L'état d'une piste a changé. */
  onChange?: (id: string) => void;
  /** Pistes à ne pas effacer quand la place manque. */
  getKept?: () => Array<string>;
};

/**
 * La piste audio des vidéos YouTube, gardée sur le serveur le temps de servir.
 * Hors de « files » : les sauvegardes n'ont pas à l'emporter. Commune à toutes
 * les tables : la même musique n'est gardée qu'une fois.
 */
export class YouTubeAudio {
  private directory: string;
  private run: Run;
  private maxCacheBytes: number;
  private statuses = new Map<string, AudioStatus>();
  private queue: Array<string> = [];
  private isBusy = false;
  private listeners = new Set<YouTubeAudioListener>();

  constructor(deps: {
    dataDirectory: string;
    run?: Run;
    maxCacheBytes?: number;
  }) {
    this.directory = path.join(deps.dataDirectory, "cache", "youtube");
    this.run = deps.run ?? createRun(process.env.YT_DLP_PATH || "yt-dlp");
    this.maxCacheBytes = deps.maxCacheBytes ?? MAX_CACHE_BYTES;
  }

  /** Rend de quoi cesser d'écouter. */
  listen(listener: YouTubeAudioListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Les titres d'une playlist, ou le seul d'une vidéo. */
  async listTracks(
    kind: "video" | "playlist",
    source: string
  ): Promise<Array<Track>> {
    const url =
      kind === "playlist"
        ? `https://www.youtube.com/playlist?list=${source}`
        : `https://www.youtube.com/watch?v=${source}`;
    let result: RunResult;
    try {
      result = await this.run(
        [
          ...COMMON_ARGS,
          "--dump-single-json",
          "--flat-playlist",
          "--playlist-end",
          String(MAX_TRACKS),
          "--",
          url,
        ],
        { timeoutMs: LIST_TIMEOUT_MS }
      );
      if (result.code !== 0) throw explainFailure(result.stderr);
      const body = JSON.parse(result.stdout);
      const entries: Array<any> = kind === "playlist" ? body.entries : [body];
      return entries
        .map(toTrack)
        .filter((track): track is Track => track !== null);
    } catch (error) {
      throw toError(error);
    }
  }

  getFilePath(id: string): string | null {
    if (!VIDEO_ID.test(id)) return null;
    return (
      EXTENSIONS.map((extension) =>
        path.join(this.directory, `${id}.${extension}`)
      ).find((filePath) => fs.existsSync(filePath)) ?? null
    );
  }

  getStatus(id: string): AudioStatus {
    const status = this.statuses.get(id);
    if (status) return status;
    return this.getFilePath(id) ? { type: "ready" } : { type: "missing" };
  }

  private setStatus(id: string, status: AudioStatus | null) {
    if (status) this.statuses.set(id, status);
    else this.statuses.delete(id);
    this.listeners.forEach(({ onChange }) => {
      try {
        onChange?.(id);
      } catch (err) {
        // le souci d'une table ne doit pas priver les autres de leur musique
        console.error("Musique :", err);
      }
    });
  }

  /** Prépare une piste ; `isUrgent` la fait passer devant les autres. */
  prepare(id: string, isUrgent = false) {
    if (!VIDEO_ID.test(id)) return;
    const { type } = this.getStatus(id);
    if (type === "ready") {
      // la plus anciennement écoutée part la première
      const filePath = this.getFilePath(id);
      const now = new Date();
      if (filePath) fs.utimes(filePath, now, now).catch(console.error);
      return;
    }
    if (type === "loading") {
      if (isUrgent && this.queue.includes(id)) {
        this.queue = [id, ...this.queue.filter((other) => other !== id)];
      }
      return;
    }
    if (isUrgent) this.queue.unshift(id);
    else this.queue.push(id);
    this.setStatus(id, { type: "loading", progress: 0 });
    this.work();
  }

  private async work() {
    if (this.isBusy) return;
    this.isBusy = true;
    // une seule à la fois : le serveur est petit, et YouTube se méfie
    for (let id = this.queue.shift(); id; id = this.queue.shift()) {
      try {
        await this.download(id);
        this.setStatus(id, null);
        await this.prune().catch(console.error);
      } catch (error) {
        const { message, isTrackFault } = toError(error);
        this.setStatus(id, { type: "error", message, isTrackFault });
      }
    }
    this.isBusy = false;
  }

  private async download(id: string) {
    // à part : un fichier incomplet ne doit jamais être servi
    const temporary = path.join(this.directory, "partial", id);
    await fs.emptyDir(temporary);
    try {
      let shown = 0;
      const { code, stderr } = await this.run(
        [
          ...COMMON_ARGS,
          "--no-playlist",
          "--match-filters",
          "!is_live",
          "--format",
          FORMAT,
          "--newline",
          "--progress",
          "--progress-template",
          `download:${PROGRESS}%(progress._percent_str)s`,
          "--paths",
          temporary,
          "--output",
          "%(id)s.%(ext)s",
          "--",
          `https://www.youtube.com/watch?v=${id}`,
        ],
        {
          timeoutMs: DOWNLOAD_TIMEOUT_MS,
          onLine: (line) => {
            const at = line.indexOf(PROGRESS);
            if (at === -1) return;
            const progress = parseFloat(line.slice(at + PROGRESS.length)) / 100;
            // chaque pas est envoyé à tous les écrans : pas à chaque ligne
            if (!(progress >= shown + 0.05)) return;
            shown = progress;
            this.setStatus(id, { type: "loading", progress });
          },
        }
      );
      if (code !== 0) throw explainFailure(stderr);
      const name = (await fs.readdir(temporary)).find((file) =>
        EXTENSIONS.some((extension) => file === `${id}.${extension}`)
      );
      // écartée par le filtre, yt-dlp ne le tient pas pour une erreur
      if (!name) {
        throw new YouTubeAudioError(
          "Une diffusion en direct ne peut pas passer par le serveur.",
          true
        );
      }
      await fs.move(
        path.join(temporary, name),
        path.join(this.directory, name),
        { overwrite: true }
      );
    } finally {
      await fs.remove(temporary).catch(console.error);
    }
  }

  private async prune() {
    const kept = new Set(
      Array.from(this.listeners).flatMap(({ getKept }) => getKept?.() ?? [])
    );
    const names = (await fs.readdir(this.directory)).filter(
      (name) => name !== "partial"
    );
    const files = await Promise.all(
      names.map(async (name) => {
        const filePath = path.join(this.directory, name);
        const { size, mtimeMs } = await fs.stat(filePath);
        return { id: path.parse(name).name, filePath, size, mtimeMs };
      })
    );
    let total = files.reduce((sum, { size }) => sum + size, 0);
    for (const file of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (total <= this.maxCacheBytes) return;
      if (kept.has(file.id)) continue;
      await fs.remove(file.filePath);
      total -= file.size;
    }
  }
}
