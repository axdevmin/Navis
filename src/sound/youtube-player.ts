import { toLoudness } from "./sound-engine";

export type YouTubeMusic = {
  /** Change quand la musique doit repartir. */
  key: string;
  videoId: string;
  position: number;
  isPlaying: boolean;
  isLooping: boolean;
};

type Player = {
  loadVideoById: (options: { videoId: string; startSeconds: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getDuration: () => number;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  /** Non documenté : peut manquer. */
  getVideoData?: () => { isLive?: boolean } | undefined;
  destroy: () => void;
};

const STATE = { ended: 0, playing: 1, paused: 2, buffering: 3 };
const API_URL = "https://www.youtube.com/iframe_api";
/** Laissé au navigateur pour lancer la vidéo avant de demander un geste. */
const BLOCKED_AFTER_MS = 4000;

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

/**
 * La vidéo YouTube. Elle donne le son quand le serveur n'a pas la piste ;
 * muette, elle ne sert qu'au MJ qui veut la regarder.
 */
export class YouTubePlayer {
  private player: Player | null = null;
  private isDestroyed = false;
  private music: YouTubeMusic | null = null;
  /** Quand `music.position` était juste : le lecteur met un moment à venir. */
  private musicSetAt = 0;
  private loadedKey: string | null = null;
  /** Null : muette. */
  private volume: number | null = null;
  private duck = 1;
  private blockTimer = 0;
  private hasFailed = false;
  private isBlocked = false;
  /** Déjà lancée : une pause vient alors de quelqu'un, pas du navigateur. */
  private hasStarted = false;
  private events: {
    onError: (message: string | null) => void;
    onBlocked: (isBlocked: boolean) => void;
    /** Elle se lit pour de bon, avec la clé de sa musique. */
    onPlaying: (key: string) => void;
    onDuration: (videoId: string, seconds: number) => void;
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
              this.applyVolume();
              this.apply();
            },
            onStateChange: ({ data }: { data: number }) => this.onState(data),
            onError: ({ data }: { data: number }) => this.onError(data),
            onAutoplayBlocked: () => this.setBlocked(true),
          },
        });
      })
      .catch((error: Error) => this.events.onError(error.message));
  }

  setMusic(music: YouTubeMusic) {
    this.music = music;
    this.musicSetAt = Date.now();
    this.apply();
  }

  setVolume(volume: number | null) {
    this.volume = volume;
    this.applyVolume();
  }

  setDuck(duck: number) {
    this.duck = duck;
    this.applyVolume();
  }

  /** Après un geste de l'utilisateur, le navigateur accepte de jouer. */
  retry() {
    if (this.music?.isPlaying && (this.isBlocked || !this.hasStarted)) {
      this.player?.playVideo();
    }
  }

  private setBlocked(isBlocked: boolean) {
    this.isBlocked = isBlocked;
    this.events.onBlocked(isBlocked);
  }

  private applyVolume() {
    if (this.volume === null) {
      this.player?.mute();
      return;
    }
    this.player?.unMute();
    this.player?.setVolume(
      Math.round(100 * toLoudness(this.volume) * this.duck)
    );
  }

  private apply() {
    const { player, music } = this;
    if (!player || !music) return;
    if (this.loadedKey !== music.key) {
      if (!music.isPlaying) return;
      this.loadedKey = music.key;
      this.hasStarted = false;
      this.hasFailed = false;
      this.events.onError(null);
      player.loadVideoById({
        videoId: music.videoId,
        startSeconds: music.position + (Date.now() - this.musicSetAt) / 1000,
      });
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
        !this.hasFailed &&
        state !== STATE.playing &&
        state !== STATE.buffering
      ) {
        this.setBlocked(true);
      }
    }, BLOCKED_AFTER_MS);
  }

  private onState(state: number) {
    const { player, music } = this;
    if (!player || !music) return;
    if (state === STATE.playing) {
      this.hasStarted = true;
      this.setBlocked(false);
      // le lecteur reprend parfois après une pause demandée entre-temps
      if (!music.isPlaying) player.pauseVideo();
      if (this.loadedKey) this.events.onPlaying(this.loadedKey);
      const duration = player.getDuration();
      // un direct n'a pas de fin : sa « durée » est l'heure qu'il est
      if (duration > 0 && !player.getVideoData?.()?.isLive) {
        this.events.onDuration(music.videoId, duration);
      }
      // ouverte tard sur une vidéo courte, qui a déjà bouclé
      if (
        music.isLooping &&
        duration > 0 &&
        music.position > duration &&
        player.getCurrentTime() >= duration - 1
      ) {
        player.seekTo(music.position % duration, true);
      }
    }
    if (state === STATE.ended && music.isLooping) {
      player.seekTo(0, true);
      player.playVideo();
    }
  }

  private onError(code: number) {
    this.hasFailed = true;
    this.events.onError(
      ERRORS[code] ?? "YouTube ne peut pas lire cette vidéo."
    );
  }

  destroy() {
    this.isDestroyed = true;
    window.clearTimeout(this.blockTimer);
    this.player?.destroy();
    this.player = null;
  }
}
