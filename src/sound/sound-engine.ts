import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "./builtin-sounds";
import { loopRecording, preloadTakes } from "./recordings";
import type { Voice } from "./recordings";
import { AMBIENCE_VOLUME } from "../../server/sound-moods";
import { getWeatherLayers, HeardWeather } from "./weather-sound";

export type Channel = "master" | "music" | "weather" | "ambience" | "effects";
export type Levels = Record<Channel, number>;

/** D'un lieu à l'autre, le temps de tourner la tête. */
const FADE_SECONDS = 1.8;
/** Part de la musique qui reste pendant un effet. */
const DUCKED = 0.35;

/**
 * Les ambiances sont enregistrées plus bas qu'une musique de YouTube : ce qu'il
 * faut pour les entendre derrière elle, curseurs au même endroit.
 */
const BACKGROUND_GAIN = 1.8;
const CHANNEL_GAINS: Record<Channel, number> = {
  master: 1,
  music: 1,
  weather: BACKGROUND_GAIN,
  ambience: BACKGROUND_GAIN,
  effects: 1,
};

/** `resume` : ce qu'il faut relancer quand le navigateur retenait le son. */
type EngineVoice = Voice & { resume?: () => void };
type Playing = { voice: EngineVoice; fader: GainNode };

/** Le curseur est une sensation, pas une puissance : on l'élève au carré. */
export const toLoudness = (volume: number) => volume * volume;

/** Intact jusqu'ici ; plus fort, le son s'arrondit sans jamais dépasser 1. */
const CEILING_START = 0.8;
/** Arrondit les crêtes trop brèves pour le limiteur, au lieu de les trancher. */
const createCeiling = (ctx: AudioContext): AudioNode => {
  // la courbe ne couvre que -1 à 1 : le son y entre à moitié de sa hauteur
  const input = ctx.createGain();
  input.gain.value = 0.5;
  const shaper = ctx.createWaveShaper();
  const room = 1 - CEILING_START;
  shaper.curve = Float32Array.from({ length: 4097 }, (_, index) => {
    const value = (index / 2048 - 1) * 2;
    const excess = Math.abs(value) - CEILING_START;
    return excess <= 0
      ? value
      : Math.sign(value) * (CEILING_START + room * Math.tanh(excess / room));
  });
  input.connect(shaper);
  shaper.connect(ctx.destination);
  return input;
};

const canPickOutput = () =>
  typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;

/** Tout ce qui s'entend, la musique de YouTube comprise. */
export class SoundEngine {
  static canPickOutput = canPickOutput;

  private ctx = new AudioContext();
  private buses: Record<Channel, GainNode>;
  private weather = new Map<string, Playing>();
  private ambiences = new Map<string, Playing>();
  /** Les bruitages qui n'ont pas fini, par numéro. */
  private effects = new Map<
    number,
    { output: GainNode; stop: (at: number) => void }
  >();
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
    // un vrai plafond : le coude d'origine laissait saturer les sons forts
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.connect(createCeiling(ctx));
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
    preloadTakes(BUILTIN_EFFECTS.flatMap(({ takes }) => takes)).catch(
      console.error
    );
  }

  /** Le navigateur attend un geste avant de laisser sortir le son. */
  get isBlocked() {
    return this.ctx.state === "suspended";
  }

  resume() {
    // déjà en marche : rien n'a pu être retenu
    if (this.isBlocked) {
      this.ambiences.forEach(({ voice }) => voice.resume?.());
    }
    this.ctx.resume().catch(console.error);
    if (this.music?.element.dataset.wanted === "true") {
      this.music.element.play().catch(() => undefined);
    }
  }

  setLevels(levels: Levels) {
    const at = this.ctx.currentTime;
    (Object.keys(levels) as Array<Channel>).forEach((channel) =>
      this.buses[channel].gain.setTargetAtTime(
        toLoudness(levels[channel]) * CHANNEL_GAINS[channel],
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

  private start(bus: AudioNode, voice: EngineVoice, level: number): Playing {
    const fader = this.ctx.createGain();
    fader.gain.value = 0;
    voice.output.connect(fader);
    fader.connect(bus);
    const playing = { voice, fader };
    this.moveTo(playing, level, FADE_SECONDS / 3);
    return playing;
  }

  private moveTo({ fader }: Playing, level: number, seconds: number) {
    fader.gain.setTargetAtTime(level, this.ctx.currentTime, seconds);
  }

  private fadeOut(playing: Playing) {
    this.moveTo(playing, 0, FADE_SECONDS / 4);
    window.setTimeout(() => {
      playing.voice.stop();
      playing.fader.disconnect();
    }, FADE_SECONDS * 1500);
  }

  /** Démarre ce qui manque, éteint ce qui est de trop, ajuste le reste. */
  private sync(
    current: Map<string, Playing>,
    bus: AudioNode,
    wanted: ReadonlyArray<{
      key: string;
      level: number;
      create: () => EngineVoice;
    }>
  ) {
    const keys = new Set(wanted.map(({ key }) => key));
    current.forEach((playing, key) => {
      if (keys.has(key)) return;
      this.fadeOut(playing);
      current.delete(key);
    });
    wanted.forEach(({ key, level, create }) => {
      const playing = current.get(key);
      if (playing) this.moveTo(playing, level, 0.1);
      else current.set(key, this.start(bus, create(), level));
    });
  }

  setWeather(weather: HeardWeather | null) {
    this.sync(
      this.weather,
      this.buses.weather,
      (weather ? getWeatherLayers(weather) : []).map((layer) => ({
        key: layer.key,
        level: layer.level,
        create: () => {
          const voice = loopRecording(this.ctx, layer.recording);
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

  setAmbiences(sounds: ReadonlyArray<{ sound: string; volume: number }>) {
    this.sync(
      this.ambiences,
      this.buses.ambience,
      sounds.map(({ sound, volume }) => ({
        key: sound,
        level: toLoudness(volume / AMBIENCE_VOLUME),
        create: () => {
          const builtin = BUILTIN_AMBIENCES.find(({ id }) => id === sound);
          return builtin ? builtin.create(this.ctx) : this.loopFile(sound);
        },
      }))
    );
  }

  private loopFile(id: string): EngineVoice {
    const element = this.createElement(id);
    element.loop = true;
    const output = this.ctx.createMediaElementSource(element);
    const play = () => {
      element.play().catch(console.error);
    };
    play();
    return {
      output,
      resume: play,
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

  playEffect(sound: string, number: number, isDucking: boolean) {
    // sans geste, les effets s'entasseraient et partiraient tous d'un coup
    if (this.isBlocked) return;
    const output = this.ctx.createGain();
    output.connect(this.buses.effects);
    const onEnd = () => {
      output.disconnect();
      this.effects.delete(number);
    };
    const builtin = BUILTIN_EFFECTS.find(({ id }) => id === sound);
    if (builtin) {
      const stop = builtin.play(output, number, onEnd);
      this.effects.set(number, { output, stop });
      if (isDucking) this.duck(builtin.seconds);
      return;
    }
    const element = this.createElement(sound);
    this.ctx.createMediaElementSource(element).connect(output);
    this.effects.set(number, {
      output,
      stop: (at) =>
        window.setTimeout(() => {
          element.pause();
          onEnd();
        }, Math.max(0, at - this.ctx.currentTime) * 1000),
    });
    element.onended = onEnd;
    element.onloadedmetadata = () => {
      // déjà arrêté : la musique est remontée
      if (isDucking && this.effects.has(number)) {
        this.duck(Math.min(element.duration, 20));
      }
    };
    element.play().catch(console.error);
  }

  /** Le coupe en douceur ; sans effet s'il est déjà fini. */
  stopEffect(number: number) {
    const effect = this.effects.get(number);
    if (!effect) return;
    this.effects.delete(number);
    const at = this.ctx.currentTime;
    effect.output.gain.setTargetAtTime(0, at, 0.06);
    effect.stop(at + 0.4);
    if (this.effects.size === 0) this.unduck();
  }

  private setDuck(factor: number) {
    this.musicDuck.gain.setTargetAtTime(factor, this.ctx.currentTime, 0.15);
    this.onDuck(factor);
  }

  private duck(seconds: number) {
    this.setDuck(DUCKED);
    window.clearTimeout(this.duckTimer);
    this.duckTimer = window.setTimeout(() => this.setDuck(1), seconds * 700);
  }

  private unduck() {
    window.clearTimeout(this.duckTimer);
    this.setDuck(1);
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
    this.effects.forEach(({ stop }) => stop(0));
    this.ctx.onstatechange = null;
    this.ctx.close().catch(console.error);
  }
}
