/**
 * Les sons que Navis fabrique lui-même : ceux qu'aucun micro ne capte (la
 * tension, un cœur sous la peau) et les signaux de jeu. Tous les autres sont
 * de vrais enregistrements : voir `recordings.ts`.
 */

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

export const dread = (ctx: BaseAudioContext): Voice => {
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

export const heartbeat = (ctx: BaseAudioContext): Voice => {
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
export const racingHeart = (ctx: BaseAudioContext): Voice => {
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
export const breath = (ctx: BaseAudioContext): Voice => {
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

/** Quelque chose d'énorme, sous le sol. */
export const rumble = (ctx: BaseAudioContext): Voice => {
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
export const risingStrings = (ctx: BaseAudioContext): Voice => {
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

/** Une berceuse fausse, dont le ressort fatigue puis se remonte. */
export const musicBox = (ctx: BaseAudioContext): Voice => {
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

export const horn = (output: AudioNode) => {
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
};

export const jolt = (output: AudioNode) => {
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
};

export const success = (output: AudioNode) =>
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
  );

export const failure = (output: AudioNode) =>
  [0, -1, -2, -6].forEach((step, index) =>
    ping(output, {
      at: index * 0.26,
      type: "triangle",
      from: 233 * Math.pow(2, step / 12),
      peak: 0.4,
      attack: 0.02,
      decay: index === 3 ? 1.2 : 0.28,
    })
  );
