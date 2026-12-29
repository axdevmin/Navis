/**
 * Les sons fournis avec Navis, fabriqués à la volée : aucun fichier à
 * télécharger, aucun droit d'auteur, et une pluie qui ne boucle jamais.
 */

import {
  composeSpeech,
  createSpeaker,
  renderSpeech,
  Speaker,
  SPEECH_RATE,
  SpeechStyle,
} from "./speech";

/** Un son qui dure ; `stop` libère tout ce qu'il a démarré. */
export type Voice = { output: AudioNode; stop: () => void };

const NOISE_SECONDS = 6;
const noises = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

type NoiseColor = "white" | "pink" | "brown";

const getNoise = (ctx: BaseAudioContext, color: NoiseColor): AudioBuffer => {
  let cache = noises.get(ctx);
  if (!cache) noises.set(ctx, (cache = new Map()));
  const cached = cache.get(color);
  if (cached) return cached;
  const length = NOISE_SECONDS * ctx.sampleRate;
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let [b0, b1, b2, last] = [0, 0, 0, 0];
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === "white") data[i] = white * 0.5;
      else if (color === "pink") {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
      } else {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    }
    // la fin rejoint le début : pas de claquement à chaque tour
    const overlap = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < overlap; i++) {
      const mix = i / overlap;
      const at = length - overlap + i;
      data[at] = data[at] * (1 - mix) + data[i] * mix;
    }
  }
  cache.set(color, buffer);
  return buffer;
};

const DRIFT_RATE = 8000;
const DRIFT_KNOT = 64;
const drifts = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Une ligne qui monte et descend au hasard, sans jamais se répéter net. */
const getDrift = (ctx: BaseAudioContext): AudioBuffer => {
  const cached = drifts.get(ctx);
  if (cached) return cached;
  const KNOTS = 256;
  const knots = Array.from({ length: KNOTS }, () => Math.random() * 2 - 1);
  const buffer = ctx.createBuffer(1, KNOTS * DRIFT_KNOT, DRIFT_RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const knot = Math.floor(i / DRIFT_KNOT);
    const mix = (1 - Math.cos((Math.PI * (i % DRIFT_KNOT)) / DRIFT_KNOT)) / 2;
    data[i] = knots[knot] * (1 - mix) + knots[(knot + 1) % KNOTS] * mix;
  }
  drifts.set(ctx, buffer);
  return buffer;
};

const between = (min: number, max: number) => min + Math.random() * (max - min);

const gain = (ctx: BaseAudioContext, value: number) => {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
};

const filter = (
  ctx: BaseAudioContext,
  type: BiquadFilterType,
  frequency: number,
  q = 0.7
) => {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
};

const chain = (...nodes: Array<AudioNode>) => {
  nodes.reduce((from, to) => from.connect(to));
  return nodes[nodes.length - 1];
};

/** Rassemble les morceaux d'un son qui dure. */
class Bed {
  readonly ctx: BaseAudioContext;
  readonly output: GainNode;
  private sources: Array<AudioScheduledSourceNode> = [];
  private timers = new Set<number>();
  private isStopped = false;

  constructor(ctx: BaseAudioContext, level = 1) {
    this.ctx = ctx;
    this.output = gain(ctx, level);
  }

  noise(color: NoiseColor, level: number, ...effects: Array<AudioNode>) {
    const source = this.ctx.createBufferSource();
    source.buffer = getNoise(this.ctx, color);
    source.loop = true;
    const volume = gain(this.ctx, level);
    chain(source, ...effects, volume, this.output);
    source.start(0, Math.random() * (NOISE_SECONDS - 1));
    this.sources.push(source);
    return volume;
  }

  tone(type: OscillatorType, frequency: number, level: number) {
    const source = this.ctx.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    const volume = gain(this.ctx, level);
    chain(source, volume, this.output);
    source.start();
    this.sources.push(source);
    return { source, volume };
  }

  /**
   * Fait monter et descendre un réglage. Lentement, c'est au hasard, comme le
   * vent ; vite, c'est régulier, comme un archet qui tremble.
   */
  sway(param: AudioParam, amount: number, hertz: number) {
    const depth = gain(this.ctx, amount);
    depth.connect(param);
    if (hertz >= 2) {
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = hertz;
      lfo.connect(depth);
      lfo.start(this.ctx.currentTime + Math.random() / hertz / 4);
      this.sources.push(lfo);
      return;
    }
    const drift = this.ctx.createBufferSource();
    drift.buffer = getDrift(this.ctx);
    drift.loop = true;
    drift.playbackRate.value = (hertz * 2 * DRIFT_KNOT) / DRIFT_RATE;
    drift.connect(depth);
    drift.start(0, Math.random() * drift.buffer.duration);
    this.sources.push(drift);
  }

  /** Répète un petit événement à intervalles irréguliers, en secondes. */
  every(min: number, max: number, run: (output: AudioNode) => void) {
    const schedule = () => {
      const timer = window.setTimeout(() => {
        this.timers.delete(timer);
        if (this.isStopped) return;
        run(this.output);
        schedule();
      }, between(min, max) * 1000);
      this.timers.add(timer);
    };
    schedule();
  }

  /**
   * Un rythme : `beat` joue un coup dans `at` secondes et rend l'attente
   * jusqu'au suivant. Programmé d'avance sur l'horloge du son : un onglet
   * caché ne réveille ses minuteurs qu'une fois par seconde.
   */
  rhythm(beat: (output: AudioNode, at: number) => number) {
    const AHEAD = 1.6;
    let next = this.ctx.currentTime + 0.1;
    const fill = () => {
      const now = this.ctx.currentTime;
      // après une veille, on reprend au présent sans rattraper les coups
      if (next < now) next = now + 0.05;
      while (next < now + AHEAD) next += beat(this.output, next - now);
    };
    fill();
    this.repeat(0.4, fill);
  }

  /** Rappelle `run` à intervalle régulier, jusqu'à l'arrêt. */
  repeat(seconds: number, run: () => void) {
    this.every(seconds, seconds, run);
  }

  voice(): Voice {
    return {
      output: this.output,
      stop: () => {
        this.isStopped = true;
        this.timers.forEach((timer) => window.clearTimeout(timer));
        this.sources.forEach((source) => source.stop());
        this.output.disconnect();
      },
    };
  }
}

/** Monte vite puis s'éteint : la forme de tout son frappé. */
const strike = (
  param: AudioParam,
  at: number,
  peak: number,
  attack: number,
  decay: number
) => {
  param.setValueAtTime(0.0001, at);
  param.exponentialRampToValueAtTime(peak, at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + attack + decay);
};

const panned = (ctx: BaseAudioContext, output: AudioNode, pan: number) => {
  const node = ctx.createStereoPanner();
  node.pan.value = pan;
  node.connect(output);
  return node;
};

const burst = (
  output: AudioNode,
  options: {
    at?: number;
    color?: NoiseColor;
    type?: BiquadFilterType;
    from: number;
    to?: number;
    q?: number;
    peak: number;
    attack?: number;
    decay: number;
  }
) => {
  const ctx = output.context;
  const at = ctx.currentTime + (options.at ?? 0);
  const { attack = 0.004, decay } = options;
  const source = ctx.createBufferSource();
  source.buffer = getNoise(ctx, options.color ?? "white");
  source.loop = true;
  const tint = filter(
    ctx,
    options.type ?? "lowpass",
    options.from,
    options.q ?? 0.7
  );
  if (options.to) {
    tint.frequency.setValueAtTime(options.from, at);
    tint.frequency.exponentialRampToValueAtTime(
      options.to,
      at + attack + decay
    );
  }
  const volume = gain(ctx, 0);
  strike(volume.gain, at, options.peak, attack, decay);
  chain(source, tint, volume, output);
  source.start(at, Math.random() * (NOISE_SECONDS - 1));
  source.stop(at + attack + decay + 0.05);
};

const ping = (
  output: AudioNode,
  options: {
    at?: number;
    type?: OscillatorType;
    from: number;
    to?: number;
    peak: number;
    attack?: number;
    decay: number;
  }
) => {
  const ctx = output.context;
  const at = ctx.currentTime + (options.at ?? 0);
  const { attack = 0.004, decay } = options;
  const source = ctx.createOscillator();
  source.type = options.type ?? "sine";
  source.frequency.setValueAtTime(options.from, at);
  if (options.to) {
    source.frequency.exponentialRampToValueAtTime(
      options.to,
      at + attack + decay
    );
  }
  const volume = gain(ctx, 0);
  strike(volume.gain, at, options.peak, attack, decay);
  chain(source, volume, output);
  source.start(at);
  source.stop(at + attack + decay + 0.05);
};

/**
 * Écho d'une salle, fabriqué lui aussi : quelques rebonds nets sur les murs,
 * puis une traîne dont les aigus s'éteignent en premier.
 */
const createHall = (ctx: BaseAudioContext, seconds: number) => {
  const length = Math.floor(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let dull = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      // le filtre se ferme au fil de la traîne
      const open = 0.55 * Math.pow(1 - progress, 2) + 0.05;
      dull += (Math.random() * 2 - 1 - dull) * open;
      data[i] =
        (dull / Math.sqrt(open)) *
        Math.exp(-6.2 * progress) *
        Math.min(1, i / (0.012 * ctx.sampleRate));
    }
    for (let bounce = 0; bounce < 7; bounce++) {
      const at = Math.floor(
        between(0.007, 0.03 + 0.03 * seconds) * ctx.sampleRate
      );
      if (at < length) data[at] += between(0.5, 1) / (1 + bounce * 0.4);
    }
  }
  const hall = ctx.createConvolver();
  hall.buffer = buffer;
  return hall;
};

const thunder = (output: AudioNode, strength = 1) => {
  const pan = panned(output.context, output, between(-0.6, 0.6));
  if (Math.random() < 0.5 * strength) {
    burst(pan, { from: 3500, to: 300, peak: 0.5 * strength, decay: 0.35 });
  }
  const rolls = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < rolls; i++) {
    burst(pan, {
      at: i * between(0.25, 0.6),
      color: "brown",
      from: between(180, 420),
      to: 60,
      peak: strength * between(0.5, 1) * (1 - i / (rolls + 2)),
      attack: between(0.03, 0.2),
      decay: between(1.2, 2.8),
    });
  }
};

/** Toujours les mêmes habitués : on finit par reconnaître les voix. */
const CAST: ReadonlyArray<Speaker> = [
  "man",
  "man",
  "woman",
  "man",
  "woman",
  "man",
  "man",
  "woman",
  "man",
  "woman",
  "child",
  "child",
  "child",
  "child",
].map((kind) => createSpeaker(kind as "man" | "woman" | "child"));
const ADULTS = 10;
const TAKES = 5;
const takes = new Map<string, Array<AudioBuffer>>();

const toBuffer = (data: Float32Array) => {
  const buffer = new AudioBuffer({
    length: data.length,
    sampleRate: SPEECH_RATE,
  });
  buffer.getChannelData(0).set(data);
  return buffer;
};

/** Ce que dit cette personne : quelques phrases, rejouées dans le désordre. */
const getTake = (index: number, style: SpeechStyle): AudioBuffer => {
  const key = `${index}:${style}`;
  let known = takes.get(key);
  if (!known) takes.set(key, (known = []));
  if (known.length < TAKES) {
    const speech = renderSpeech(composeSpeech(style), CAST[index], style);
    known.push(toBuffer(speech));
    return known[known.length - 1];
  }
  // la plus ancienne d'abord, à peu près
  const [take] = known.splice(Math.floor(Math.random() * 3), 1);
  known.push(take);
  return take;
};

const playBuffer = (
  output: AudioNode,
  buffer: AudioBuffer,
  at: number,
  rate = 1
) => {
  const source = output.context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(output);
  source.start(output.context.currentTime + at);
  return buffer.duration / rate;
};

/** Dit quelque chose dans `at` secondes, et rend combien de temps ça dure. */
const speak = (
  output: AudioNode,
  options: { who: number; style: SpeechStyle; at?: number }
) =>
  playBuffer(
    output,
    getTake(options.who, options.style),
    options.at ?? 0,
    between(0.95, 1.06)
  );

const anyAdult = () => Math.floor(Math.random() * ADULTS);
const anyChild = () =>
  ADULTS + Math.floor(Math.random() * (CAST.length - ADULTS));

/** Quelqu'un à sa place : plus il est loin, plus il est faible et sourd. */
const place = (
  output: AudioNode,
  options: { pan?: number; distance: number; level?: number }
) => {
  const { pan = between(-0.9, 0.9), distance, level = 1 } = options;
  const { context } = output;
  const air = filter(context, "lowpass", 8000 / (1 + distance * 1.4), 0.5);
  chain(
    air,
    gain(context, level / (1 + distance)),
    panned(context, output, pan)
  );
  return air;
};

/** Des gens qui parlent chacun de leur côté. */
const chatter = (
  bed: Bed,
  output: AudioNode,
  options: {
    people: number;
    /** Du plus proche au plus lointain. */
    distance: [number, number];
    style?: SpeechStyle;
    /** Silences entre deux phrases, en secondes. */
    pause?: [number, number];
    who?: () => number;
  }
) => {
  const { people, style = "talk", pause = [0.4, 4] } = options;
  const [near, far] = options.distance;
  for (let i = 0; i < people; i++) {
    const who = options.who ? options.who() : i % ADULTS;
    const seat = place(output, {
      distance: near + ((far - near) * i) / Math.max(1, people - 1),
      pan: ((i * 0.618) % 1) * 1.8 - 0.9,
    });
    let isFirst = true;
    bed.rhythm((_, at) => {
      // tout le monde ne prend pas la parole en même temps
      if (isFirst) {
        isFirst = false;
        return between(0, 2.5);
      }
      return speak(seat, { who, style, at }) + between(...pause);
    });
  }
};

/** Un éclat de rire, parfois à plusieurs. */
const laughter = (output: AudioNode, people: number, distance: number) => {
  for (let i = 0; i < people; i++) {
    speak(place(output, { distance: distance * between(0.8, 1.4) }), {
      who: anyAdult(),
      style: "laugh",
      at: i === 0 ? 0 : between(0.05, 0.7),
    });
  }
};

/** Un claquement de mains par personne et par coup, fondus en un seul son. */
const renderApplause = (seconds: number, people: number): AudioBuffer => {
  const length = Math.floor(seconds * SPEECH_RATE);
  const buffer = new AudioBuffer({
    length,
    sampleRate: SPEECH_RATE,
    numberOfChannels: 2,
  });
  const sides = [buffer.getChannelData(0), buffer.getChannelData(1)];
  for (let person = 0; person < people; person++) {
    const pan = Math.random();
    const level = between(0.12, 0.4);
    // chacun a ses mains : plus ou moins creuses
    const pitch = between(700, 1900);
    const period = between(0.17, 0.3);
    const leaving = seconds * between(0.55, 0.95);
    for (let at = between(0, 0.6); at < leaving; ) {
      const start = Math.floor(at * SPEECH_RATE);
      let [low, band] = [0, 0];
      const f = 2 * Math.sin((Math.PI * pitch) / SPEECH_RATE);
      for (let i = 0; i < 700 && start + i < length; i++) {
        const noise = (Math.random() * 2 - 1) * Math.exp(-i / 110);
        const high = noise - low - 0.45 * band;
        band += f * high;
        low += f * band;
        const x = band * level;
        sides[0][start + i] += x * (1 - pan);
        sides[1][start + i] += x * pan;
      }
      at += period * between(0.85, 1.15);
    }
  }
  return buffer;
};

const mugs = (output: AudioNode) => {
  // deux chopes qui se cognent, ou une qu'on repose sur le bois
  const seat = place(output, { distance: between(0.6, 2) });
  if (Math.random() < 0.5) {
    const pitch = between(1300, 2100);
    [1, 1.72, 2.41, 3.9].forEach((ratio, index) =>
      ping(seat, {
        from: pitch * ratio,
        peak: 0.13 / (index + 1),
        attack: 0.001,
        decay: between(0.06, 0.16),
      })
    );
    return;
  }
  ping(seat, { from: between(150, 230), to: 90, peak: 0.4, decay: 0.07 });
  burst(seat, { from: 2200, to: 400, peak: 0.25, decay: 0.03 });
};

export const rain = (ctx: BaseAudioContext, intensity = 0.5): Voice => {
  const bed = new Bed(ctx, 0.5 + intensity * 0.5);
  bed.noise(
    "pink",
    0.55,
    filter(ctx, "highpass", 500),
    filter(ctx, "lowpass", 5000 + intensity * 4000)
  );
  bed.noise("brown", 0.2 * intensity, filter(ctx, "lowpass", 400));
  bed.every(0.03, 0.22 - intensity * 0.14, (output) =>
    burst(panned(ctx, output, between(-0.9, 0.9)), {
      type: "bandpass",
      from: between(1800, 6000),
      q: 6,
      peak: between(0.05, 0.22),
      attack: 0.002,
      decay: between(0.02, 0.06),
    })
  );
  return bed.voice();
};

export const wind = (ctx: BaseAudioContext, intensity = 0.5): Voice => {
  const bed = new Bed(ctx, 0.5 + intensity * 0.6);
  const low = filter(ctx, "bandpass", 260 + intensity * 160, 0.8);
  const lowVolume = bed.noise("brown", 0.7, low);
  bed.sway(low.frequency, 130, 0.07);
  bed.sway(lowVolume.gain, 0.3, 0.11);
  // le sifflement, seulement quand il souffle fort
  const high = filter(ctx, "bandpass", 850, 7);
  const highVolume = bed.noise("pink", 0.35 * intensity, high);
  bed.sway(high.frequency, 330, 0.09);
  bed.sway(highVolume.gain, 0.25 * intensity, 0.05);
  return bed.voice();
};

export const storm = (ctx: BaseAudioContext, intensity = 0.7): Voice => {
  const bed = new Bed(ctx);
  const parts = [rain(ctx, Math.max(0.6, intensity)), wind(ctx, intensity)];
  parts.forEach((part) => part.output.connect(bed.output));
  bed.every(6, 24 - intensity * 10, (output) =>
    thunder(output, between(0.4, 0.6 + intensity * 0.4))
  );
  const voice = bed.voice();
  return {
    output: voice.output,
    stop: () => {
      parts.forEach((part) => part.stop());
      voice.stop();
    },
  };
};

/** Un grillon a sa place, sa note et sa cadence : il n'en change pas. */
const cricket = (bed: Bed) => {
  const seat = place(bed.output, { distance: between(0.5, 3) });
  const pitch = between(4000, 4900);
  const pulses = 3 + Math.floor(Math.random() * 2);
  const period = between(0.42, 0.7);
  let left = 0;
  bed.rhythm((_, at) => {
    if (left <= 0) {
      left = 8 + Math.floor(Math.random() * 30);
      return between(0.5, 5);
    }
    left--;
    for (let i = 0; i < pulses; i++) {
      ping(seat, {
        at: at + i * 0.03,
        from: pitch,
        to: pitch * 0.985,
        peak: 0.12,
        attack: 0.006,
        decay: 0.018,
      });
    }
    return period * between(0.98, 1.02);
  });
};

const nightAmbience = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  bed.noise("brown", 0.12, filter(ctx, "lowpass", 500));
  for (let i = 0; i < 6; i++) cricket(bed);
  bed.every(12, 35, (output) => {
    // une chouette, au loin
    const pan = panned(ctx, output, between(-0.8, 0.8));
    ping(pan, { from: 390, to: 350, peak: 0.07, attack: 0.08, decay: 0.3 });
    ping(pan, {
      at: 0.6,
      from: 400,
      to: 340,
      peak: 0.08,
      attack: 0.1,
      decay: 0.6,
    });
  });
  return bed.voice();
};

const fire = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const body = bed.noise("brown", 0.45, filter(ctx, "lowpass", 260));
  bed.sway(body.gain, 0.14, 0.4);
  bed.noise("pink", 0.06, filter(ctx, "highpass", 1500));
  bed.every(0.03, 0.4, (output) =>
    burst(panned(ctx, output, between(-0.5, 0.5)), {
      type: "bandpass",
      from: between(900, 5000),
      q: 3,
      peak: Math.pow(Math.random(), 3) * 0.7 + 0.04,
      attack: 0.001,
      decay: between(0.008, 0.05),
    })
  );
  return bed.voice();
};

const sea = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const deep = bed.noise("brown", 0.3, filter(ctx, "lowpass", 180));
  bed.sway(deep.gain, 0.12, 0.08);
  const open = bed.noise("pink", 0.1, filter(ctx, "lowpass", 900));
  bed.sway(open.gain, 0.05, 0.1);
  // chaque vague enfle, se brise, puis se retire en sifflant sur le sable
  bed.rhythm((output, at) => {
    const pan = panned(ctx, output, between(-0.5, 0.5));
    const size = between(0.5, 1);
    const swell = between(1.8, 2.8);
    burst(pan, {
      at,
      color: "pink",
      from: 260,
      to: 1100,
      peak: 0.5 * size,
      attack: swell,
      decay: 2.4,
    });
    burst(pan, {
      at: at + swell - 0.35,
      color: "pink",
      type: "bandpass",
      from: 2600,
      to: 1200,
      q: 0.5,
      peak: 0.42 * size,
      attack: 0.4,
      decay: between(2, 3.2),
    });
    burst(pan, {
      at: at + swell + 0.9,
      type: "highpass",
      from: 2200,
      to: 5200,
      peak: 0.05 * size,
      attack: 0.9,
      decay: between(2, 3),
    });
    return between(4.2, 7.5);
  });
  return bed.voice();
};

type Note = { at: number; from: number; to: number; seconds: number };

/** Le motif d'un oiseau : il le répète, comme les vrais. */
const createSong = (): ReadonlyArray<Note> => {
  const pitch = between(2300, 4300);
  const kind = Math.floor(Math.random() * 4);
  // deux notes tombantes, comme une mésange
  if (kind === 0) {
    return [0, 1, 2, 3, 4, 5].map((i) => ({
      at: i * 0.17,
      from: pitch * (i % 2 === 0 ? 1.28 : 1),
      to: pitch * (i % 2 === 0 ? 1.22 : 0.98),
      seconds: 0.12,
    }));
  }
  // une trille
  if (kind === 1) {
    return Array.from({ length: 14 }, (_, i) => ({
      at: i * 0.055,
      from: pitch * 1.1,
      to: pitch * 0.92,
      seconds: 0.04,
    }));
  }
  // un long sifflement qui descend
  if (kind === 2) {
    return [
      { at: 0, from: pitch * 0.8, to: pitch * 0.95, seconds: 0.2 },
      { at: 0.32, from: pitch, to: pitch * 0.7, seconds: 0.4 },
    ];
  }
  // une phrase de merle, plus grave
  let at = 0;
  return Array.from({ length: 6 }, () => {
    const seconds = between(0.08, 0.22);
    const from = pitch * between(0.5, 0.8);
    const note = { at, from, to: from * between(0.8, 1.3), seconds };
    at += seconds + between(0.02, 0.08);
    return note;
  });
};

const forest = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const leaves = bed.noise(
    "pink",
    0.13,
    filter(ctx, "highpass", 700),
    filter(ctx, "lowpass", 5200)
  );
  bed.sway(leaves.gain, 0.09, 0.14);
  bed.noise("brown", 0.08, filter(ctx, "lowpass", 300));
  const wood = createRoom(bed, 1.1, 0.1);
  for (let bird = 0; bird < 5; bird++) {
    const seat = place(wood, { distance: between(0.6, 3.5) });
    const song = createSong();
    let left = 1 + Math.floor(Math.random() * 3);
    bed.every(1.6, 3.4, () => {
      // il chante quelques fois, puis écoute
      left--;
      if (left < 0) {
        if (left < -5) left = 2 + Math.floor(Math.random() * 4);
        return;
      }
      song.forEach(({ at, from, to, seconds }) =>
        ping(seat, {
          at,
          from,
          to,
          peak: 0.24,
          attack: seconds * 0.35,
          decay: seconds * 0.65,
        })
      );
    });
  }
  return bed.voice();
};

const cave = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  bed.noise("brown", 0.3, filter(ctx, "lowpass", 140));
  const hall = createHall(ctx, 2.8);
  const wet = gain(ctx, 0.9);
  chain(hall, wet, bed.output);
  bed.every(0.6, 4.5, () => {
    const pitch = between(900, 2100);
    ping(panned(ctx, hall, between(-0.9, 0.9)), {
      from: pitch,
      to: pitch * 1.7,
      peak: between(0.12, 0.4),
      attack: 0.002,
      decay: 0.05,
    });
  });
  return bed.voice();
};

/** Une salle : ce qui s'y dit part aussi dans l'écho des murs. */
const createRoom = (bed: Bed, seconds: number, echo: number) => {
  const room = gain(bed.ctx, 1);
  room.connect(bed.output);
  chain(room, createHall(bed.ctx, seconds), gain(bed.ctx, echo), bed.output);
  return room;
};

const crowd = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.5);
  const room = createRoom(bed, 0.8, 0.09);
  chatter(bed, room, { people: 11, distance: [1.2, 5], pause: [0.3, 3] });
  bed.every(4, 13, () =>
    laughter(room, 1 + Math.floor(Math.random() * 4), between(1.5, 3))
  );
  bed.every(9, 25, () =>
    speak(place(room, { distance: 3 }), { who: anyAdult(), style: "shout" })
  );
  bed.every(0.8, 4, () => mugs(room));
  return bed.voice();
};

/** Deux ou trois personnes, tout près, qui se répondent. */
const conversation = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.6);
  const room = createRoom(bed, 0.5, 0.06);
  const people = [0, 2, 5].map((who, index) => ({
    who,
    seat: place(room, {
      pan: [-0.45, 0.4, 0.05][index],
      distance: [0.5, 0.6, 1][index],
    }),
  }));
  let last = 0;
  bed.rhythm((_, at) => {
    let next = Math.floor(Math.random() * people.length);
    if (next === last) next = (next + 1) % people.length;
    last = next;
    const { who, seat } = people[next];
    const isLaughing = Math.random() < 0.08;
    const seconds = speak(seat, {
      who,
      style: isLaughing ? "laugh" : "talk",
      at,
    });
    // on se coupe un peu la parole, ou on réfléchit
    return Math.max(0.4, seconds + between(-0.35, 0.8));
  });
  return bed.voice();
};

/** Une grande pièce pleine de monde, derrière une porte. */
const nextRoom = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 4.5);
  const door = filter(ctx, "lowpass", 620, 0.6);
  door.connect(bed.output);
  chatter(bed, door, { people: 8, distance: [0.8, 2.5], pause: [0.3, 2.5] });
  bed.every(7, 18, () => laughter(door, 2, 1));
  return bed.voice();
};

/** Une place noire de monde. */
const throng = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 2.6);
  const square = createRoom(bed, 1.6, 0.12);
  chatter(bed, square, { people: 24, distance: [2, 8], pause: [0.1, 1.2] });
  bed.every(2, 7, () =>
    speak(place(square, { distance: between(3, 7) }), {
      who: anyAdult(),
      style: "shout",
    })
  );
  bed.every(5, 14, () => laughter(square, 2, 4));
  return bed.voice();
};

/** Une foule en colère : des cris, des coups, un grondement. */
const riot = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.9);
  const street = createRoom(bed, 1.4, 0.12);
  chatter(bed, street, {
    people: 16,
    distance: [1.5, 6],
    style: "shout",
    pause: [0.2, 1.8],
  });
  bed.every(3, 8, () =>
    speak(place(street, { distance: between(2, 5) }), {
      who: anyAdult(),
      style: "cheer",
    })
  );
  bed.every(2.5, 8, () => {
    // on cogne sur une porte, un baril
    const seat = place(street, { distance: between(1, 3) });
    const blows = 1 + Math.floor(Math.random() * 4);
    for (let i = 0; i < blows; i++) {
      const at = i * between(0.26, 0.34);
      ping(seat, { at, from: 150, to: 60, peak: 0.9, decay: 0.16 });
      burst(seat, { at, from: 1500, to: 200, peak: 0.6, decay: 0.07 });
    }
  });
  return bed.voice();
};

/** Des fidèles qui récitent ensemble, dans la pierre. */
const prayer = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.5);
  const nave = createRoom(bed, 3.2, 0.16);
  const faithful = [0, 1, 2, 3, 5, 7].map((who, index) => ({
    voice: { ...CAST[who], pitch: CAST[who].tract > 1.08 ? 196 : 98 },
    seat: place(nave, { distance: 1.5 + index * 0.6 }),
  }));
  const verses: Array<Array<AudioBuffer>> = [];
  bed.rhythm((_, at) => {
    if (verses.length < 5) {
      const text = composeSpeech("pray");
      verses.push(
        faithful.map(({ voice }) => toBuffer(renderSpeech(text, voice, "pray")))
      );
    }
    const verse =
      verses.length < 5
        ? verses[verses.length - 1]
        : verses[Math.floor(Math.random() * verses.length)];
    // jamais tout à fait ensemble
    const seconds = verse.map((buffer, index) =>
      playBuffer(faithful[index].seat, buffer, at + between(0, 0.09))
    );
    return Math.max(...seconds) + between(0.7, 1.3);
  });
  return bed.voice();
};

const children = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.7);
  const yard = createRoom(bed, 0.7, 0.05);
  chatter(bed, yard, {
    people: 4,
    distance: [1, 3.5],
    pause: [0.6, 4],
    who: anyChild,
  });
  bed.every(1.5, 6, () => {
    const isLaugh = Math.random() < 0.55;
    speak(place(yard, { distance: between(1, 4) }), {
      who: anyChild(),
      style: isLaugh ? "laugh" : "shout",
    });
  });
  return bed.voice();
};

const dread = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const veil = filter(ctx, "lowpass", 320, 2);
  veil.connect(bed.output);
  [55, 55.4, 82.1, 116.3].forEach((pitch, index) => {
    const { volume } = bed.tone("sawtooth", pitch, 0.13 / (1 + index * 0.4));
    volume.disconnect();
    volume.connect(veil);
    bed.sway(volume.gain, 0.05, 0.04 + index * 0.023);
  });
  bed.sway(veil.frequency, 160, 0.05);
  bed.every(9, 22, (output) =>
    burst(output, {
      type: "bandpass",
      from: between(500, 900),
      to: between(1000, 1700),
      q: 14,
      color: "pink",
      peak: 0.35,
      attack: 1.8,
      decay: 2.4,
    })
  );
  return bed.voice();
};

const heartbeat = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  bed.every(1, 1.02, (output) => {
    ping(output, { from: 62, to: 38, peak: 0.95, attack: 0.012, decay: 0.16 });
    ping(output, {
      at: 0.27,
      from: 54,
      to: 34,
      peak: 0.7,
      attack: 0.012,
      decay: 0.2,
    });
  });
  return bed.voice();
};

const thump = (output: AudioNode, at: number, strength: number) => {
  ping(output, {
    at,
    from: 62,
    to: 38,
    peak: 0.95 * strength,
    attack: 0.012,
    decay: 0.15,
  });
  // un peu de peau par-dessus : sans elle, un petit haut-parleur se tait
  ping(output, { at, from: 124, to: 80, peak: 0.2 * strength, decay: 0.07 });
};

/** Calme d'abord, il s'emballe en une quarantaine de secondes. */
const racingHeart = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const startedAt = ctx.currentTime;
  bed.rhythm((output, at) => {
    const panic = Math.min(1, (ctx.currentTime + at - startedAt) / 40);
    const period = 60 / (78 + panic * 72);
    thump(output, at, 0.75 + panic * 0.25);
    thump(output, at + period * 0.32, 0.55 + panic * 0.2);
    return period * between(0.98, 1.02);
  });
  return bed.voice();
};

/** Quelqu'un retient son souffle, tout près. */
const breath = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 6);
  bed.rhythm((output, at) => {
    const pace = between(0.9, 1.15);
    // l'air qui entre siffle plus haut que l'air qui sort
    burst(output, {
      at,
      color: "pink",
      type: "bandpass",
      from: 900,
      to: 1900,
      q: 1.4,
      peak: 0.42,
      attack: 0.75 * pace,
      decay: 0.4,
    });
    burst(output, {
      at: at + 1.35 * pace,
      color: "pink",
      type: "bandpass",
      from: 1100,
      to: 420,
      q: 1.1,
      peak: 0.6,
      attack: 0.3,
      decay: 1.2 * pace,
    });
    return 3.1 * pace;
  });
  return bed.voice();
};

/** Des voix qui chuchotent, et qui viennent de partout. */
const whispers = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.5);
  const room = createRoom(bed, 2, 0.16);
  const murmur = () => {
    const isClose = Math.random() < 0.3;
    speak(
      place(room, {
        distance: isClose ? 0.2 : between(0.8, 2),
        pan: between(-1, 1),
      }),
      { who: anyAdult(), style: "whisper" }
    );
  };
  murmur();
  bed.every(0.6, 2.2, murmur);
  return bed.voice();
};

/** Une horloge dans une pièce vide. */
const clock = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 2.8);
  const hall = createHall(ctx, 1.2);
  chain(hall, gain(ctx, 0.35), bed.output);
  let isTock = false;
  bed.rhythm((output, at) => {
    const pitch = isTock ? 1250 : 1750;
    isTock = !isTock;
    [output, hall].forEach((target) => {
      burst(target, {
        at,
        type: "bandpass",
        from: pitch,
        q: 5,
        peak: 1,
        attack: 0.001,
        decay: 0.03,
      });
      ping(target, { at, from: pitch / 4, peak: 0.25, decay: 0.05 });
    });
    return 1;
  });
  return bed.voice();
};

/** Quelque chose d'énorme, sous le sol. */
const rumble = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 0.65);
  const body = bed.noise("brown", 0.75, filter(ctx, "lowpass", 130));
  bed.sway(body.gain, 0.3, 0.06);
  const growl = bed.tone("sine", 46, 0.22);
  bed.sway(growl.volume.gain, 0.12, 0.09);
  bed.sway(growl.source.frequency, 5, 0.13);
  const upper = bed.tone("triangle", 92, 0.09);
  bed.sway(upper.source.frequency, 9, 0.11);
  bed.every(7, 16, (output) =>
    burst(output, {
      color: "brown",
      from: 120,
      to: 320,
      peak: 0.8,
      attack: 1.6,
      decay: 2.2,
    })
  );
  return bed.voice();
};

/**
 * Des cordes qui semblent monter sans fin : chaque voix grimpe d'octave en
 * octave, entre en silence par le bas et s'efface en haut (gamme de Shepard).
 */
const risingStrings = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 1.5);
  const OCTAVES = 5;
  const CLIMB_SECONDS = 14;
  const veil = filter(ctx, "lowpass", 2400, 0.5);
  // l'archet tremble
  const bow = gain(ctx, 0.8);
  chain(veil, bow, bed.output);
  bed.sway(bow.gain, 0.2, 6.5);
  const voices = Array.from({ length: OCTAVES * 2 }, (_, index) => {
    const { source, volume } = bed.tone("sawtooth", 110, 0);
    volume.disconnect();
    volume.connect(veil);
    // deux rangs d'instruments, au demi-ton : le frottement met mal à l'aise
    const isSecond = index >= OCTAVES;
    return {
      source,
      volume,
      start: (index % OCTAVES) + (isSecond ? 1 / 12 : 0),
      last: -1,
    };
  });
  const startedAt = ctx.currentTime;
  const climb = () => {
    const now = ctx.currentTime;
    voices.forEach((voice) => {
      const place = (voice.start + (now - startedAt) / CLIMB_SECONDS) % OCTAVES;
      const pitch = 65 * Math.pow(2, place);
      const level = Math.pow(Math.sin((Math.PI * place) / OCTAVES), 2) * 0.085;
      // de retour en bas : le saut se fait pendant qu'on ne l'entend pas
      if (place < voice.last || voice.last < 0) {
        voice.source.frequency.setValueAtTime(pitch, now);
      } else {
        voice.source.frequency.setTargetAtTime(pitch, now, 0.25);
      }
      voice.volume.gain.setTargetAtTime(level, now, 0.25);
      voice.last = place;
    });
  };
  climb();
  bed.repeat(0.2, climb);
  return bed.voice();
};

/** Des tambours de guerre, au loin puis tout proches, puis au loin. */
const warDrums = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 2.2);
  chain(hall, gain(ctx, 0.35), bed.output);
  // un pas de marche : fort, faible, faible, fort, faible, -, fort, faible
  const PATTERN = [1, 0.35, 0.45, 0.8, 0.35, 0, 0.75, 0.5];
  let step = 0;
  bed.rhythm((output, at) => {
    const accent = PATTERN[step % PATTERN.length];
    const strength = accent * (0.75 + 0.25 * Math.sin(step / 20));
    step++;
    if (strength > 0) {
      [output, hall].forEach((target) => {
        ping(target, {
          at,
          from: 105,
          to: 52,
          peak: 0.85 * strength,
          decay: 0.34,
        });
        burst(target, {
          at,
          from: 700,
          to: 120,
          peak: 0.45 * strength,
          decay: 0.09,
        });
      });
    }
    return 0.31;
  });
  return bed.voice();
};

/** On marche, là, derrière ; puis plus rien ; puis ça reprend. */
const footsteps = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 1.6);
  chain(hall, gain(ctx, 0.5), bed.output);
  let left = 5;
  let side = -0.6;
  bed.rhythm((output, at) => {
    const pan = panned(ctx, output, side);
    pan.connect(hall);
    ping(pan, { at, from: 130, to: 62, peak: 0.6, decay: 0.09 });
    burst(pan, { at, from: 1400, to: 300, peak: 0.6, decay: 0.05 });
    // la semelle qui frotte
    burst(pan, {
      at: at + 0.09,
      type: "bandpass",
      from: 2400,
      q: 1,
      peak: 0.09,
      attack: 0.03,
      decay: 0.12,
    });
    side = Math.max(-0.9, Math.min(0.9, side + between(-0.1, 0.25)));
    left--;
    if (left > 0) return between(0.68, 0.82);
    left = 4 + Math.floor(Math.random() * 5);
    side = between(-0.9, 0.3);
    return between(2.5, 5);
  });
  return bed.voice();
};

/** Plusieurs ambiances ensemble, chacune à son niveau. */
const blend = (
  ctx: BaseAudioContext,
  parts: Array<[voice: Voice, level: number]>,
  addTo?: (bed: Bed) => void
): Voice => {
  const bed = new Bed(ctx);
  parts.forEach(([part, level]) =>
    chain(part.output, gain(ctx, level), bed.output)
  );
  addTo?.(bed);
  const voice = bed.voice();
  return {
    output: voice.output,
    stop: () => {
      parts.forEach(([part]) => part.stop());
      voice.stop();
    },
  };
};

/** Du bois ou un gond qui force : des à-coups de plus en plus serrés. */
const creak = (output: AudioNode, level: number, pitch: number) => {
  const wood = filter(output.context, "bandpass", pitch * 4, 1.2);
  wood.connect(panned(output.context, output, between(-0.8, 0.8)));
  const steps = 14 + Math.floor(Math.random() * 22);
  const isRising = Math.random() < 0.6;
  let at = 0;
  for (let i = 0; i < steps; i++) {
    const progress = isRising ? i / steps : 1 - i / steps;
    ping(wood, {
      at,
      type: "sawtooth",
      from: pitch * (1 + progress * 0.7) * between(0.96, 1.04),
      peak: level * Math.sin((Math.PI * (i + 1)) / (steps + 1)) + 0.001,
      attack: 0.002,
      decay: 0.035,
    });
    at += (0.075 - progress * 0.045) * between(0.85, 1.15);
  }
};

const BELL_PARTIALS = [
  [0.5, 0.35, 5],
  [1, 0.4, 4.2],
  [1.19, 0.25, 3.2],
  [1.5, 0.15, 2.6],
  [2, 0.25, 2],
  [2.74, 0.12, 1.2],
] as const;

const METAL = [1, 1.48, 2.13, 2.89, 3.71];

const clang = (
  output: AudioNode,
  at: number,
  pitch: number,
  peak: number,
  decay: number
) =>
  METAL.forEach((ratio, index) =>
    ping(output, {
      at,
      type: "triangle",
      from: pitch * ratio,
      peak: peak / (index + 1),
      attack: 0.001,
      decay: decay / (1 + index * 0.5),
    })
  );

const market = (ctx: BaseAudioContext): Voice =>
  blend(ctx, [], (bed) => {
    const square = createRoom(bed, 0.9, 0.07);
    square.gain.value = 1.7;
    chatter(bed, square, { people: 13, distance: [1.5, 6], pause: [0.2, 2] });
    // les marchands appellent le client
    bed.every(2.5, 7, () =>
      speak(place(square, { distance: between(1.5, 4) }), {
        who: anyAdult(),
        style: "shout",
      })
    );
    // une charrette passe, tirée au pas
    bed.every(9, 20, (output) => {
      const pan = panned(ctx, output, between(-0.8, 0.8));
      const steps = 8 + Math.floor(Math.random() * 8);
      for (let i = 0; i < steps; i++) {
        const level = 0.3 * Math.sin((Math.PI * (i + 1)) / (steps + 1));
        const at = i * 0.3 + (i % 2) * 0.05;
        ping(pan, { at, from: 900, to: 420, peak: level, decay: 0.05 });
        burst(pan, { at, from: 1800, to: 400, peak: level, decay: 0.03 });
      }
    });
    // la clochette d'un marchand, des pièces sur un étal
    bed.every(6, 15, (output) => {
      const pan = panned(ctx, output, between(-0.9, 0.9));
      [0, 0.22, 0.44].forEach((at) => clang(pan, at, 1900, 0.05, 0.35));
    });
    bed.every(3, 8, (output) => {
      const pan = panned(ctx, output, between(-0.9, 0.9));
      const coins = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < coins; i++) {
        clang(pan, i * 0.07, between(3200, 4600), 0.04, 0.09);
      }
    });
  });

const forge = (ctx: BaseAudioContext): Voice =>
  blend(ctx, [[fire(ctx), 0.9]], (bed) => {
    // le soufflet
    const bellows = bed.noise("pink", 0.1, filter(ctx, "bandpass", 420, 0.8));
    bed.sway(bellows.gain, 0.09, 0.28);
    let left = 5;
    bed.rhythm((output, at) => {
      const peak = between(0.26, 0.36);
      clang(output, at, between(1080, 1140), peak, 0.5);
      burst(output, {
        at,
        type: "highpass",
        from: 3000,
        peak: 0.25,
        attack: 0.001,
        decay: 0.03,
      });
      // le marteau rebondit sur l'enclume
      clang(output, at + 0.16, 1110, peak * 0.25, 0.2);
      left--;
      if (left > 0) return between(0.68, 0.74);
      left = 4 + Math.floor(Math.random() * 5);
      return between(3, 6);
    });
    bed.every(18, 35, (output) =>
      // le fer rouge dans l'eau
      burst(output, {
        type: "highpass",
        from: 1500,
        to: 4500,
        peak: 0.35,
        attack: 0.05,
        decay: 2.2,
      })
    );
  });

const stream = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const water = bed.noise(
    "pink",
    0.3,
    filter(ctx, "highpass", 400),
    filter(ctx, "lowpass", 3200)
  );
  bed.sway(water.gain, 0.06, 0.21);
  bed.every(0.04, 0.2, (output) => {
    const pitch = between(380, 1300);
    ping(panned(ctx, output, between(-0.8, 0.8)), {
      from: pitch,
      to: pitch * between(1.2, 1.7),
      peak: between(0.02, 0.13),
      attack: 0.008,
      decay: between(0.03, 0.08),
    });
  });
  return bed.voice();
};

const swamp = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  bed.noise("brown", 0.16, filter(ctx, "lowpass", 400));
  // des mouches, qui s'approchent et repartent
  const flies = bed.tone("sawtooth", 172, 0.012);
  bed.sway(flies.volume.gain, 0.011, 0.17);
  bed.sway(flies.source.frequency, 14, 0.6);
  bed.every(0.5, 2.4, (output) => {
    const pan = panned(ctx, output, between(-0.9, 0.9));
    const pitch = between(130, 260);
    const throat = filter(ctx, "bandpass", pitch * 5, 3);
    throat.connect(pan);
    const croaks = 1 + Math.floor(Math.random() * 3);
    const level = between(0.15, 0.5);
    for (let croak = 0; croak < croaks; croak++) {
      for (let i = 0; i < 9; i++) {
        ping(throat, {
          at: croak * 0.42 + i * 0.021,
          type: "sawtooth",
          from: pitch * (1 + i * 0.02),
          peak: level,
          decay: 0.018,
        });
      }
    }
  });
  bed.every(1.5, 6, (output) => {
    // la vase qui fait des bulles
    const pan = panned(ctx, output, between(-0.7, 0.7));
    for (let i = 0; i < 3; i++) {
      const pitch = between(110, 230);
      ping(pan, {
        at: i * between(0.1, 0.25),
        from: pitch,
        to: pitch * 2,
        peak: 0.3,
        attack: 0.02,
        decay: 0.08,
      });
    }
  });
  return bed.voice();
};

const temple = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 4);
  chain(hall, gain(ctx, 0.5), bed.output);
  const choir = gain(ctx, 1);
  choir.connect(hall);
  chain(choir, gain(ctx, 0.35), bed.output);
  // une bouche ouverte sur « o » : deux résonances
  const mouths = [
    filter(ctx, "bandpass", 430, 4),
    filter(ctx, "bandpass", 820, 6),
  ];
  mouths.forEach((mouth) => mouth.connect(choir));
  // mode de ré, sans note sensible : du plain-chant plutôt qu'un air
  const SCALE = [0, 2, 3, 5, 7, 5, 3, 2];
  const singers = [0.994, 1, 1.007, 0.5].map((ratio) => {
    const { source, volume } = bed.tone("sawtooth", 146.8 * ratio, 0.22);
    volume.disconnect();
    mouths.forEach((mouth) => volume.connect(mouth));
    bed.sway(source.detune, 9, between(3.8, 5));
    return { source, ratio };
  });
  let step = 0;
  bed.every(1.3, 2.9, () => {
    // un degré à la fois, le plus souvent
    step += Math.random() < 0.8 ? 1 : 2;
    const pitch = 146.8 * Math.pow(2, SCALE[step % SCALE.length] / 12);
    singers.forEach(({ source, ratio }) => {
      if (ratio === 0.5) return;
      source.frequency.setTargetAtTime(pitch * ratio, ctx.currentTime, 0.09);
    });
  });
  bed.every(16, 30, () =>
    BELL_PARTIALS.forEach(([ratio, peak, decay]) =>
      ping(hall, { from: 220 * ratio, peak: peak * 0.5, decay })
    )
  );
  return bed.voice();
};

const ship = (ctx: BaseAudioContext): Voice =>
  blend(ctx, [[sea(ctx), 0.7]], (bed) => {
    bed.every(1.6, 4.5, (output) => creak(output, 0.5, between(85, 170)));
    bed.every(5, 12, (output) =>
      // une vague contre la coque
      burst(panned(ctx, output, between(-0.6, 0.6)), {
        color: "brown",
        from: 600,
        to: 120,
        peak: 0.7,
        attack: 0.12,
        decay: 0.9,
      })
    );
  });

const camp = (ctx: BaseAudioContext): Voice =>
  blend(ctx, [
    [fire(ctx), 0.8],
    [nightAmbience(ctx), 0.9],
  ]);

const chains = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 2.4);
  chain(hall, gain(ctx, 0.5), bed.output);
  const drag = () => {
    const pan = panned(ctx, bed.output, between(-0.8, 0.8));
    pan.connect(hall);
    const seconds = between(0.7, 1.5);
    burst(pan, {
      type: "bandpass",
      from: 1700,
      to: 900,
      q: 0.8,
      peak: 0.16,
      attack: 0.2,
      decay: seconds,
    });
    const links = Math.floor(seconds * 16);
    for (let i = 0; i < links; i++) {
      const at = (i / links) * seconds + between(0, 0.05);
      clang(pan, at, between(1300, 2600), between(0.05, 0.2), 0.09);
    }
  };
  bed.repeat(3.2, drag);
  drag();
  return bed.voice();
};

const creaks = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 1.6);
  chain(hall, gain(ctx, 0.4), bed.output);
  bed.noise("brown", 0.12, filter(ctx, "lowpass", 180));
  const force = () => {
    const pitch = between(95, 260);
    const both = gain(ctx, 1);
    both.connect(bed.output);
    both.connect(hall);
    creak(both, 0.75, pitch);
  };
  force();
  bed.every(1.8, 5.5, force);
  bed.every(6, 14, (output) => {
    // une planche lâche d'un coup
    burst(output, { from: 2600, to: 300, peak: 0.6, decay: 0.05 });
    ping(output, { from: 190, to: 90, peak: 0.4, decay: 0.08 });
  });
  return bed.voice();
};

const insects = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const swarm = bed.noise("white", 0.05, filter(ctx, "bandpass", 5200, 1.5));
  bed.sway(swarm.gain, 0.035, 0.31);
  [148, 157, 211].forEach((pitch, index) => {
    const wing = bed.tone("sawtooth", pitch, 0.03);
    bed.sway(wing.volume.gain, 0.026, 0.13 + index * 0.07);
    bed.sway(wing.source.frequency, 16, 0.4 + index * 0.23);
  });
  // des pattes, par vagues qui traversent la pièce
  bed.every(0.1, 0.5, (output) => {
    const pan = panned(ctx, output, between(-1, 1));
    const legs = 6 + Math.floor(Math.random() * 12);
    const pitch = between(2600, 5200);
    for (let i = 0; i < legs; i++) {
      burst(pan, {
        at: i * between(0.018, 0.035),
        type: "bandpass",
        from: pitch * between(0.8, 1.2),
        q: 5,
        peak: between(0.1, 0.45),
        attack: 0.001,
        decay: 0.008,
      });
    }
  });
  return bed.voice();
};

/** Une berceuse fausse, dont le ressort fatigue puis se remonte. */
const musicBox = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const hall = createHall(ctx, 2.2);
  chain(hall, gain(ctx, 0.4), bed.output);
  // demi-tons depuis le la ; null : un silence
  const TUNE = [0, 3, 7, 12, 8, 7, 3, null, 2, 5, 8, 11, 7, 5, 2, null];
  // chaque lame a sa propre fausseté, toujours la même
  const detune = TUNE.map(() => between(-0.28, 0.28));
  let step = 0;
  bed.rhythm((output, at) => {
    const index = step % TUNE.length;
    const note = TUNE[index];
    const fatigue = (step % (TUNE.length * 2)) / (TUNE.length * 2);
    step++;
    if (note !== null) {
      const pitch = 880 * Math.pow(2, (note + detune[index]) / 12);
      [output, hall].forEach((target) => {
        ping(target, { at, from: pitch, peak: 0.3, attack: 0.002, decay: 1.1 });
        ping(target, { at, from: pitch * 3.01, peak: 0.09, decay: 0.3 });
        // le peigne qui accroche
        ping(target, { at, from: pitch * 6.3, peak: 0.04, decay: 0.03 });
      });
    }
    return 0.34 + fatigue * fatigue * 0.4;
  });
  return bed.voice();
};

type BuiltinAmbience = {
  id: string;
  label: string;
  /** Un lieu, du monde autour, ou de quoi serrer la gorge. */
  group: "place" | "people" | "stress";
  create: (ctx: BaseAudioContext) => Voice;
};

const AMBIENCES: ReadonlyArray<BuiltinAmbience> = [
  { id: "fire", label: "Feu de camp", group: "place", create: fire },
  { id: "camp", label: "Campement", group: "place", create: camp },
  { id: "crowd", label: "Taverne", group: "place", create: crowd },
  { id: "market", label: "Marché", group: "place", create: market },
  { id: "forge", label: "Forge", group: "place", create: forge },
  { id: "temple", label: "Temple", group: "place", create: temple },
  { id: "forest", label: "Forêt", group: "place", create: forest },
  { id: "night", label: "Nuit", group: "place", create: nightAmbience },
  { id: "sea", label: "Mer", group: "place", create: sea },
  { id: "ship", label: "Navire", group: "place", create: ship },
  { id: "stream", label: "Ruisseau", group: "place", create: stream },
  { id: "swamp", label: "Marais", group: "place", create: swamp },
  { id: "cave", label: "Grotte", group: "place", create: cave },
  { id: "rain", label: "Pluie", group: "place", create: (ctx) => rain(ctx) },
  {
    id: "wind",
    label: "Vent",
    group: "place",
    create: (ctx) => wind(ctx, 0.6),
  },
  {
    id: "conversation",
    label: "Conversation",
    group: "people",
    create: conversation,
  },
  {
    id: "next-room",
    label: "Salle à côté",
    group: "people",
    create: nextRoom,
  },
  { id: "throng", label: "Foule", group: "people", create: throng },
  { id: "riot", label: "Foule en colère", group: "people", create: riot },
  { id: "prayer", label: "Prière", group: "people", create: prayer },
  { id: "children", label: "Enfants", group: "people", create: children },
  { id: "dread", label: "Tension", group: "stress", create: dread },
  {
    id: "heartbeat",
    label: "Cœur qui bat",
    group: "stress",
    create: heartbeat,
  },
  {
    id: "racing-heart",
    label: "Cœur affolé",
    group: "stress",
    create: racingHeart,
  },
  { id: "breath", label: "Respiration", group: "stress", create: breath },
  { id: "whispers", label: "Murmures", group: "stress", create: whispers },
  { id: "clock", label: "Tic-tac", group: "stress", create: clock },
  { id: "footsteps", label: "Pas", group: "stress", create: footsteps },
  { id: "rumble", label: "Grondement", group: "stress", create: rumble },
  {
    id: "rising-strings",
    label: "Cordes",
    group: "stress",
    create: risingStrings,
  },
  { id: "war-drums", label: "Tambours", group: "stress", create: warDrums },
  { id: "chains", label: "Chaînes", group: "stress", create: chains },
  { id: "creaks", label: "Bois qui craque", group: "stress", create: creaks },
  { id: "insects", label: "Insectes", group: "stress", create: insects },
  {
    id: "music-box",
    label: "Boîte à musique",
    group: "stress",
    create: musicBox,
  },
];

type BuiltinEffect = {
  id: string;
  label: string;
  group: "scene" | "danger" | "people";
  /** Durée à peu près, pendant laquelle la musique s'efface. */
  seconds: number;
  play: (output: AudioNode) => void;
};

const EFFECTS: ReadonlyArray<BuiltinEffect> = [
  {
    id: "thunder",
    label: "Tonnerre",
    group: "danger",
    seconds: 4,
    play: (output) => thunder(output),
  },
  {
    id: "explosion",
    label: "Explosion",
    group: "danger",
    seconds: 3,
    play: (output) => {
      ping(output, { from: 120, to: 28, peak: 0.9, decay: 0.9 });
      burst(output, { from: 6000, to: 90, peak: 0.9, decay: 1.6 });
      burst(output, {
        at: 0.1,
        color: "brown",
        from: 500,
        to: 50,
        peak: 0.8,
        attack: 0.08,
        decay: 2.4,
      });
    },
  },
  {
    id: "knock",
    label: "On frappe",
    group: "scene",
    seconds: 1.5,
    play: (output) =>
      [0, 0.32, 0.64].forEach((at) => {
        ping(output, { at, from: 170, to: 85, peak: 0.8, decay: 0.12 });
        burst(output, {
          at,
          type: "bandpass",
          from: 900,
          q: 1.5,
          peak: 0.5,
          decay: 0.04,
        });
      }),
  },
  {
    id: "door",
    label: "Porte",
    group: "scene",
    seconds: 2.5,
    play: (output) => {
      // le grincement : des à-coups de plus en plus serrés, puis elle claque
      const ctx = output.context;
      const wood = gain(ctx, 3.2);
      wood.connect(output);
      const hinge = gain(ctx, 1);
      [620, 1350, 2700].forEach((pitch) =>
        chain(hinge, filter(ctx, "bandpass", pitch, 5), wood)
      );
      let at = 0;
      for (let i = 0; i < 34; i++) {
        const progress = i / 34;
        ping(hinge, {
          at,
          type: "sawtooth",
          from: 210 + Math.sin(progress * 5) * 90 + progress * 160,
          peak: 0.13,
          attack: 0.002,
          decay: 0.03,
        });
        at += 0.065 - progress * 0.03;
      }
      burst(output, {
        at: at + 0.15,
        from: 700,
        to: 80,
        peak: 0.9,
        decay: 0.3,
      });
      ping(output, { at: at + 0.15, from: 95, to: 45, peak: 0.8, decay: 0.3 });
    },
  },
  {
    id: "bell",
    label: "Cloche",
    group: "scene",
    seconds: 5,
    play: (output) =>
      BELL_PARTIALS.forEach(([ratio, peak, decay]) =>
        ping(output, { from: 330 * ratio, peak, decay })
      ),
  },
  {
    id: "horn",
    label: "Cor",
    group: "scene",
    seconds: 3,
    play: (output) => {
      const ctx = output.context;
      const brass = filter(ctx, "lowpass", 900, 1.5);
      brass.connect(output);
      [0, 0.75].forEach((at, index) =>
        [1, 1.005, 2].forEach((ratio) =>
          ping(brass, {
            at,
            type: "sawtooth",
            from: 147 * ratio * (index === 0 ? 1 : 1.5),
            peak: 0.24 / ratio,
            attack: 0.12,
            decay: index === 0 ? 0.7 : 2,
          })
        )
      );
    },
  },
  {
    id: "sword",
    label: "Épées",
    group: "danger",
    seconds: 1.5,
    play: (output) =>
      [0, 0.28].forEach((at) => {
        const pitch = between(1700, 2300);
        [1, 1.48, 2.13, 2.89, 3.71].forEach((ratio, index) =>
          ping(output, {
            at,
            type: "triangle",
            from: pitch * ratio,
            peak: 0.24 / (index + 1),
            attack: 0.001,
            decay: 0.7 / (1 + index * 0.4),
          })
        );
        burst(output, {
          at,
          type: "highpass",
          from: 4000,
          peak: 0.35,
          attack: 0.001,
          decay: 0.05,
        });
      }),
  },
  {
    id: "magic",
    label: "Magie",
    group: "scene",
    seconds: 2.5,
    play: (output) => {
      const ctx = output.context;
      const hall = createHall(ctx, 2);
      hall.connect(output);
      for (let i = 0; i < 18; i++) {
        const pitch = 660 * Math.pow(2, [0, 4, 7, 11, 14][i % 5] / 12);
        ping(panned(ctx, hall, between(-0.8, 0.8)), {
          at: i * 0.055,
          from: pitch * (1 + Math.floor(i / 5) * 0.5),
          peak: 0.16,
          decay: 0.5,
        });
      }
      burst(output, {
        type: "bandpass",
        from: 700,
        to: 6000,
        q: 4,
        peak: 0.25,
        attack: 0.8,
        decay: 0.6,
      });
    },
  },
  {
    id: "roar",
    label: "Rugissement",
    group: "danger",
    seconds: 2.5,
    play: (output) => {
      const ctx = output.context;
      const at = ctx.currentTime;
      const throat = filter(ctx, "bandpass", 420, 1.2);
      const volume = gain(ctx, 0);
      strike(volume.gain, at, 1, 0.25, 1.8);
      throat.frequency.setValueAtTime(300, at);
      throat.frequency.linearRampToValueAtTime(800, at + 0.5);
      throat.frequency.linearRampToValueAtTime(220, at + 2);
      chain(throat, volume, output);
      [62, 67, 93].forEach((pitch) => {
        const voice = ctx.createOscillator();
        voice.type = "sawtooth";
        voice.frequency.setValueAtTime(pitch, at);
        voice.frequency.linearRampToValueAtTime(pitch * 1.7, at + 0.5);
        voice.frequency.linearRampToValueAtTime(pitch * 0.6, at + 2);
        // le râle : une voix qui tremble trente fois par seconde
        const rattle = ctx.createOscillator();
        rattle.frequency.value = between(24, 36);
        const depth = gain(ctx, pitch * 0.35);
        rattle.connect(depth);
        depth.connect(voice.frequency);
        const level = gain(ctx, 0.7);
        chain(voice, level, throat);
        [voice, rattle].forEach((source) => {
          source.start(at);
          source.stop(at + 2.2);
        });
      });
      burst(output, {
        color: "pink",
        type: "bandpass",
        from: 600,
        to: 250,
        q: 0.8,
        peak: 0.7,
        attack: 0.3,
        decay: 1.6,
      });
    },
  },
  {
    id: "impact",
    label: "Choc sourd",
    group: "danger",
    seconds: 1,
    play: (output) => {
      ping(output, { from: 110, to: 35, peak: 1, decay: 0.45 });
      burst(output, { from: 900, to: 100, peak: 0.6, decay: 0.18 });
    },
  },
  {
    id: "jolt",
    label: "Sursaut",
    group: "danger",
    seconds: 2.5,
    play: (output) => {
      // un grattement de cordes très haut, sur un coup de masse
      const ctx = output.context;
      const hall = createHall(ctx, 1.5);
      chain(hall, gain(ctx, 0.4), output);
      const veil = filter(ctx, "lowpass", 5200, 0.7);
      veil.connect(output);
      veil.connect(hall);
      [622, 659, 698, 932, 988, 1047].forEach((pitch) =>
        ping(veil, {
          type: "sawtooth",
          from: pitch,
          to: pitch * 1.04,
          peak: 0.13,
          attack: 0.015,
          decay: 1.3,
        })
      );
      ping(output, { from: 90, to: 30, peak: 0.9, decay: 0.7 });
      burst(output, { from: 5000, to: 200, peak: 0.5, decay: 0.2 });
    },
  },
  {
    id: "howl",
    label: "Hurlement",
    group: "danger",
    seconds: 4,
    play: (output) => {
      const ctx = output.context;
      const at = ctx.currentTime;
      const hall = createHall(ctx, 3);
      chain(hall, gain(ctx, 0.5), output);
      const far = panned(ctx, output, between(-0.6, 0.6));
      far.connect(hall);
      [1, 2, 3].forEach((ratio) => {
        const voice = ctx.createOscillator();
        // il monte d'un coup, tient la note, puis retombe
        voice.frequency.setValueAtTime(270 * ratio, at);
        voice.frequency.exponentialRampToValueAtTime(510 * ratio, at + 0.6);
        voice.frequency.linearRampToValueAtTime(490 * ratio, at + 1.9);
        voice.frequency.exponentialRampToValueAtTime(300 * ratio, at + 3);
        const volume = gain(ctx, 0);
        volume.gain.setValueAtTime(0, at);
        volume.gain.linearRampToValueAtTime(0.32 / (ratio * ratio), at + 0.5);
        volume.gain.setValueAtTime(0.32 / (ratio * ratio), at + 1.9);
        volume.gain.linearRampToValueAtTime(0, at + 3);
        chain(voice, volume, far);
        voice.start(at);
        voice.stop(at + 3.1);
      });
    },
  },
  {
    id: "laughter",
    label: "Rires",
    group: "people",
    seconds: 3,
    play: (output) => {
      const near = gain(output.context, 2.4);
      near.connect(output);
      laughter(near, 6, 1.2);
    },
  },
  {
    id: "cheers",
    label: "Acclamations",
    group: "people",
    seconds: 5,
    play: (output) => {
      const near = gain(output.context, 1.5);
      near.connect(output);
      for (let i = 0; i < 16; i++) {
        speak(place(near, { distance: between(1, 3.5) }), {
          who: anyAdult(),
          style: "cheer",
          at: i < 6 ? between(0, 0.25) : between(0.2, 2.4),
        });
      }
      playBuffer(near, renderApplause(4.5, 26), 0.3);
    },
  },
  {
    id: "applause",
    label: "Applaudissements",
    group: "people",
    seconds: 5,
    play: (output) => {
      const near = gain(output.context, 2);
      near.connect(output);
      playBuffer(near, renderApplause(5, 34), 0);
    },
  },
  {
    id: "gasp",
    label: "Stupeur",
    group: "people",
    seconds: 2,
    play: (output) => {
      const near = gain(output.context, 1.8);
      near.connect(output);
      for (let i = 0; i < 9; i++) {
        speak(place(near, { distance: between(0.8, 2.5) }), {
          who: anyAdult(),
          style: "gasp",
          at: between(0, 0.18),
        });
      }
    },
  },
  {
    id: "scream",
    label: "Cri",
    group: "people",
    seconds: 2.5,
    play: (output) => {
      const { context } = output;
      const near = gain(context, 2.6);
      near.connect(output);
      chain(near, createHall(context, 1.6), gain(context, 0.12), output);
      const woman = { ...createSpeaker("woman"), pitch: between(215, 260) };
      const cry = renderSpeech(composeSpeech("scream"), woman, "scream");
      playBuffer(near, toBuffer(cry), 0);
    },
  },
  {
    id: "success",
    label: "Réussite",
    group: "scene",
    seconds: 2,
    play: (output) =>
      [0, 4, 7, 12].forEach((step, index) =>
        [1, 2].forEach((ratio) =>
          ping(output, {
            at: index * 0.13,
            type: "triangle",
            from: 392 * ratio * Math.pow(2, step / 12),
            peak: 0.3 / ratio,
            attack: 0.01,
            decay: index === 3 ? 1.3 : 0.35,
          })
        )
      ),
  },
  {
    id: "failure",
    label: "Échec",
    group: "scene",
    seconds: 2,
    play: (output) =>
      [0, -1, -2, -6].forEach((step, index) =>
        ping(output, {
          at: index * 0.26,
          type: "triangle",
          from: 233 * Math.pow(2, step / 12),
          peak: 0.4,
          attack: 0.02,
          decay: index === 3 ? 1.2 : 0.28,
        })
      ),
  },
];

/** Mesurés puis corrigés : passer d'un son à l'autre ne surprend personne. */
const LEVELS: Record<string, number> = {
  camp: 1.3,
  market: 0.8,
  temple: 1.5,
  forest: 2.8,
  night: 2.8,
  sea: 1.9,
  ship: 1.6,
  stream: 2.3,
  swamp: 2,
  cave: 1.5,
  rain: 1.5,
  wind: 1.4,
  insects: 1.6,
  breath: 1.4,
  chains: 1.5,
  creaks: 1.5,
  "next-room": 0.22,
  throng: 0.5,
  riot: 0.75,
  dread: 0.7,
  rumble: 0.7,
  laughter: 0.6,
  scream: 0.5,
  applause: 1.8,
  magic: 3.2,
  horn: 1.7,
  thunder: 1.8,
  explosion: 0.75,
  bell: 0.75,
  sword: 1.3,
};

export const BUILTIN_AMBIENCES = AMBIENCES.map(
  (ambience): BuiltinAmbience => ({
    ...ambience,
    create: (ctx) => {
      const { output, stop } = ambience.create(ctx);
      const level = gain(ctx, LEVELS[ambience.id] ?? 1);
      output.connect(level);
      return { output: level, stop };
    },
  })
);

export const BUILTIN_EFFECTS = EFFECTS.map(
  (effect): BuiltinEffect => ({
    ...effect,
    play: (output) => {
      const level = gain(output.context, LEVELS[effect.id] ?? 1);
      level.connect(output);
      effect.play(level);
      // l'écho compris, il ne reste rien à entendre
      window.setTimeout(() => level.disconnect(), (effect.seconds + 6) * 1000);
    },
  })
);
