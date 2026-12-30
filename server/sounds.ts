import { randomUUID } from "crypto";
import * as fs from "fs-extra";
import * as path from "path";
import isEqual from "lodash/isEqual";
import omit from "lodash/omit";
import pick from "lodash/pick";
import uniqBy from "lodash/uniqBy";
import type { Settings } from "./settings";
import {
  DEFAULT_MOODS,
  MAX_MOOD_NAME_LENGTH,
  MAX_MOODS,
  renewSounds,
  renewVolumes,
  SoundMood,
} from "./sound-moods";
import { parseYouTubeLink } from "./youtube-links";
import type { AudioStatus, Track, YouTubeAudio } from "./youtube-audio";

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
  /** Titres d'une playlist, dès que YouTube les a donnés. */
  tracks?: Array<Track>;
  /** Secondes, pour un fichier dont le navigateur a su lire la durée. */
  duration?: number;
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

export type PlayedEffect = {
  id: number;
  sound: string;
  /** Coupé avant sa fin : l'écran qui le joue l'arrête. */
  isStopped?: boolean;
};

/** Ce qui tourne sur une carte : elle le retrouve quand on la projette. */
export type MapAmbience = Pick<SoundState, "ambiences" | "ambienceVolumes">;

export type SoundState = {
  music: {
    itemId: string;
    /** Vidéo YouTube en cours ; null pour un fichier. */
    trackId: string | null;
    /** Gardé à part : actualiser la playlist peut le retirer pendant qu'il joue. */
    track?: Track | null;
    isPlaying: boolean;
    /** Secondes déjà jouées à `since`. */
    position: number;
    since: number;
  } | null;
  /** Change quand il faut relancer, reprendre ou déplacer la musique. */
  musicRevision: number;
  /** Sons fournis (« fire ») ou ajoutés (identifiant du son). */
  ambiences: Array<string>;
  /** Le volume choisi pour un son, retrouvé quand on le relance. */
  ambienceVolumes: Record<string, number>;
  /** Les derniers sons brefs, du plus ancien au plus récent. */
  effects: Array<PlayedEffect>;
  /** Numéro du dernier son bref ; ne redescend pas si on en supprime un. */
  lastEffectId: number;
  isWeatherOn: boolean;
  /** La musique baisse pendant un effet. */
  isDucking: boolean;
  output: SoundOutput;
  /** Les joueurs lisent le nom de ce qu'ils entendent. */
  isTitleShown: boolean;
  mixer: Mixer;
  /** Dernière action du MJ sur le son. */
  changedAt: number;
};

export const defaultSoundState: SoundState = {
  music: null,
  musicRevision: 0,
  ambiences: [],
  ambienceVolumes: {},
  effects: [],
  lastEffectId: 0,
  isWeatherOn: false,
  isDucking: true,
  output: "dm",
  isTitleShown: true,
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
/** Assez pour arrêter un long bruitage après en avoir lancé bien d'autres. */
const KEPT_EFFECTS = 30;
/** Tous, ou seulement ceux de ce son. */
const stopEffects = (effects: ReadonlyArray<PlayedEffect>, sound?: string) =>
  effects.map((effect) =>
    sound === undefined || effect.sound === sound
      ? { ...effect, isStopped: true }
      : effect
  );
/** Passé ce début, « précédent » reprend le titre au lieu d'en changer. */
const RESTART_AFTER_SECONDS = 5;
/** Vidéos retirées à la suite avant de renoncer à une playlist. */
const MAX_SKIPPED = 5;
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
  /** Avec `play` : commencer à ce titre de la playlist. */
  track?: string;
  isPlaying?: boolean;
  /** Arrêter et oublier la musique. */
  stop?: boolean;
  skip?: number;
  /** Aller à cette seconde du titre. */
  seek?: number;
  ambience?: { sound: string; isOn: boolean };
  /** Sans effet sur un son arrêté entre-temps : il ne repart pas. */
  ambienceVolume?: { sound: string; volume: number };
  /** Une ambiance prête remplace les ambiances en cours, ou s'arrête. */
  mood?: { id: string; isOn: boolean };
  effect?: string;
  /** Coupe ce bruitage, lancé une ou plusieurs fois. */
  stopEffect?: string;
  /** Couper musique, ambiances, bruitages et météo d'un coup. */
  silence?: boolean;
  /** Relancer les ambiances de la carte projetée. */
  resumeMap?: boolean;
  isWeatherOn?: boolean;
  isDucking?: boolean;
  output?: SoundOutput;
  isTitleShown?: boolean;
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
  private youTube: YouTubeAudio;
  private timer: NodeJS.Timeout | null = null;
  private stopListening: () => void;
  private skipped = 0;
  /** Le son a changé sans que le MJ agisse : piste prête, titre suivant… */
  onChange: (resource: "Query.soundState" | "Query.soundLibrary") => void =
    () => undefined;

  constructor(deps: {
    settings: Settings;
    dataDirectory: string;
    youTube: YouTubeAudio;
    fetch?: Fetch;
    now?: () => number;
  }) {
    this.settings = deps.settings;
    // dans « files », que les sauvegardes emportent
    this.directory = path.join(deps.dataDirectory, "files", "sounds");
    this.fetch =
      deps.fetch ?? ((url, init) => (globalThis as any).fetch(url, init));
    this.now = deps.now ?? Date.now;
    this.youTube = deps.youTube;
    this.stopListening = this.youTube.listen({
      onChange: (id) => this.onTrackChange(id),
      getKept: () => {
        const { music } = this.getState();
        const next = this.getNeighbour(1);
        return [music?.trackId, next?.id].filter((id): id is string => !!id);
      },
    });
    // Navis redémarre au milieu d'une musique
    this.follow();
  }

  close() {
    this.stopListening();
    this.clearTimer();
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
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
    const music = saved?.music ?? null;
    const item = music ? this.get(music.itemId) : null;
    // enregistrée avant que le serveur ne diffuse YouTube : à relancer
    const isKnown = item !== null && (item.kind === "file" || !!music!.trackId);
    return {
      ...defaultSoundState,
      ...saved,
      ambiences: renewSounds(saved?.ambiences ?? []),
      ambienceVolumes: renewVolumes(saved?.ambienceVolumes ?? {}),
      music: isKnown ? music : null,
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

  /**
   * Une vidéo est une playlist d'un seul titre ; un fichier n'en a pas. Un
   * titre mis deux fois ne compte qu'une : on le retrouve par sa vidéo, et la
   * playlist repartirait sans fin de sa première place.
   */
  getTracks(item: SoundItem): Array<Track> {
    if (item.kind === "file") return [];
    if (item.tracks && item.tracks.length > 0) {
      return uniqBy(item.tracks, ({ id }) => id);
    }
    return item.kind === "video"
      ? [{ id: item.source, title: item.title, duration: 0 }]
      : [];
  }

  /** Ce qui se joue, et où en est sa piste. */
  getPlaying(): {
    item: SoundItem;
    track: Track | null;
    isPlaying: boolean;
    status: AudioStatus;
  } | null {
    const { music } = this.getState();
    const item = music ? this.get(music.itemId) : null;
    if (!music || !item) return null;
    const { trackId } = music;
    return {
      item,
      track:
        this.getTracks(item).find(({ id }) => id === trackId) ??
        music.track ??
        null,
      isPlaying: music.isPlaying,
      status: trackId ? this.youTube.getStatus(trackId) : { type: "ready" },
    };
  }

  /** Demande à YouTube les titres, et les garde. */
  async refreshTracks(id: string): Promise<SoundItem> {
    const { kind, source } = this.require(id);
    if (kind === "file") return this.require(id);
    let tracks: Array<Track>;
    try {
      tracks = await this.youTube.listTracks(kind, source);
    } catch (error) {
      throw new SoundError((error as Error).message);
    }
    if (tracks.length === 0) {
      throw new SoundError("YouTube ne donne aucun titre pour cette playlist.");
    }
    // relu : le MJ a pu le modifier ou le supprimer pendant l'attente
    const updated: SoundItem = { ...this.require(id), tracks };
    this.settings.set(
      "sounds",
      this.list().map((item) => (item.id === id ? updated : item))
    );
    this.schedule();
    this.onChange("Query.soundLibrary");
    this.onChange("Query.soundState");
    return updated;
  }

  /** Une playlist ne se lance qu'une fois ses titres connus. */
  async loadTracks(id: string): Promise<void> {
    const item = this.get(id);
    if (item && item.kind !== "file" && this.getTracks(item).length === 0) {
      await this.refreshTracks(id);
    }
  }

  private getNeighbour(step: number): Track | null {
    const { music } = this.getState();
    const item = music ? this.get(music.itemId) : null;
    if (!music || !item) return null;
    const tracks = this.getTracks(item);
    const index = tracks.findIndex(({ id }) => id === music.trackId);
    // retiré de la playlist pendant qu'il jouait : on repart du début
    if (index === -1) return tracks[0] ?? null;
    if (tracks.length < 2) return null;
    return tracks[(index + step + tracks.length) % tracks.length] ?? null;
  }

  private startMusic(item: SoundItem, track: Track | null) {
    const trackId = track?.id ?? null;
    return {
      itemId: item.id,
      trackId,
      track,
      isPlaying: true,
      position: 0,
      since: this.now(),
    };
  }

  /** Va chercher la piste en cours, puis la suivante pour enchaîner. */
  private follow() {
    const { music } = this.getState();
    if (music?.trackId && music.isPlaying) {
      this.youTube.prepare(music.trackId, true);
      const next = this.getNeighbour(1);
      if (next) this.youTube.prepare(next.id);
    }
    this.schedule();
  }

  /** Le serveur enchaîne les titres : tous les écrans changent ensemble. */
  private schedule() {
    this.clearTimer();
    const { music } = this.getState();
    const duration = this.getPlaying()?.track?.duration ?? 0;
    if (!music?.isPlaying || duration <= 0) return;
    if (!this.getNeighbour(1)) return;
    this.timer = setTimeout(
      () => this.tick(),
      Math.max(0, duration - this.getPosition()) * 1000 + 50
    );
    this.timer.unref();
  }

  /** Passe au titre suivant si celui-ci est fini. */
  tick() {
    const { music } = this.getState();
    const duration = this.getPlaying()?.track?.duration ?? 0;
    const isOver =
      music?.isPlaying && duration > 0 && this.getPosition() >= duration;
    if (isOver) this.playNext();
    else this.schedule();
  }

  private playNext() {
    const state = this.getState();
    const item = state.music ? this.get(state.music.itemId) : null;
    const next = this.getNeighbour(1);
    if (!item || !next) return;
    this.settings.set("soundState", {
      ...state,
      music: this.startMusic(item, next),
      musicRevision: state.musicRevision + 1,
    });
    this.follow();
    this.onChange("Query.soundState");
  }

  private onTrackChange(id: string) {
    const { music } = this.getState();
    if (!music || music.trackId !== id) return;
    const status = this.youTube.getStatus(id);
    if (status.type === "error" && status.isTrackFault) {
      const tracks = this.getTracks(this.require(music.itemId));
      this.skipped++;
      if (
        music.isPlaying &&
        this.skipped < Math.min(MAX_SKIPPED, tracks.length)
      ) {
        // laisse la file de téléchargement finir ce titre-ci d'abord
        setImmediate(() => {
          if (this.getState().music?.trackId === id) this.playNext();
        });
        return;
      }
    }
    if (status.type === "ready") this.skipped = 0;
    this.onChange("Query.soundState");
  }

  /** YouTube l'a refusée au serveur ; le lecteur du MJ, lui, la connaît. */
  setTrackDuration(videoId: string, duration: number) {
    const playing = this.getPlaying();
    if (!playing || playing.track?.id !== videoId) return;
    if (playing.track.duration > 0 || !(duration > 0)) return;
    if (!Number.isFinite(duration)) return;
    const tracks = this.getTracks(playing.item).map((track) =>
      track.id === videoId ? { ...track, duration } : track
    );
    this.settings.set(
      "sounds",
      this.list().map((item) =>
        item.id === playing.item.id ? { ...item, tracks } : item
      )
    );
    this.schedule();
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
    const item = this.add({
      kind,
      source,
      usage: "music",
      title:
        title || (kind === "playlist" ? "Playlist YouTube" : "Vidéo YouTube"),
    });
    // sans attendre : la playlist est déjà dans la liste
    this.refreshTracks(item.id).catch((error) =>
      console.error("Titres YouTube :", error.message)
    );
    return item;
  }

  async addFile(params: {
    title: string;
    extension: string;
    usage: string;
    content: Buffer;
    duration?: number;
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
      ...(params.duration && params.duration > 0
        ? { duration: params.duration }
        : null),
    });
  }

  getFilePath(id: string): string | null {
    const item = this.get(id);
    return item?.kind === "file"
      ? path.join(this.directory, path.basename(item.source))
      : null;
  }

  /** La piste d'une vidéo, à qui connaît le son qui la contient. */
  getTrackPath(id: string, trackId: string): string | null {
    const item = this.get(id);
    const { music } = this.getState();
    const isPlaying = music?.itemId === id && music.trackId === trackId;
    return item &&
      (isPlaying || this.getTracks(item).some((track) => track.id === trackId))
      ? this.youTube.getFilePath(trackId)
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

  listMoods(): Array<SoundMood> {
    const saved = this.settings.get("soundMoods");
    if (!saved) return [...DEFAULT_MOODS];
    return (
      saved
        .map((mood) => ({
          ...mood,
          ambiences: renewSounds(mood.ambiences),
          volumes: renewVolumes(mood.volumes ?? {}),
        }))
        // il n'en restait que des sons retirés
        .filter((mood) => mood.musicId || mood.ambiences.length > 0)
    );
  }

  private requireMood(id: string): SoundMood {
    const mood = this.listMoods().find((other) => other.id === id);
    if (!mood) throw new SoundError("Cette ambiance n'existe plus.", 404);
    return mood;
  }

  /**
   * Sans `id`, garde ce qui joue sous ce nom. Avec, renomme l'ambiance et,
   * si on le demande, remplace son contenu par ce qui joue.
   */
  saveMood(params: {
    id?: string;
    name?: string;
    isReplaced?: boolean;
  }): SoundMood {
    const { music, ambiences, ambienceVolumes } = this.getState();
    const heard = {
      musicId: music?.itemId ?? null,
      ambiences,
      volumes: pick(ambienceVolumes, ambiences),
    };
    const moods = this.listMoods();
    const existing = params.id ? this.requireMood(params.id) : null;
    const name = (params.name ?? "").trim().slice(0, MAX_MOOD_NAME_LENGTH);
    if (!existing && name === "") {
      throw new SoundError("Donnez un nom à cette ambiance.");
    }
    if (!existing && moods.length >= MAX_MOODS) {
      throw new SoundError(`${MAX_MOODS} ambiances au plus : retirez-en une.`);
    }
    const isCaptured = !existing || params.isReplaced === true;
    if (isCaptured && !heard.musicId && ambiences.length === 0) {
      throw new SoundError("Rien ne joue : lancez d'abord des sons.");
    }
    const mood: SoundMood = {
      id: existing?.id ?? randomUUID(),
      name: name || existing!.name,
      ...(isCaptured
        ? heard
        : pick(existing!, ["musicId", "ambiences", "volumes"])),
    };
    this.settings.set(
      "soundMoods",
      existing
        ? moods.map((other) => (other.id === mood.id ? mood : other))
        : [...moods, mood]
    );
    return mood;
  }

  deleteMood(id: string) {
    this.requireMood(id);
    this.settings.set(
      "soundMoods",
      this.listMoods().filter((mood) => mood.id !== id)
    );
  }

  /** Les titres de sa musique, demandés à YouTube si on ne les a pas. */
  async loadMoodTracks(id: string): Promise<void> {
    const { musicId } = this.requireMood(id);
    if (musicId) await this.loadTracks(musicId);
  }

  /** Les ambiances de cette carte, sans les sons retirés depuis. */
  getMapAmbience(mapId: string | null): MapAmbience | null {
    const saved = mapId ? this.settings.get("mapAmbiences")[mapId] : undefined;
    if (!saved) return null;
    const ambiences = renewSounds(saved.ambiences).filter(
      (sound) => BUILTIN_SOUND.test(sound) || this.get(sound) !== null
    );
    if (ambiences.length === 0) return null;
    const volumes = renewVolumes(saved.ambienceVolumes);
    return { ambiences, ambienceVolumes: pick(volumes, ambiences) };
  }

  private withMapAmbience(
    mapId: string,
    { ambiences, ambienceVolumes }: MapAmbience
  ): Record<string, MapAmbience> {
    const others = omit(this.settings.get("mapAmbiences"), mapId);
    if (ambiences.length === 0) return others;
    const volumes = pick(ambienceVolumes, ambiences);
    return { ...others, [mapId]: { ambiences, ambienceVolumes: volumes } };
  }

  /**
   * Une autre carte est projetée : ses ambiances remplacent celles de la carte
   * d'avant. La musique continue, elle n'appartient à aucune.
   */
  followMap(mapId: string | null, previousMapId: string | null) {
    if (mapId === previousMapId) return;
    const state = this.getState();
    const kept = this.getMapAmbience(mapId);
    // lancées avant de projeter, elles étaient pour cette carte ; ou elles
    // tournaient déjà quand Navis ne les liait pas encore aux cartes
    const owner = previousMapId ?? (kept ? null : mapId);
    const mapAmbiences =
      owner && state.ambiences.length > 0 && !this.getMapAmbience(owner)
        ? this.withMapAmbience(owner, state)
        : this.settings.get("mapAmbiences");
    const isAdopted = owner !== null && owner === mapId;
    this.settings.setMany({
      mapAmbiences,
      ...(isAdopted
        ? null
        : {
            soundState: {
              ...state,
              ambiences: kept?.ambiences ?? [],
              ambienceVolumes: {
                ...omit(state.ambienceVolumes, kept?.ambiences ?? []),
                ...kept?.ambienceVolumes,
              },
              changedAt: this.now(),
            },
          }),
    });
    this.onChange("Query.soundState");
  }

  /** La carte est supprimée : plus rien ne lui est lié. */
  forgetMap(mapId: string) {
    this.settings.setMany({
      mapAmbiences: omit(this.settings.get("mapAmbiences"), mapId),
      sounds: this.settings
        .get("sounds")
        .map((sound) =>
          sound.mapIds?.includes(mapId)
            ? { ...sound, mapIds: sound.mapIds.filter((id) => id !== mapId) }
            : sound
        ),
    });
  }

  private forget(id: string) {
    const moods = this.listMoods();
    if (
      moods.some((mood) => mood.musicId === id || mood.ambiences.includes(id))
    ) {
      this.settings.set(
        "soundMoods",
        moods
          .map((mood) => ({
            ...mood,
            musicId: mood.musicId === id ? null : mood.musicId,
            ambiences: mood.ambiences.filter((sound) => sound !== id),
          }))
          // il n'en restait que ce son
          .filter((mood) => mood.musicId || mood.ambiences.length > 0)
      );
    }
    const state = this.getState();
    this.settings.set("soundState", {
      ...state,
      music: state.music?.itemId === id ? null : state.music,
      ambiences: state.ambiences.filter((sound) => sound !== id),
      ambienceVolumes: omit(state.ambienceVolumes, id),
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
      const tracks = this.getTracks(item);
      const track = tracks.find(({ id }) => id === change.track) ?? tracks[0];
      if (item.kind !== "file" && !track) {
        throw new SoundError("Les titres de cette playlist sont inconnus.");
      }
      next.music = this.startMusic(item, track ?? null);
      next.musicRevision++;
      this.skipped = 0;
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
    if (change.skip && next.music) {
      const item = this.require(next.music.itemId);
      const target =
        change.skip < 0 && this.getPosition() > RESTART_AFTER_SECONDS
          ? null
          : this.getNeighbour(Math.sign(change.skip));
      next.music = this.startMusic(
        item,
        target ?? this.getPlaying()?.track ?? null
      );
      next.musicRevision++;
      this.skipped = 0;
    }
    if (
      change.seek !== undefined &&
      Number.isFinite(change.seek) &&
      next.music
    ) {
      next.music = {
        ...next.music,
        position: Math.max(0, change.seek),
        since: now,
      };
      next.musicRevision++;
    }
    if (change.stop || change.silence) next.music = null;
    if (change.silence) {
      next.effects = stopEffects(next.effects);
      next.ambiences = [];
      next.isWeatherOn = false;
    }
    if (change.ambience) {
      const { sound, isOn } = change.ambience;
      if (isOn) this.checkSound(sound, "ambience");
      // baissé à zéro puis relancé : c'est pour l'entendre
      if (
        isOn &&
        !next.ambiences.includes(sound) &&
        next.ambienceVolumes[sound] === 0
      ) {
        next.ambienceVolumes = omit(next.ambienceVolumes, sound);
      }
      next.ambiences = [
        ...next.ambiences.filter((other) => other !== sound),
        ...(isOn ? [sound] : []),
      ].slice(-MAX_AMBIENCES);
    }
    if (change.ambienceVolume) {
      const { sound, volume } = change.ambienceVolume;
      if (next.ambiences.includes(sound) && Number.isFinite(volume)) {
        next.ambienceVolumes = {
          ...next.ambienceVolumes,
          [sound]: Math.min(1, Math.max(0, volume)),
        };
      }
    }
    if (change.mood) {
      const mood = this.requireMood(change.mood.id);
      const isSameMusic =
        mood.musicId !== null && next.music?.itemId === mood.musicId;
      if (!change.mood.isOn) {
        next.ambiences = next.ambiences.filter(
          (sound) => !mood.ambiences.includes(sound)
        );
        if (isSameMusic) next.music = null;
      } else {
        next.ambiences = mood.ambiences.slice(-MAX_AMBIENCES);
        // telle qu'elle a été gardée, quoi qu'on ait réglé depuis
        next.ambienceVolumes = {
          ...omit(next.ambienceVolumes, mood.ambiences),
          ...mood.volumes,
        };
        const item = mood.musicId ? this.get(mood.musicId) : null;
        const track = item ? this.getTracks(item)[0] ?? null : null;
        // titres encore inconnus : les ambiances partent quand même
        const isReady = item !== null && (item.kind === "file" || track);
        if (isSameMusic) {
          // déjà là : on la reprend où elle en est, sans la relancer
          if (!next.music!.isPlaying) {
            next.music = { ...next.music!, isPlaying: true, since: now };
          }
        } else if (item && isReady) {
          next.music = this.startMusic(item, track);
          next.musicRevision++;
          this.skipped = 0;
        }
      }
    }
    if (change.resumeMap) {
      const kept = this.getMapAmbience(this.settings.get("currentMapId"));
      if (kept) {
        next.ambiences = kept.ambiences;
        next.ambienceVolumes = {
          ...omit(next.ambienceVolumes, kept.ambiences),
          ...kept.ambienceVolumes,
        };
      }
    }
    if (change.stopEffect !== undefined) {
      next.effects = stopEffects(next.effects, change.stopEffect);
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
    if (change.isTitleShown !== undefined) {
      next.isTitleShown = change.isTitleShown;
    }
    if (change.output && change.output !== next.output) {
      next.output = change.output;
      // l'écran d'avant se tait, le nouveau ne les reprend pas
      next.effects = stopEffects(next.effects);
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
    const mapId = this.settings.get("currentMapId");
    const isAmbienceKept =
      mapId !== null &&
      // « Tout arrêter » fait taire la table, la carte garde les siennes
      !change.silence &&
      !(
        isEqual(next.ambiences, state.ambiences) &&
        isEqual(next.ambienceVolumes, state.ambienceVolumes)
      );
    this.settings.setMany({
      soundState: next,
      ...(isAmbienceKept
        ? { mapAmbiences: this.withMapAmbience(mapId!, next) }
        : null),
    });
    if (next.music !== state.music) this.follow();
    return this.getState();
  }
}

export const isUsage = (value: string): value is SoundUsage =>
  value === "music" || value === "ambience" || value === "effect";
