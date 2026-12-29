/**
 * Les sons fournis avec Navis, fabriqués à la volée : aucun fichier à
 * télécharger, aucun droit d'auteur, et une pluie qui ne boucle jamais.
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

  /** Fait lentement monter et descendre un réglage. */
  sway(param: AudioParam, amount: number, hertz: number) {
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = hertz;
    const depth = gain(this.ctx, amount);
    lfo.connect(depth);
    depth.connect(param);
    lfo.start(this.ctx.currentTime + Math.random() / hertz / 4);
    this.sources.push(lfo);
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

/** Écho d'une grande salle, fabriqué lui aussi. */
const createHall = (ctx: BaseAudioContext, seconds: number) => {
  const length = Math.floor(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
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

const cricket = (output: AudioNode) => {
  const pan = panned(output.context, output, between(-0.9, 0.9));
  const pitch = between(4100, 4900);
  const level = between(0.02, 0.07);
  const chirps = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < chirps * 3; i++) {
    ping(pan, {
      at: Math.floor(i / 3) * 0.19 + (i % 3) * 0.028,
      from: pitch,
      peak: level,
      decay: 0.02,
    });
  }
};

const nightAmbience = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  bed.noise("brown", 0.12, filter(ctx, "lowpass", 500));
  bed.every(0.2, 0.9, cricket);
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
  const swell = bed.noise("pink", 0.45, filter(ctx, "lowpass", 1100));
  bed.sway(swell.gain, 0.32, 0.09);
  const foam = bed.noise("white", 0.07, filter(ctx, "highpass", 2500));
  bed.sway(foam.gain, 0.065, 0.13);
  bed.noise("brown", 0.35, filter(ctx, "lowpass", 160));
  return bed.voice();
};

const forest = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx);
  const leaves = bed.noise(
    "pink",
    0.14,
    filter(ctx, "highpass", 900),
    filter(ctx, "lowpass", 6000)
  );
  bed.sway(leaves.gain, 0.09, 0.08);
  bed.every(0.8, 4, (output) => {
    const pan = panned(ctx, output, between(-0.9, 0.9));
    const pitch = between(2200, 4600);
    const notes = 2 + Math.floor(Math.random() * 5);
    const level = between(0.03, 0.12);
    for (let i = 0; i < notes; i++) {
      ping(pan, {
        at: i * between(0.09, 0.16),
        from: pitch * between(0.85, 1.15),
        to: pitch * between(0.8, 1.3),
        peak: level,
        attack: 0.01,
        decay: between(0.05, 0.12),
      });
    }
  });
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

const crowd = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 2);
  bed.noise("pink", 0.1, filter(ctx, "bandpass", 500, 0.6));
  // une dizaine de voix sans mots : un timbre qui saute de syllabe en syllabe
  for (let i = 0; i < 10; i++) {
    const pan = ctx.createStereoPanner();
    pan.pan.value = between(-0.9, 0.9);
    const pitch = between(95, 230);
    const throat = ctx.createOscillator();
    throat.type = "sawtooth";
    throat.frequency.value = pitch;
    const mouth = filter(ctx, "bandpass", 600, 4);
    const volume = gain(ctx, 0);
    chain(throat, mouth, volume, pan, bed.output);
    throat.start();
    bed["sources"].push(throat);
    let isTalking = Math.random() < 0.5;
    bed.every(0.12, 0.3, () => {
      if (Math.random() < 0.06) isTalking = !isTalking;
      const at = ctx.currentTime;
      const isSyllable = isTalking && Math.random() < 0.8;
      volume.gain.setTargetAtTime(
        isSyllable ? between(0.03, 0.1) : 0,
        at,
        0.04
      );
      mouth.frequency.setTargetAtTime(between(350, 1500), at, 0.05);
      throat.frequency.setTargetAtTime(pitch * between(0.9, 1.2), at, 0.06);
    });
  }
  bed.every(1.5, 7, (output) => {
    // deux chopes qui se cognent
    const pan = panned(ctx, output, between(-0.8, 0.8));
    const pitch = between(1500, 2600);
    ping(pan, { from: pitch, peak: 0.07, decay: 0.12 });
    ping(pan, { from: pitch * 2.4, peak: 0.03, decay: 0.08 });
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

/** Des voix sans mots, qui viennent de partout. */
const whispers = (ctx: BaseAudioContext): Voice => {
  const bed = new Bed(ctx, 7);
  const hall = createHall(ctx, 1.8);
  chain(hall, gain(ctx, 0.5), bed.output);
  const murmur = () => {
    const pan = panned(ctx, bed.output, between(-1, 1));
    pan.connect(hall);
    const level = between(0.35, 0.9);
    const syllables = 4 + Math.floor(Math.random() * 7);
    let at = 0;
    for (let i = 0; i < syllables; i++) {
      const isHiss = Math.random() < 0.3;
      burst(pan, {
        at,
        color: isHiss ? "white" : "pink",
        type: "bandpass",
        from: isHiss ? between(4200, 6500) : between(900, 2600),
        to: isHiss ? undefined : between(900, 2600),
        q: isHiss ? 2 : 4,
        peak: level * (isHiss ? 0.3 : 1),
        attack: between(0.02, 0.05),
        decay: between(0.07, 0.16),
      });
      at += between(0.11, 0.24);
    }
  };
  murmur();
  bed.every(0.5, 2.2, murmur);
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
  blend(ctx, [[crowd(ctx), 1.1]], (bed) => {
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
  /** « place » : un lieu ; « stress » : de quoi serrer la gorge. */
  group: "place" | "stress";
  create: (ctx: BaseAudioContext) => Voice;
};

export const BUILTIN_AMBIENCES: ReadonlyArray<BuiltinAmbience> = [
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
  /** Durée à peu près, pendant laquelle la musique s'efface. */
  seconds: number;
  play: (output: AudioNode) => void;
};

export const BUILTIN_EFFECTS: ReadonlyArray<BuiltinEffect> = [
  {
    id: "thunder",
    label: "Tonnerre",
    seconds: 4,
    play: (output) => thunder(output),
  },
  {
    id: "explosion",
    label: "Explosion",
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
    seconds: 2.5,
    play: (output) => {
      // le grincement : des à-coups de plus en plus serrés, puis elle claque
      let at = 0;
      for (let i = 0; i < 34; i++) {
        const progress = i / 34;
        ping(output, {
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
    seconds: 5,
    play: (output) =>
      BELL_PARTIALS.forEach(([ratio, peak, decay]) =>
        ping(output, { from: 330 * ratio, peak, decay })
      ),
  },
  {
    id: "horn",
    label: "Cor",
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
    seconds: 1,
    play: (output) => {
      ping(output, { from: 110, to: 35, peak: 1, decay: 0.45 });
      burst(output, { from: 900, to: 100, peak: 0.6, decay: 0.18 });
    },
  },
  {
    id: "jolt",
    label: "Sursaut",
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
    id: "success",
    label: "Réussite",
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
