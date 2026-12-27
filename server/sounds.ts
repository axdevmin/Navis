import { randomUUID } from "crypto";
import * as fs from "fs-extra";
import * as path from "path";
import type { Settings } from "./settings";
import { parseYouTubeLink } from "./youtube-links";

/** Une musique, une ambiance qui tourne en boucle, ou un son bref. */
export type SoundUsage = "music" | "ambience" | "effect";
export type SoundKind = "video" | "playlist" | "file";

export type SoundItem = {
  id: string;
  kind: SoundKind;
  usage: SoundUsage;
  title: string;
  /** Identifiant YouTube, ou nom du fichier dans `files/sounds`. */
  source: string;
  isFavorite: boolean;
  /** À proposer quand un combat commence. */
  isCombat: boolean;
  /** Cartes auxquelles le MJ l'a lié. */
  mapIds: Array<string>;
};

export const MIXER_CHANNELS = [
  "master",
  "music",
  "weather",
  "ambience",
  "effects",
] as const;
export type MixerChannel = typeof MIXER_CHANNELS[number];
export type Mixer = Record<MixerChannel, { volume: number; isMuted: boolean }>;

/** Qui fait sortir le son : le MJ, le plateau, ou tous les écrans des joueurs. */
export const SOUND_OUTPUTS = ["dm", "board", "players"] as const;
export type SoundOutput = typeof SOUND_OUTPUTS[number];

export type SoundState = {
  music: {
    itemId: string;
    isPlaying: boolean;
    /** Secondes déjà jouées à `since`. */
    position: number;
    since: number;
  } | null;
  /** Change quand il faut relancer, reprendre ou déplacer la musique. */
  musicRevision: number;
  /** Compte les « suivant » (+1) et « précédent » (−1) d'une playlist. */
  skips: number;
  /** Sons fournis (« fire ») ou ajoutés (identifiant du son). */
  ambiences: Array<string>;
  /** Les derniers sons brefs, du plus ancien au plus récent. */
  effects: Array<{ id: number; sound: string }>;
  /** Numéro du dernier son bref ; ne redescend pas si on en supprime un. */
  lastEffectId: number;
  isWeatherOn: boolean;
  /** La musique baisse pendant un effet. */
  isDucking: boolean;
  output: SoundOutput;
  mixer: Mixer;
  /** Dernière action du MJ sur le son. */
  changedAt: number;
};

export const defaultSoundState: SoundState = {
  music: null,
  musicRevision: 0,
  skips: 0,
  ambiences: [],
  effects: [],
  lastEffectId: 0,
  isWeatherOn: false,
  isDucking: true,
  output: "dm",
  mixer: {
    master: { volume: 0.8, isMuted: false },
    music: { volume: 0.6, isMuted: false },
    weather: { volume: 0.5, isMuted: false },
    ambience: { volume: 0.5, isMuted: false },
    effects: { volume: 0.8, isMuted: false },
  },
  changedAt: 0,
};

export const SOUND_EXTENSIONS = [
  "mp3",
  "m4a",
  "aac",
  "ogg",
  "oga",
  "opus",
  "wav",
  "flac",
  "webm",
];
export const MAX_SOUND_BYTES = 60 * 1024 * 1024;
/** Au-delà, la séance est finie : rouvrir Navis ne doit pas relancer le son. */
const FORGOTTEN_AFTER_MS = 8 * 60 * 60 * 1000;
const MAX_AMBIENCES = 8;
const KEPT_EFFECTS = 6;
/** Un son fourni avec Navis : son nom, choisi dans l'écran. */
const BUILTIN_SOUND = /^[a-z-]{2,30}$/;

export class SoundError extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}

export type SoundChange = {
  /** Lancer cette musique depuis le début. */
  play?: string;
  isPlaying?: boolean;
  /** Arrêter et oublier la musique. */
  stop?: boolean;
  skip?: number;
  ambience?: { sound: string; isOn: boolean };
  effect?: string;
  /** Couper musique, ambiances et météo d'un coup. */
  silence?: boolean;
  isWeatherOn?: boolean;
  isDucking?: boolean;
  output?: SoundOutput;
  channel?: { name: MixerChannel; volume?: number; isMuted?: boolean };
};

type Fetch = (
  url: string,
  init: { signal: AbortSignal }
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const cleanTitle = (title: string) => title.trim().slice(0, 200);

/** Les sons du MJ, et ce qui se joue en ce moment à la table. */
export class Sounds {
  private settings: Settings;
  private directory: string;
  private fetch: Fetch;
  private now: () => number;

  constructor(deps: {
    settings: Settings;
    dataDirectory: string;
    fetch?: Fetch;
    now?: () => number;
  }) {
    this.settings = deps.settings;
    // dans « files », que les sauvegardes emportent
    this.directory = path.join(deps.dataDirectory, "files", "sounds");
    this.fetch =
      deps.fetch ?? ((url, init) => (globalThis as any).fetch(url, init));
    this.now = deps.now ?? Date.now;
  }

  list(): Array<SoundItem> {
    return this.settings.get("sounds");
  }

  get(id: string): SoundItem | null {
    return this.list().find((item) => item.id === id) ?? null;
  }

  private require(id: string): SoundItem {
    const item = this.get(id);
    if (!item) throw new SoundError("Ce son n'existe plus.", 404);
    return item;
  }

  getState(): SoundState {
    const saved = this.settings.get("soundState");
    return {
      ...defaultSoundState,
      ...saved,
      mixer: { ...defaultSoundState.mixer, ...saved?.mixer },
      ...(saved && this.now() - saved.changedAt > FORGOTTEN_AFTER_MS
        ? { music: null, ambiences: [], isWeatherOn: false }
        : null),
    };
  }

  /** Secondes jouées jusqu'ici, pour un écran qui arrive en cours de route. */
  getPosition(): number {
    const { music } = this.getState();
    if (!music) return 0;
    return music.isPlaying
      ? music.position + (this.now() - music.since) / 1000
      : music.position;
  }

  private add(
    item: Omit<SoundItem, "id" | "isFavorite" | "isCombat" | "mapIds">
  ) {
    const added: SoundItem = {
      id: randomUUID(),
      isFavorite: false,
      isCombat: false,
      mapIds: [],
      ...item,
    };
    this.settings.set("sounds", [added, ...this.list()]);
    return added;
  }

  /** Ajoute une vidéo ou une playlist, après avoir vérifié qu'elle est lisible. */
  async addYouTube(
    link: string,
    prefer: "video" | "playlist"
  ): Promise<SoundItem> {
    const parsed = parseYouTubeLink(link);
    if (!parsed) {
      throw new SoundError(
        "Ce lien n'est pas une vidéo ni une playlist YouTube publique."
      );
    }
    const kind =
      parsed.playlistId && (prefer === "playlist" || !parsed.videoId)
        ? "playlist"
        : "video";
    const source = (kind === "playlist" ? parsed.playlistId : parsed.videoId)!;
    const existing = this.list().find(
      (item) => item.kind === kind && item.source === source
    );
    if (existing) return existing;

    const page =
      kind === "playlist"
        ? `https://www.youtube.com/playlist?list=${source}`
        : `https://www.youtube.com/watch?v=${source}`;
    let title = "";
    try {
      const response = await this.fetch(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
          page
        )}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (response.status === 401 || response.status === 403) {
        throw new SoundError(
          "Son auteur ne permet pas de la lire en dehors de YouTube."
        );
      }
      if (response.status === 400 || response.status === 404) {
        throw new SoundError("YouTube ne trouve pas cette vidéo ou playlist.");
      }
      if (response.ok) {
        const body = (await response.json()) as { title?: unknown };
        if (typeof body.title === "string") title = cleanTitle(body.title);
      }
    } catch (error) {
      if (error instanceof SoundError) throw error;
      // YouTube injoignable depuis le serveur : le MJ pourra la nommer
      console.error("Titre YouTube :", error);
    }
    // ajoutée deux fois pendant l'attente de YouTube
    const added = this.list().find(
      (item) => item.kind === kind && item.source === source
    );
    if (added) return added;
    return this.add({
      kind,
      source,
      usage: "music",
      title:
        title || (kind === "playlist" ? "Playlist YouTube" : "Vidéo YouTube"),
    });
  }

  async addFile(params: {
    title: string;
    extension: string;
    usage: string;
    content: Buffer;
  }): Promise<SoundItem> {
    const extension = params.extension.toLowerCase();
    if (!SOUND_EXTENSIONS.includes(extension)) {
      throw new SoundError("Ce format audio n'est pas pris en charge.");
    }
    const source = `${randomUUID()}.${extension}`;
    await fs.mkdirp(this.directory);
    await fs.writeFile(path.join(this.directory, source), params.content);
    return this.add({
      kind: "file",
      source,
      usage: isUsage(params.usage) ? params.usage : "music",
      title: cleanTitle(params.title) || "Sans titre",
    });
  }

  getFilePath(id: string): string | null {
    const item = this.get(id);
    return item?.kind === "file"
      ? path.join(this.directory, path.basename(item.source))
      : null;
  }

  update(
    id: string,
    patch: {
      title?: string;
      usage?: SoundUsage;
      isFavorite?: boolean;
      isCombat?: boolean;
      map?: { id: string; isLinked: boolean };
    }
  ): SoundItem {
    const item = this.require(id);
    const { map } = patch;
    const updated: SoundItem = {
      ...item,
      title: cleanTitle(patch.title ?? "") || item.title,
      // YouTube passe par un seul lecteur, celui de la musique
      usage: item.kind === "file" ? patch.usage ?? item.usage : "music",
      isFavorite: patch.isFavorite ?? item.isFavorite,
      isCombat: patch.isCombat ?? item.isCombat,
      mapIds: map
        ? [
            ...item.mapIds.filter((mapId) => mapId !== map.id),
            ...(map.isLinked ? [map.id] : []),
          ]
        : item.mapIds,
    };
    this.settings.set(
      "sounds",
      this.list().map((other) => (other.id === id ? updated : other))
    );
    // changé d'usage, il ne doit pas continuer à tourner sur l'ancien
    if (updated.usage !== item.usage) this.forget(id);
    return updated;
  }

  async delete(id: string): Promise<void> {
    const filePath = this.getFilePath(id);
    this.forget(id);
    this.settings.set(
      "sounds",
      this.list().filter((item) => item.id !== id)
    );
    if (filePath) await fs.remove(filePath);
  }

  private forget(id: string) {
    const state = this.getState();
    this.settings.set("soundState", {
      ...state,
      music: state.music?.itemId === id ? null : state.music,
      ambiences: state.ambiences.filter((sound) => sound !== id),
      effects: state.effects.filter(({ sound }) => sound !== id),
    });
  }

  private checkSound(sound: string, usage: SoundUsage) {
    if (this.get(sound)?.usage === usage) return;
    if (!BUILTIN_SOUND.test(sound)) {
      throw new SoundError("Ce son n'existe plus.", 404);
    }
  }

  change(change: SoundChange): SoundState {
    const state = this.getState();
    const now = this.now();
    const next: SoundState = { ...state, changedAt: now };

    if (change.play !== undefined) {
      const item = this.require(change.play);
      if (item.usage !== "music") {
        throw new SoundError("Ce son n'est pas une musique.");
      }
      next.music = {
        itemId: item.id,
        isPlaying: true,
        position: 0,
        since: now,
      };
      next.musicRevision++;
      next.skips = 0;
    }
    if (
      change.isPlaying !== undefined &&
      next.music &&
      next.music.isPlaying !== change.isPlaying
    ) {
      next.music = {
        ...next.music,
        isPlaying: change.isPlaying,
        position: this.getPosition(),
        since: now,
      };
    }
    if (change.skip && next.music) next.skips += Math.sign(change.skip);
    if (change.stop || change.silence) next.music = null;
    if (change.silence) {
      next.ambiences = [];
      next.isWeatherOn = false;
    }
    if (change.ambience) {
      const { sound, isOn } = change.ambience;
      if (isOn) this.checkSound(sound, "ambience");
      next.ambiences = [
        ...next.ambiences.filter((other) => other !== sound),
        ...(isOn ? [sound] : []),
      ].slice(-MAX_AMBIENCES);
    }
    if (change.effect !== undefined) {
      this.checkSound(change.effect, "effect");
      next.lastEffectId++;
      next.effects = [
        ...next.effects,
        { id: next.lastEffectId, sound: change.effect },
      ].slice(-KEPT_EFFECTS);
    }
    if (change.isWeatherOn !== undefined) next.isWeatherOn = change.isWeatherOn;
    if (change.isDucking !== undefined) next.isDucking = change.isDucking;
    if (change.output && change.output !== next.output) {
      next.output = change.output;
      // les écrans qui prennent le relais repartent d'où l'on en est
      next.musicRevision++;
    }
    if (change.channel) {
      const { name, volume, isMuted } = change.channel;
      const channel = next.mixer[name];
      next.mixer = {
        ...next.mixer,
        [name]: {
          volume:
            volume === undefined || !Number.isFinite(volume)
              ? channel.volume
              : Math.min(1, Math.max(0, volume)),
          isMuted: isMuted ?? channel.isMuted,
        },
      };
    }
    this.settings.set("soundState", next);
    return next;
  }
}

export const isUsage = (value: string): value is SoundUsage =>
  value === "music" || value === "ambience" || value === "effect";
