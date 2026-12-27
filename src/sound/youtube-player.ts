import { toLoudness } from "./sound-engine";

export type YouTubeMusic = {
  /** Change quand la musique doit repartir. */
  key: string;
  kind: "video" | "playlist";
  source: string;
  position: number;
  isPlaying: boolean;
};

type Player = {
  loadVideoById: (options: { videoId: string; startSeconds: number }) => void;
  loadPlaylist: (options: {
    listType: "playlist";
    list: string;
    index: number;
    startSeconds: number;
  }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setLoop: (isLooping: boolean) => void;
  setVolume: (volume: number) => void;
  unMute: () => void;
  getDuration: () => number;
  getCurrentTime: () => number;
  getPlaylistIndex: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { title?: string };
  destroy: () => void;
};

const STATE = { ended: 0, playing: 1, paused: 2, buffering: 3 };
const RESUME_KEY = "navis.sound.resume";
const API_URL = "https://www.youtube.com/iframe_api";
/** Laissé au navigateur pour lancer la vidéo avant de demander un geste. */
const BLOCKED_AFTER_MS = 4000;
const MAX_ERRORS = 5;

let api: Promise<any> | null = null;
const loadApi = (): Promise<any> => {
  api ??= new Promise((resolve, reject) => {
    (window as any).onYouTubeIframeAPIReady = () => resolve((window as any).YT);
    const script = document.createElement("script");
    script.src = API_URL;
    script.onerror = () => {
      // sans réseau : une prochaine musique pourra réessayer
      api = null;
      script.remove();
      reject(new Error("YouTube est injoignable."));
    };
    document.head.appendChild(script);
  });
  return api;
};

const ERRORS: Record<number, string> = {
  2: "Ce lien YouTube n'est pas valable.",
  5: "Le lecteur YouTube a rencontré une erreur.",
  100: "Cette vidéo n'existe plus, ou elle est privée.",
  101: "Son auteur ne permet pas de la lire en dehors de YouTube.",
  150: "Son auteur ne permet pas de la lire en dehors de YouTube.",
};

/** Le lecteur YouTube visible, piloté par l'état commun à la table. */
export class YouTubePlayer {
  private player: Player | null = null;
  private isDestroyed = false;
  private music: YouTubeMusic | null = null;
  private loadedKey: string | null = null;
  private volume = 0;
  private duck = 1;
  /** Fondu à l'arrivée d'une musique, de 0 à 1. */
  private fade = 1;
  private fadeTimer = 0;
  private blockTimer = 0;
  private saveTimer = 0;
  private errors = 0;
  /** Déjà lancée : une pause vient alors de quelqu'un, pas du navigateur. */
  private hasStarted = false;
  private events: {
    onStatus: (status: { title: string; error: string | null }) => void;
    onBlocked: (isBlocked: boolean) => void;
  };

  constructor(host: HTMLElement, events: YouTubePlayer["events"]) {
    this.events = events;
    loadApi()
      .then((YT) => {
        if (this.isDestroyed) return;
        const element = document.createElement("div");
        host.appendChild(element);
        const player = new YT.Player(element, {
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (this.isDestroyed) return;
              this.player = player;
              this.apply();
            },
            onStateChange: ({ data }: { data: number }) => this.onState(data),
            onError: ({ data }: { data: number }) => this.onError(data),
            onAutoplayBlocked: () => this.events.onBlocked(true),
          },
        });
      })
      .catch((error: Error) => {
        this.events.onStatus({ title: "", error: error.message });
      });
    this.saveTimer = window.setInterval(() => this.savePlace(), 5000);
  }

  setMusic(music: YouTubeMusic) {
    this.music = music;
    this.apply();
  }

  setVolume(volume: number) {
    this.volume = volume;
    this.applyVolume();
  }

  setDuck(duck: number) {
    this.duck = duck;
    this.applyVolume();
  }

  skip(count: number) {
    if (count > 0) this.player?.nextVideo();
    else this.player?.previousVideo();
  }

  /** Après un geste de l'utilisateur, le navigateur accepte de jouer. */
  retry() {
    if (this.music?.isPlaying && !this.hasStarted) this.player?.playVideo();
  }

  private applyVolume() {
    this.player?.setVolume(
      Math.round(100 * toLoudness(this.volume) * this.duck * this.fade)
    );
  }

  private fadeIn() {
    window.clearInterval(this.fadeTimer);
    this.fade = 0;
    this.applyVolume();
    this.fadeTimer = window.setInterval(() => {
      this.fade = Math.min(1, this.fade + 0.08);
      this.applyVolume();
      if (this.fade === 1) window.clearInterval(this.fadeTimer);
    }, 100);
  }

  private apply() {
    const { player, music } = this;
    if (!player || !music) return;
    if (this.loadedKey !== music.key) {
      if (!music.isPlaying) return;
      this.loadedKey = music.key;
      this.hasStarted = false;
      this.errors = 0;
      this.events.onStatus({ title: "", error: null });
      player.unMute();
      this.fadeIn();
      if (music.kind === "video") {
        player.loadVideoById({
          videoId: music.source,
          startSeconds: music.position,
        });
      } else {
        const place = this.readPlace(music.key);
        player.loadPlaylist({
          listType: "playlist",
          list: music.source,
          index: place?.index ?? 0,
          startSeconds: place?.time ?? 0,
        });
      }
      this.watchBlocked();
      return;
    }
    if (music.isPlaying) {
      player.playVideo();
      this.watchBlocked();
    } else {
      window.clearTimeout(this.blockTimer);
      player.pauseVideo();
    }
  }

  private watchBlocked() {
    window.clearTimeout(this.blockTimer);
    this.blockTimer = window.setTimeout(() => {
      const state = this.player?.getPlayerState();
      if (
        this.music?.isPlaying &&
        this.errors === 0 &&
        state !== STATE.playing &&
        state !== STATE.buffering
      ) {
        this.events.onBlocked(true);
      }
    }, BLOCKED_AFTER_MS);
  }

  private onState(state: number) {
    const { player, music } = this;
    if (!player || !music) return;
    if (state === STATE.playing) {
      this.errors = 0;
      this.hasStarted = true;
      this.events.onBlocked(false);
      this.events.onStatus({
        title: player.getVideoData?.().title ?? "",
        error: null,
      });
      if (music.kind === "playlist") player.setLoop(true);
      // le lecteur reprend parfois après une pause demandée entre-temps
      if (!music.isPlaying) player.pauseVideo();
      const duration = player.getDuration();
      // un écran arrivé tard dans une vidéo courte, qui a déjà bouclé
      if (
        music.kind === "video" &&
        duration > 0 &&
        music.position > duration &&
        player.getCurrentTime() >= duration - 1
      ) {
        player.seekTo(music.position % duration, true);
      }
    }
    if (state === STATE.ended && music.kind === "video") {
      player.seekTo(0, true);
      player.playVideo();
    }
  }

  private onError(code: number) {
    this.errors++;
    if (this.music?.kind === "playlist" && this.errors < MAX_ERRORS) {
      // une vidéo retirée ne doit pas arrêter toute la playlist
      this.player?.nextVideo();
      return;
    }
    this.events.onStatus({
      title: "",
      error: ERRORS[code] ?? "YouTube ne peut pas lire cette musique.",
    });
  }

  private savePlace() {
    const { player, music } = this;
    if (!player || music?.kind !== "playlist") return;
    if (player.getPlayerState() !== STATE.playing) return;
    window.sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({
        key: music.key,
        index: player.getPlaylistIndex(),
        time: player.getCurrentTime(),
      })
    );
  }

  /** Page rechargée : la playlist reprend au même titre. */
  private readPlace(key: string): { index: number; time: number } | null {
    try {
      const place = JSON.parse(
        window.sessionStorage.getItem(RESUME_KEY) ?? "null"
      );
      return place?.key === key && place.index >= 0 ? place : null;
    } catch {
      return null;
    }
  }

  destroy() {
    this.isDestroyed = true;
    window.clearInterval(this.fadeTimer);
    window.clearInterval(this.saveTimer);
    window.clearTimeout(this.blockTimer);
    this.player?.destroy();
    this.player = null;
  }
}
