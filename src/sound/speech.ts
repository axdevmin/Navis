/**
 * Des gens qui parlent, sans aucun mot : une gorge, une bouche et des
 * syllabes tirées au hasard. On reconnaît des voix, jamais une phrase.
 */

export const SPEECH_RATE = 24000;

export type SpeechStyle =
  | "talk"
  | "whisper"
  | "shout"
  | "laugh"
  | "cheer"
  | "pray"
  | "gasp"
  | "scream";

export type Speaker = {
  /** Hauteur de la voix, en hertz. */
  pitch: number;
  /** Taille de la bouche : 1 pour un homme, plus pour une femme, un enfant. */
  tract: number;
  /** Débit : 1 est posé. */
  pace: number;
  /** Souffle dans la voix, de 0 à 1. */
  breath: number;
};

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: ReadonlyArray<T>): T =>
  items[Math.floor(Math.random() * items.length)];

export const createSpeaker = (kind: "man" | "woman" | "child"): Speaker => {
  const [pitch, tract, pace] =
    kind === "man"
      ? [between(92, 138), between(0.96, 1.05), between(0.9, 1.15)]
      : kind === "woman"
      ? [between(178, 235), between(1.12, 1.2), between(0.95, 1.2)]
      : [between(270, 340), between(1.28, 1.42), between(1, 1.25)];
  return { pitch, tract, pace, breath: between(0.05, 0.3) };
};

/** Un instant de parole ; la bouche glisse de l'un à l'autre. */
type Segment = {
  seconds: number;
  /** Les trois résonances qui font reconnaître une voyelle. */
  mouth: readonly [number, number, number];
  voice: number;
  /** Air qui passe dans la gorge : « h », chuchotement. */
  air: number;
  /** Air qui siffle entre les dents, et à quelle hauteur. */
  hiss: number;
  hissPitch: number;
  /** Hauteur, par rapport à celle de la voix. */
  lift: number;
};

const VOWELS = [
  [750, 1300, 2500],
  [390, 2150, 2750],
  [550, 1800, 2550],
  [290, 2250, 3000],
  [410, 850, 2450],
  [310, 780, 2300],
  [290, 1850, 2250],
  [480, 1450, 2450],
  [600, 1000, 2550],
] as const;
const [AH, , , , OH, , , UH] = VOWELS;
/** « p, t, k » : la hauteur du petit souffle quand la bouche s'ouvre. */
const STOPS = [900, 3800, 1900];
const HISSES = [
  [5200, 0.5],
  [2900, 0.55],
  [4200, 0.16],
] as const;

const segment = (
  seconds: number,
  mouth: Segment["mouth"],
  patch: Partial<Segment> = {}
): Segment => ({
  seconds,
  mouth,
  voice: 1,
  air: 0,
  hiss: 0,
  hissPitch: 4000,
  lift: 1,
  ...patch,
});

const silence = (seconds: number) => segment(seconds, UH, { voice: 0, air: 0 });

const consonant = (
  mouth: Segment["mouth"],
  lift: number
): ReadonlyArray<Segment> => {
  const roll = Math.random();
  if (roll < 0.36) {
    const isVoiced = Math.random() < 0.45;
    const hissPitch = pick(STOPS);
    return [
      segment(between(0.035, 0.06), [220, mouth[1], mouth[2]], {
        voice: isVoiced ? 0.18 : 0,
        lift,
      }),
      segment(0.014, mouth, { voice: 0.1, hiss: 0.5, hissPitch, lift }),
    ];
  }
  if (roll < 0.58) {
    const [hissPitch, hiss] = pick(HISSES);
    return [
      segment(between(0.06, 0.1), [300, mouth[1], mouth[2]], {
        voice: Math.random() < 0.4 ? 0.3 : 0,
        hiss,
        hissPitch,
        lift,
      }),
    ];
  }
  if (roll < 0.76) {
    // « m, n » : la bouche est fermée, le son passe par le nez
    return [
      segment(between(0.05, 0.075), [250, between(1000, 1700), 2300], {
        voice: 0.45,
        lift,
      }),
    ];
  }
  if (roll < 0.92) {
    return [
      segment(between(0.04, 0.06), [360, between(1000, 1500), 2400], {
        voice: 0.55,
        lift,
      }),
    ];
  }
  return [];
};

/** Quelques syllabes d'un seul souffle ; la dernière s'allonge. */
const breathGroup = (
  syllables: number,
  options: { stretch?: number; lively?: number } = {}
): Array<Segment> => {
  const { stretch = 1, lively = 1 } = options;
  const isQuestion = Math.random() < 0.3;
  const segments: Array<Segment> = [];
  for (let i = 0; i < syllables; i++) {
    const progress = syllables > 1 ? i / (syllables - 1) : 1;
    const isLast = i === syllables - 1;
    const accent = isLast
      ? isQuestion
        ? 0.32
        : -0.2
      : 0.12 - progress * 0.18 + between(-0.09, 0.13);
    const lift = 1 + accent * lively;
    const mouth = pick(VOWELS);
    segments.push(
      ...consonant(mouth, lift),
      segment(between(0.06, 0.115) * stretch * (isLast ? 1.8 : 1), mouth, {
        voice: isLast && !isQuestion ? 0.7 : between(0.75, 1),
        lift,
      })
    );
  }
  return segments;
};

/** Ce qui se dit. Le même texte peut être dit par plusieurs personnes. */
export const composeSpeech = (style: SpeechStyle): Array<Segment> => {
  const segments: Array<Segment> = [];
  switch (style) {
    case "talk":
    case "whisper":
      for (let group = 1 + Math.floor(Math.random() * 3); group > 0; group--) {
        segments.push(...breathGroup(3 + Math.floor(Math.random() * 7)));
        segments.push(silence(between(0.12, 0.35)));
      }
      return segments;
    case "shout":
      return breathGroup(1 + Math.floor(Math.random() * 4), {
        stretch: 1.7,
        lively: 1.6,
      });
    case "pray":
      // une seule note, qui retombe à la fin du verset
      return breathGroup(10 + Math.floor(Math.random() * 6), {
        stretch: 1.7,
        lively: 0.12,
      });
    case "laugh": {
      const mouth = pick([AH, UH, OH]);
      const bursts = 4 + Math.floor(Math.random() * 7);
      for (let i = 0; i < bursts; i++) {
        const progress = i / bursts;
        const lift = 1.55 - progress * 0.6 + between(-0.05, 0.05);
        const level = 1 - progress * 0.6;
        segments.push(
          segment(between(0.07, 0.1), mouth, { voice: 0, air: 0.5, lift }),
          segment(between(0.07, 0.1), mouth, { voice: level, air: 0.2, lift })
        );
      }
      return segments;
    }
    case "cheer": {
      const mouth = pick([AH, VOWELS[1], VOWELS[2], OH]);
      const seconds = between(0.8, 1.9);
      return [
        segment(0.08, [300, 900, 2300], { voice: 0.5, lift: 1.3 }),
        segment(seconds * 0.35, mouth, { lift: between(1.7, 2.1) }),
        segment(seconds * 0.65, mouth, { voice: 0.8, lift: 1.4 }),
      ];
    }
    case "gasp":
      return [
        segment(0.18, UH, { voice: 0, air: 0.9 }),
        segment(between(0.35, 0.5), OH, { lift: 1.45, air: 0.2 }),
        segment(between(0.4, 0.6), OH, { voice: 0.7, lift: 1.05 }),
      ];
    case "scream":
      return [
        segment(0.1, AH, { voice: 0.5, lift: 2.1 }),
        segment(0.5, AH, { lift: 3.7, air: 0.15 }),
        segment(0.5, AH, { lift: 3.5, air: 0.2 }),
        segment(0.35, AH, { voice: 0.6, lift: 2.3, air: 0.2 }),
      ];
  }
};

/** Une résonance de la bouche. */
class Resonance {
  private a = 0;
  private b = 0;
  private c = 0;
  private y1 = 0;
  private y2 = 0;

  tune(frequency: number, width: number) {
    const r = Math.exp((-Math.PI * width) / SPEECH_RATE);
    this.b = 2 * r * Math.cos((2 * Math.PI * frequency) / SPEECH_RATE);
    this.c = -r * r;
    this.a = 1 - this.b - this.c;
  }

  run(x: number) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Les réglages de la bouche ne changent que tous les tant d'échantillons. */
const STEP = 48;
const TAIL_SECONDS = 0.12;
const LOUDNESS = 0.13;

/** Fait dire ces syllabes à cette personne. */
export const renderSpeech = (
  segments: ReadonlyArray<Segment>,
  speaker: Speaker,
  style: SpeechStyle
): Float32Array => {
  const isWhisper = style === "whisper";
  const isLoud = style === "shout" || style === "cheer" || style === "scream";
  // rires et cris ont leur propre durée ; seule la parole a un débit
  const pace = style === "talk" || style === "shout" ? speaker.pace : 1;
  const seconds = segments.reduce((sum, it) => sum + it.seconds / pace, 0);
  const length = Math.ceil((seconds + TAIL_SECONDS) * SPEECH_RATE);
  const out = new Float32Array(length);

  const mouth = [0, 1, 2, 3, 4].map(() => new Resonance());
  const teeth = new Resonance();
  mouth[3].tune(3450 * speaker.tract, 240);
  mouth[4].tune(4400 * speaker.tract, 320);

  const stepSeconds = STEP / SPEECH_RATE;
  const glide = 1 - Math.exp(-stepSeconds / 0.016);
  const quick = 1 - Math.exp(-stepSeconds / 0.007);
  const slow = 1 - Math.exp(-stepSeconds / 0.035);
  const basePitch =
    speaker.pitch * (style === "shout" ? 1.55 : style === "pray" ? 0.9 : 1);
  /** Une voix poussée se referme plus sec : elle en devient claquante. */
  const open = isLoud ? 0.48 : 0.62;
  const muffle = isLoud ? 0.35 : 0.6;

  const now = { ...segments[0], mouth: [...segments[0].mouth], voice: 0 };
  let index = 0;
  let left = segments[0].seconds / pace;
  let phase = Math.random();
  let pitch = basePitch * segments[0].lift;
  let shimmer = 1;
  let drift = 0;
  let glottis = 0;
  let lastNoise = 0;

  for (let i = 0; i < length; i++) {
    if (i % STEP === 0) {
      while (left <= 0 && index < segments.length) {
        index++;
        if (index < segments.length) left += segments[index].seconds / pace;
      }
      left -= stepSeconds;
      const target = segments[index];
      now.voice += ((target?.voice ?? 0) - now.voice) * quick;
      now.air += ((target?.air ?? 0) - now.air) * quick;
      now.hiss += ((target?.hiss ?? 0) - now.hiss) * quick;
      if (target) {
        for (let k = 0; k < 3; k++) {
          now.mouth[k] += (target.mouth[k] - now.mouth[k]) * glide;
        }
        now.hissPitch = target.hissPitch;
        now.lift += (target.lift - now.lift) * slow;
      }
      // une voix n'est jamais tout à fait stable
      drift = drift * 0.98 + (Math.random() - 0.5) * 0.006;
      pitch = basePitch * now.lift * (1 + drift);
      const raise = isWhisper ? 1.18 : isLoud ? 1.12 : 1;
      const widen = isWhisper ? 1.6 : 1;
      mouth[0].tune(now.mouth[0] * speaker.tract * raise, 80 * widen);
      mouth[1].tune(now.mouth[1] * speaker.tract, 110 * widen);
      mouth[2].tune(now.mouth[2] * speaker.tract, 160 * widen);
      teeth.tune(Math.min(9500, now.hissPitch * speaker.tract), 1500);
    }

    phase += pitch / SPEECH_RATE;
    if (phase >= 1) {
      phase -= 1;
      shimmer = 1 + (Math.random() - 0.5) * (style === "scream" ? 0.9 : 0.14);
      phase += (Math.random() - 0.5) * (style === "scream" ? 0.05 : 0.012);
      if (phase < 0) phase = 0;
    }
    // les cordes vocales s'ouvrent doucement et se referment d'un coup
    const t = phase / open;
    const pulse = phase < open ? (2 * t - 3 * t * t) * shimmer : 0;
    glottis += (pulse - glottis) * (1 - muffle);
    const noise = Math.random() * 2 - 1;
    const isOpen = phase < open ? 1 : 0.35;
    const spoken = isWhisper
      ? noise * 0.35 * now.voice
      : glottis * now.voice +
        noise * isOpen * 0.22 * speaker.breath * now.voice;
    let x = spoken + noise * 0.28 * now.air;
    for (let k = 0; k < 5; k++) x = mouth[k].run(x);
    // l'air entre les dents ne passe pas par la bouche
    const sharp = noise - lastNoise;
    lastNoise = noise;
    out[i] = x + teeth.run(sharp) * now.hiss * (isWhisper ? 0.5 : 0.35);
  }

  // toutes les voix à la même force : c'est la distance qui les sépare
  let sum = 0;
  let heard = 0;
  for (let i = 0; i < length; i++) {
    if (Math.abs(out[i]) < 0.002) continue;
    sum += out[i] * out[i];
    heard++;
  }
  const level = heard > 0 ? LOUDNESS / Math.sqrt(sum / heard) : 0;
  const fade = Math.floor(TAIL_SECONDS * SPEECH_RATE * 0.5);
  for (let i = 0; i < length; i++) {
    const end = Math.min(1, (length - 1 - i) / fade);
    out[i] = Math.tanh(out[i] * level) * end;
  }
  return out;
};
