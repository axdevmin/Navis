import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS, Voice } from "./synth";
import { getWeatherLayers, HeardWeather } from "./weather-sound";

export type Channel = "master" | "music" | "weather" | "ambience" | "effects";
export type Levels = Record<Channel, number>;

const FADE_SECONDS = 1.2;
/** Part de la musique qui reste pendant un effet. */
const DUCKED = 0.35;

type Playing = { voice: Voice; fader: GainNode };

/** Le curseur est une sensation, pas une puissance : on l'élève au carré. */
export const toLoudness = (volume: number) => volume * volume;

const canPickOutput = () =>
  typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;

/** Tout ce qui s'entend, la musique de YouTube comprise. */
export class SoundEngine {
  static canPickOutput = canPickOutput;

  private ctx = new AudioContext();
  private buses: Record<Channel, GainNode>;
  private weather = new Map<string, Playing>();
  private ambiences = new Map<string, Playing>();
  private music: {
    key: string;
    element: HTMLAudioElement;
    fader: GainNode;
  } | null = null;
  private duckTimer = 0;
  private musicDuck: GainNode;
  private getFileUrl: (id: string) => string;
  /** La musique s'efface pendant un effet ; la vidéo du MJ est prévenue ici. */
  onDuck: (factor: number) => void = () => undefined;
  onStateChange: () => void = () => undefined;

  constructor(getFileUrl: (id: string) => string) {
    this.getFileUrl = getFileUrl;
    const { ctx } = this;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 12;
    limiter.connect(ctx.destination);
    const create = (output: AudioNode) => {
      const bus = ctx.createGain();
      bus.gain.value = 0;
      bus.connect(output);
      return bus;
    };
    const master = create(limiter);
    this.musicDuck = create(master);
    this.musicDuck.gain.value = 1;
    this.buses = {
      master,
      music: create(this.musicDuck),
      weather: create(master),
      ambience: create(master),
      effects: create(master),
    };
    ctx.onstatechange = () => this.onStateChange();
  }

  /** Le navigateur attend un geste avant de laisser sortir le son. */
  get isBlocked() {
    return this.ctx.state === "suspended";
  }

  resume() {
    this.ctx.resume().catch(console.error);
    if (this.music?.element.dataset.wanted === "true") {
      this.music.element.play().catch(() => undefined);
    }
  }

  setLevels(levels: Levels) {
    const at = this.ctx.currentTime;
    (Object.keys(levels) as Array<Channel>).forEach((channel) =>
      this.buses[channel].gain.setTargetAtTime(
        toLoudness(levels[channel]),
        at,
        0.05
      )
    );
  }

  async setOutputDevice(deviceId: string) {
    if (!canPickOutput()) return;
    const ctx = this.ctx as any;
    try {
      await ctx.setSinkId(deviceId);
    } catch (error) {
      console.error(error);
      // enceinte débranchée : mieux vaut les haut-parleurs que le silence
      await ctx.setSinkId("").catch(console.error);
    }
  }

  private start(bus: AudioNode, voice: Voice): Playing {
    const fader = this.ctx.createGain();
    const at = this.ctx.currentTime;
    fader.gain.setValueAtTime(0, at);
    fader.gain.linearRampToValueAtTime(1, at + FADE_SECONDS);
    voice.output.connect(fader);
    fader.connect(bus);
    return { voice, fader };
  }

  private fadeOut(playing: Playing) {
    const at = this.ctx.currentTime;
    playing.fader.gain.cancelScheduledValues(at);
    playing.fader.gain.setTargetAtTime(0, at, FADE_SECONDS / 4);
    window.setTimeout(() => {
      playing.voice.stop();
      playing.fader.disconnect();
    }, FADE_SECONDS * 1500);
  }

  /** Démarre ce qui manque, éteint ce qui est de trop. */
  private sync(
    current: Map<string, Playing>,
    bus: AudioNode,
    wanted: ReadonlyArray<{ key: string; create: () => Voice }>
  ) {
    const keys = new Set(wanted.map(({ key }) => key));
    current.forEach((playing, key) => {
      if (keys.has(key)) return;
      this.fadeOut(playing);
      current.delete(key);
    });
    wanted.forEach(({ key, create }) => {
      if (!current.has(key)) current.set(key, this.start(bus, create()));
    });
  }

  setWeather(weather: HeardWeather | null) {
    this.sync(
      this.weather,
      this.buses.weather,
      (weather ? getWeatherLayers(weather) : []).map((layer) => ({
        key: layer.key,
        create: () => {
          const voice = layer.create(this.ctx);
          if (!layer.isMuffled) return voice;
          const wall = this.ctx.createBiquadFilter();
          wall.type = "lowpass";
          wall.frequency.value = 420;
          voice.output.connect(wall);
          return { output: wall, stop: voice.stop };
        },
      }))
    );
  }

  setAmbiences(sounds: ReadonlyArray<string>) {
    this.sync(
      this.ambiences,
      this.buses.ambience,
      sounds.map((sound) => ({
        key: sound,
        create: () => {
          const builtin = BUILTIN_AMBIENCES.find(({ id }) => id === sound);
          return builtin ? builtin.create(this.ctx) : this.loopFile(sound);
        },
      }))
    );
  }

  private loopFile(id: string): Voice {
    const element = this.createElement(id);
    element.loop = true;
    const output = this.ctx.createMediaElementSource(element);
    element.play().catch(console.error);
    return {
      output,
      stop: () => {
        element.pause();
        element.removeAttribute("src");
        output.disconnect();
      },
    };
  }

  private createElement(id: string) {
    const element = new Audio(this.getFileUrl(id));
    element.preload = "auto";
    return element;
  }

  playEffect(sound: string, isDucking: boolean) {
    // sans geste, les effets s'entasseraient et partiraient tous d'un coup
    if (this.isBlocked) return;
    const builtin = BUILTIN_EFFECTS.find(({ id }) => id === sound);
    if (builtin) {
      builtin.play(this.buses.effects);
      if (isDucking) this.duck(builtin.seconds);
      return;
    }
    const element = this.createElement(sound);
    const source = this.ctx.createMediaElementSource(element);
    source.connect(this.buses.effects);
    element.onended = () => source.disconnect();
    element.onloadedmetadata = () => {
      if (isDucking) this.duck(Math.min(element.duration, 20));
    };
    element.play().catch(console.error);
  }

  private duck(seconds: number) {
    const set = (factor: number) => {
      this.musicDuck.gain.setTargetAtTime(factor, this.ctx.currentTime, 0.15);
      this.onDuck(factor);
    };
    set(DUCKED);
    window.clearTimeout(this.duckTimer);
    this.duckTimer = window.setTimeout(() => set(1), seconds * 700);
  }

  /** `key` change quand la musique doit repartir de `position`. */
  setMusic(
    music: {
      key: string;
      id: string;
      isPlaying: boolean;
      position: number;
      /** Sinon le serveur annonce le titre suivant. */
      isLooping: boolean;
    } | null
  ) {
    if (this.music && this.music.key !== music?.key) {
      const { element, fader } = this.music;
      const at = this.ctx.currentTime;
      fader.gain.setTargetAtTime(0, at, FADE_SECONDS / 4);
      element.dataset.wanted = "false";
      window.setTimeout(() => {
        element.pause();
        element.removeAttribute("src");
        fader.disconnect();
      }, FADE_SECONDS * 1500);
      this.music = null;
    }
    if (!music) return;
    if (!this.music) {
      const element = this.createElement(music.id);
      element.loop = music.isLooping;
      const { position, isLooping } = music;
      element.onloadedmetadata = () => {
        if (Number.isFinite(element.duration) && element.duration > 0) {
          element.currentTime = isLooping
            ? position % element.duration
            : Math.min(position, element.duration);
        }
      };
      const fader = this.ctx.createGain();
      this.ctx.createMediaElementSource(element).connect(fader);
      fader.connect(this.buses.music);
      this.music = { key: music.key, element, fader };
    }
    const { element, fader } = this.music;
    element.dataset.wanted = String(music.isPlaying);
    fader.gain.setTargetAtTime(
      music.isPlaying ? 1 : 0,
      this.ctx.currentTime,
      0.2
    );
    if (music.isPlaying) {
      // refusé tant qu'aucun geste n'a eu lieu : `resume` recommencera
      element.play().catch(() => undefined);
    } else {
      window.setTimeout(() => {
        if (element.dataset.wanted === "false") element.pause();
      }, 700);
    }
  }

  close() {
    window.clearTimeout(this.duckTimer);
    this.setMusic(null);
    [this.weather, this.ambiences].forEach((voices) =>
      voices.forEach(({ voice }) => voice.stop())
    );
    this.ctx.onstatechange = null;
    this.ctx.close().catch(console.error);
  }
}
