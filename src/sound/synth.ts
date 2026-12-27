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
  const bed = new Bed(ctx);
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

type BuiltinAmbience = {
  id: string;
  label: string;
  create: (ctx: BaseAudioContext) => Voice;
};

export const BUILTIN_AMBIENCES: ReadonlyArray<BuiltinAmbience> = [
  { id: "fire", label: "Feu de camp", create: fire },
  { id: "crowd", label: "Taverne", create: crowd },
  { id: "forest", label: "Forêt", create: forest },
  { id: "night", label: "Nuit", create: nightAmbience },
  { id: "sea", label: "Mer", create: sea },
  { id: "cave", label: "Grotte", create: cave },
  { id: "rain", label: "Pluie", create: (ctx) => rain(ctx) },
  { id: "wind", label: "Vent", create: (ctx) => wind(ctx, 0.6) },
  { id: "dread", label: "Tension", create: dread },
  { id: "heartbeat", label: "Cœur qui bat", create: heartbeat },
];

const BELL_PARTIALS = [
  [0.5, 0.35, 5],
  [1, 0.4, 4.2],
  [1.19, 0.25, 3.2],
  [1.5, 0.15, 2.6],
  [2, 0.25, 2],
  [2.74, 0.12, 1.2],
] as const;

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
