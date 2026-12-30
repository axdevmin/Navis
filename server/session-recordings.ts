import { promises as nodeFs } from "fs";
import * as path from "path";
import { randomUUID } from "crypto";
import * as fs from "fs-extra";
import type { NextcloudClient } from "./nextcloud";

/**
 * Enregistrements de séance : l'audio arrive par petits morceaux pendant la
 * partie et s'écrit aussitôt sur le disque. Un navigateur qui plante ne fait
 * perdre que les dernières secondes.
 *
 * La publication dépose la séance dans Nextcloud, là où le pipeline n8n de
 * c3po-stack la prend en charge (transcription, résumés, Outline).
 */

/** Dossier de la première table ; les autres ont chacune le leur. */
const DEFAULT_DIRECTORY = "DnD";
/** Surveillé par le pipeline : tout sous-dossier avec un média est traité. */
export const INBOX_NAME = "A traiter";
/** Le pipeline y range les séances terminées. */
const ARCHIVE_NAME = "Traitees";
/**
 * Hors du dossier surveillé. Le pipeline démarre dès qu'il voit un média, sans
 * attendre la fin du dépôt : on envoie donc ici, puis on déplace d'un coup.
 */
const STAGING_NAME = "Envoi Navis";

const AUDIO_EXTENSIONS = ["webm", "m4a", "ogg"] as const;
type AudioExtension = typeof AUDIO_EXTENSIONS[number];

export type RecordingStatus =
  | "recording"
  | "recorded"
  | "publishing"
  | "published"
  | "error";

type RecordingPart = {
  fileName: string;
  /** Nombre de morceaux déjà écrits ; le prochain attendu porte ce numéro. */
  chunks: number;
  bytes: number;
};

export type RecordingCapture = {
  id: string;
  fileName: string;
  caption: string;
  offsetSeconds: number;
};

export type SessionRecording = {
  id: string;
  /** Jour de la séance pour le MJ (AAAA-MM-JJ), pas celui du serveur. */
  date: string;
  createdAt: number;
  durationSeconds: number;
  status: RecordingStatus;
  parts: Array<RecordingPart>;
  captures: Array<RecordingCapture>;
  publishedAs: string | null;
  error: string | null;
};

export class RecordingError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Le premier fichier garde son nom nu : c'est l'ordre que lit le pipeline. */
export const publishedAudioName = (index: number, extension: string) =>
  index === 0
    ? `Enregistrement.${extension}`
    : `Enregistrement (${index}).${extension}`;

type Dependencies = {
  dataDirectory: string;
  processTask: (id: string, process: () => unknown) => Promise<any>;
  nextcloud: NextcloudClient | null;
  /** Dossier de Nextcloud qui réunit les séances de cette table. */
  remoteDirectory?: string;
};

export class SessionRecordings {
  private directory: string;
  private processTask: Dependencies["processTask"];
  private nextcloud: NextcloudClient | null;
  private remoteDirectory: string;
  private recordings = new Map<string, SessionRecording>();

  constructor({
    dataDirectory,
    processTask,
    nextcloud,
    remoteDirectory = DEFAULT_DIRECTORY,
  }: Dependencies) {
    this.directory = path.join(dataDirectory, "session-recordings");
    this.processTask = processTask;
    this.nextcloud = nextcloud;
    this.remoteDirectory = remoteDirectory;
    fs.mkdirpSync(this.directory);

    for (const entry of fs.readdirSync(this.directory)) {
      const metaPath = path.join(this.directory, entry, "meta.json");
      if (!fs.existsSync(metaPath)) continue;
      try {
        const recording: SessionRecording = fs.readJSONSync(metaPath);
        if (recording.status === "publishing") {
          recording.status = "error";
          recording.error =
            "Le serveur a redémarré pendant l'envoi. Relancez la publication.";
        }
        this.recordings.set(recording.id, recording);
      } catch (err) {
        console.error(`Enregistrement illisible : ${metaPath}`, err);
      }
    }
  }

  /** Vaut pour le prochain envoi ; celui en cours finit où il a commencé. */
  configure(
    deps: Required<Pick<Dependencies, "nextcloud" | "remoteDirectory">>
  ) {
    this.nextcloud = deps.nextcloud;
    this.remoteDirectory = deps.remoteDirectory;
  }

  get canPublish() {
    return this.nextcloud !== null;
  }

  list(): Array<SessionRecording> {
    return Array.from(this.recordings.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    );
  }

  get(id: string): SessionRecording {
    const recording = this.recordings.get(id);
    if (!recording) {
      throw new RecordingError(
        404,
        "ERR_RECORDING_NOT_FOUND",
        "Cet enregistrement n'existe pas."
      );
    }
    return recording;
  }

  private directoryOf(id: string) {
    return path.join(this.directory, id);
  }

  private async save(recording: SessionRecording) {
    const target = path.join(this.directoryOf(recording.id), "meta.json");
    // écrit à côté puis renomme : jamais de fichier à moitié écrit
    await fs.writeJSON(`${target}.tmp`, recording, { spaces: 2 });
    await fs.rename(`${target}.tmp`, target);
  }

  private update<T>(
    id: string,
    process: (recording: SessionRecording) => Promise<T>
  ): Promise<T> {
    return this.processTask(`recording:${id}`, async () => {
      const recording = this.get(id);
      const result = await process(recording);
      await this.save(recording);
      return result;
    });
  }

  private assertEditable(recording: SessionRecording) {
    if (recording.status === "publishing" || recording.status === "published") {
      throw new RecordingError(
        409,
        "ERR_RECORDING_LOCKED",
        "Cette séance est déjà publiée ou en cours d'envoi."
      );
    }
  }

  async create(date: string): Promise<SessionRecording> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new RecordingError(422, "ERR_INVALID_DATE", "Date invalide.");
    }
    const recording: SessionRecording = {
      id: randomUUID(),
      date,
      createdAt: Date.now(),
      durationSeconds: 0,
      status: "recording",
      parts: [],
      captures: [],
      publishedAs: null,
      error: null,
    };
    await fs.mkdirp(path.join(this.directoryOf(recording.id), "captures"));
    await this.save(recording);
    this.recordings.set(recording.id, recording);
    return recording;
  }

  addPart(id: string, extension: string): Promise<{ part: number }> {
    if (!AUDIO_EXTENSIONS.includes(extension as AudioExtension)) {
      throw new RecordingError(
        422,
        "ERR_UNSUPPORTED_AUDIO",
        `Format audio non pris en charge : ${extension}.`
      );
    }
    return this.update(id, async (recording) => {
      this.assertEditable(recording);
      const part = recording.parts.length;
      const fileName = `partie-${String(part + 1).padStart(
        2,
        "0"
      )}.${extension}`;
      await fs.writeFile(path.join(this.directoryOf(id), fileName), "");
      recording.parts.push({ fileName, chunks: 0, bytes: 0 });
      recording.status = "recording";
      recording.error = null;
      return { part };
    });
  }

  /**
   * Ajoute un morceau à la fin d'un fichier. Les morceaux se suivent : un
   * numéro déjà vu est un renvoi après coupure réseau (ignoré), un numéro en
   * avance signale un trou (refusé, il rendrait la suite illisible).
   */
  appendChunk(
    id: string,
    partIndex: number,
    sequence: number,
    chunk: Buffer,
    durationSeconds: number
  ): Promise<{ nextSequence: number }> {
    return this.update(id, async (recording) => {
      this.assertEditable(recording);
      const part = recording.parts[partIndex];
      if (!part) {
        throw new RecordingError(
          404,
          "ERR_PART_NOT_FOUND",
          "Fichier audio inconnu."
        );
      }
      if (sequence > part.chunks) {
        throw new RecordingError(
          409,
          "ERR_CHUNK_GAP",
          `Morceau ${part.chunks} attendu, ${sequence} reçu.`
        );
      }
      if (sequence === part.chunks) {
        const filePath = path.join(this.directoryOf(id), part.fileName);
        // Une écriture interrompue laisserait des octets en trop : on repart
        // toujours de la taille connue.
        const file = await nodeFs.open(filePath, "r+");
        try {
          await file.truncate(part.bytes);
          await file.write(new Uint8Array(chunk), 0, chunk.length, part.bytes);
        } finally {
          await file.close();
        }
        part.chunks += 1;
        part.bytes += chunk.length;
        if (Number.isFinite(durationSeconds)) {
          recording.durationSeconds = Math.max(
            recording.durationSeconds,
            Math.round(durationSeconds)
          );
        }
      }
      return { nextSequence: part.chunks };
    });
  }

  finish(id: string): Promise<SessionRecording> {
    return this.update(id, async (recording) => {
      if (recording.status === "recording") {
        recording.status = "recorded";
      }
      return recording;
    });
  }

  addCapture(
    id: string,
    image: Buffer,
    params: { caption: string; offsetSeconds: number }
  ): Promise<RecordingCapture> {
    // Le navigateur n'envoie que du JPEG : on le vérifie avant de publier.
    if (image.length < 3 || image.readUIntBE(0, 3) !== 0xffd8ff) {
      throw new RecordingError(
        422,
        "ERR_INVALID_IMAGE",
        "La capture n'est pas une image JPEG."
      );
    }
    return this.update(id, async (recording) => {
      this.assertEditable(recording);
      const captureId = randomUUID();
      const capture: RecordingCapture = {
        id: captureId,
        fileName: `${captureId}.jpg`,
        caption: params.caption.slice(0, 200),
        offsetSeconds: Math.max(0, Math.round(params.offsetSeconds) || 0),
      };
      await fs.writeFile(this.capturePath(id, capture), new Uint8Array(image));
      recording.captures.push(capture);
      return capture;
    });
  }

  private capturePath(id: string, capture: RecordingCapture) {
    return path.join(this.directoryOf(id), "captures", capture.fileName);
  }

  private findCapture(recording: SessionRecording, captureId: string) {
    const capture = recording.captures.find((item) => item.id === captureId);
    if (!capture) {
      throw new RecordingError(
        404,
        "ERR_CAPTURE_NOT_FOUND",
        "Cette capture n'existe pas."
      );
    }
    return capture;
  }

  getCapturePath(id: string, captureId: string): string {
    const recording = this.get(id);
    return this.capturePath(id, this.findCapture(recording, captureId));
  }

  updateCapture(id: string, captureId: string, caption: string) {
    return this.update(id, async (recording) => {
      this.assertEditable(recording);
      const capture = this.findCapture(recording, captureId);
      capture.caption = caption.slice(0, 200);
      return capture;
    });
  }

  deleteCapture(id: string, captureId: string): Promise<void> {
    return this.update(id, async (recording) => {
      this.assertEditable(recording);
      const capture = this.findCapture(recording, captureId);
      await fs.remove(this.capturePath(id, capture));
      recording.captures = recording.captures.filter(
        (item) => item !== capture
      );
    });
  }

  delete(id: string): Promise<void> {
    return this.processTask(`recording:${id}`, async () => {
      const recording = this.get(id);
      if (recording.status === "publishing") {
        this.assertEditable(recording);
      }
      this.recordings.delete(id);
      await fs.remove(this.directoryOf(id));
    });
  }

  /** Rend la main aussitôt ; l'avancement se lit dans `status`. */
  async publish(id: string): Promise<SessionRecording> {
    const nextcloud = this.nextcloud;
    if (nextcloud === null) {
      throw new RecordingError(
        409,
        "ERR_NEXTCLOUD_NOT_CONFIGURED",
        "Nextcloud n'est pas relié à cette table."
      );
    }
    const recording = await this.update(id, async (recording) => {
      this.assertEditable(recording);
      if (!recording.parts.some((part) => part.bytes > 0)) {
        throw new RecordingError(
          422,
          "ERR_EMPTY_RECORDING",
          "Cet enregistrement ne contient aucun son."
        );
      }
      recording.status = "publishing";
      recording.error = null;
      return recording;
    });

    this.upload(nextcloud, recording)
      .then((publishedAs) =>
        this.update(id, async (recording) => {
          recording.status = "published";
          recording.publishedAs = publishedAs;
        })
      )
      .catch((err) => {
        console.error(`Publication de la séance ${id} échouée`, err);
        return this.update(id, async (recording) => {
          recording.status = "error";
          recording.error = err instanceof Error ? err.message : String(err);
        });
      })
      .catch((err) => console.error(err));

    return recording;
  }

  private async upload(
    nextcloud: NextcloudClient,
    recording: SessionRecording
  ): Promise<string> {
    const directory = this.directoryOf(recording.id);
    const remote = this.remoteDirectory;
    const inbox = `${remote}/${INBOX_NAME}`;
    const staging = `${remote}/${STAGING_NAME}/${recording.id}`;

    // reste éventuel d'un envoi interrompu de cette même séance
    await nextcloud.remove(staging);
    await nextcloud.ensureDirectory(staging);

    const parts = recording.parts.filter((part) => part.bytes > 0);
    for (const [index, part] of parts.entries()) {
      const extension = path.extname(part.fileName).slice(1);
      await nextcloud.putFile(
        `${staging}/${publishedAudioName(index, extension)}`,
        path.join(directory, part.fileName)
      );
    }

    if (recording.captures.length > 0) {
      await nextcloud.ensureDirectory(`${staging}/captures`);
      const captures = [...recording.captures].sort(
        (a, b) => a.offsetSeconds - b.offsetSeconds
      );
      const manifest: Array<{
        fichier: string;
        legende: string;
        instant_s: number;
      }> = [];
      for (const [index, capture] of captures.entries()) {
        const fileName = `capture-${String(index + 1).padStart(2, "0")}.jpg`;
        await nextcloud.putFile(
          `${staging}/captures/${fileName}`,
          this.capturePath(recording.id, capture)
        );
        manifest.push({
          fichier: fileName,
          legende: capture.caption,
          instant_s: capture.offsetSeconds,
        });
      }
      await nextcloud.putText(
        `${staging}/captures/captures.json`,
        JSON.stringify(manifest, null, 2)
      );
    }

    await nextcloud.ensureDirectory(inbox);
    // Le pipeline range ses transcripts par nom de dossier : réutiliser celui
    // d'une séance déjà traitée ferait croire que celle-ci l'est aussi.
    for (let attempt = 1; attempt <= 50; attempt++) {
      const name =
        attempt === 1 ? recording.date : `${recording.date}-${attempt}`;
      if (
        (await nextcloud.exists(`${inbox}/${name}`)) ||
        (await nextcloud.exists(`${remote}/${ARCHIVE_NAME}/${name}`))
      ) {
        continue;
      }
      if (await nextcloud.move(staging, `${inbox}/${name}`)) {
        return `${inbox}/${name}`;
      }
    }
    throw new Error(`Trop de séances portent déjà la date ${recording.date}.`);
  }
}
