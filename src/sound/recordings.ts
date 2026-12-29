/**
 * Les vrais enregistrements fournis avec Navis (`public/sounds`, sources et
 * licences dans `CREDITS.md`), réglés d'avance au même niveau perçu.
 */
import { buildUrl } from "../public-url";

/** Un son qui dure ; `stop` libère tout ce qu'il a démarré. */
export type Voice = { output: AudioNode; stop: () => void };

/** Gardés un an par les navigateurs : à changer avec un enregistrement. */
const VERSION = 3;
/**
 * Marge au début et à la fin d'une boucle, où le son continue de tourner : le
 * raccord tombe juste, même si le décodeur décale le fichier d'un rien.
 */
const LOOP_EDGE_SECONDS = 0.5;
const ARRIVAL_FADE_SECONDS = 0.8;
const MAX_RETRY_MS = 8000;
/** Essais pour un effet ; un lieu, lui, insiste tant qu'on veut l'entendre. */
const EFFECT_ATTEMPTS = 3;
/** Au-delà, un effet arriverait après la bataille : mieux vaut se taire. */
const LATEST_EFFECT_MS = 2500;

export const getRecordingUrl = (name: string) =>
  buildUrl(`/sounds/${name}.m4a?v=${VERSION}`);

const wait = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const download = async (
  name: string,
  isWanted: (attempt: number) => boolean
): Promise<ArrayBuffer> => {
  for (let attempt = 1; ; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetch(getRecordingUrl(name));
      if (response.ok) return await response.arrayBuffer();
    } catch (error) {
      console.error(error);
    }
    // absent du serveur : insister n'y changerait rien
    const isMissing =
      response !== null && !response.ok && response.status < 500;
    if (isMissing || !isWanted(attempt)) {
      throw new Error(`Son introuvable : ${name}`);
    }
    await wait(Math.min(MAX_RETRY_MS, 1000 * 2 ** (attempt - 1)));
  }
};

const START_ATTEMPTS = 24;
/** Durée jugée : le fondu d'arrivée en masque la première moitié. */
const HEARD_SECONDS = 1.5;
/** Un point sur vingt suffit à juger d'un niveau. */
const LEVEL_STEP = 20;

const getPower = (samples: Float32Array, from: number, to: number) => {
  let sum = 0;
  let count = 0;
  for (let i = Math.floor(from); i < Math.min(to, samples.length); i++) {
    if (i % LEVEL_STEP !== 0) continue;
    sum += samples[i] * samples[i];
    count++;
  }
  return count === 0 ? 0 : sum / count;
};

/**
 * Où commencer une boucle : au hasard, mais là où l'on entend quelque chose.
 * Sinon, cliquer sur « Pas » pendant qu'il s'arrête semblerait ne rien faire.
 */
export const pickLoopStart = (
  buffer: Pick<AudioBuffer, "sampleRate" | "getChannelData">,
  seconds: number,
  random: () => number = Math.random
): number => {
  const samples = buffer.getChannelData(0);
  const measure = (from: number, length: number) =>
    getPower(
      samples,
      from * buffer.sampleRate,
      (from + length) * buffer.sampleRate
    );
  const usual = measure(LOOP_EDGE_SECONDS, seconds);
  let best = { start: LOOP_EDGE_SECONDS, power: -1 };
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt++) {
    const start = LOOP_EDGE_SECONDS + random() * seconds;
    const power = measure(start, HEARD_SECONDS);
    if (power >= usual / 2) return start;
    if (power > best.power) best = { start, power };
  }
  return best.start;
};

/** Un lieu enregistré, qui tourne sans raccord. */
export const loopRecording = (ctx: BaseAudioContext, name: string): Voice => {
  const output = ctx.createGain();
  output.gain.value = 0;
  let source: AudioBufferSourceNode | null = null;
  let isStopped = false;
  download(name, () => !isStopped)
    .then((data) => (isStopped ? null : ctx.decodeAudioData(data)))
    .then((buffer) => {
      if (!buffer || isStopped) return;
      // les boucles durent un nombre entier de secondes
      const seconds = Math.round(buffer.duration - 2 * LOOP_EDGE_SECONDS);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = LOOP_EDGE_SECONDS;
      source.loopEnd = LOOP_EDGE_SECONDS + seconds;
      source.connect(output);
      const at = ctx.currentTime;
      output.gain.setValueAtTime(0, at);
      output.gain.linearRampToValueAtTime(1, at + ARRIVAL_FADE_SECONDS);
      source.start(at, pickLoopStart(buffer, seconds));
    })
    .catch(console.error);
  return {
    output,
    stop: () => {
      isStopped = true;
      source?.stop();
      output.disconnect();
    },
  };
};

/** Gardés tels que reçus : décodés, ils prendraient trente fois la place. */
const takes = new Map<string, Promise<ArrayBuffer>>();
const loadTake = (name: string) => {
  let data = takes.get(name);
  if (!data) {
    data = download(name, (attempt) => attempt < EFFECT_ATTEMPTS);
    takes.set(name, data);
    // un échec ne condamne pas l'effet pour toute la séance
    data.catch(() => takes.delete(name));
  }
  return data;
};

/** Charge d'avance, l'un après l'autre : le premier appui sonne aussitôt. */
export const preloadTakes = async (names: ReadonlyArray<string>) => {
  for (const name of names) {
    await loadTake(name).catch(console.error);
  }
};

/**
 * `number` compte les effets de la table : deux coups de suite sonnent
 * différemment, et tous les écrans d'une même pièce jouent la même prise.
 */
export const pickTake = (
  names: ReadonlyArray<string>,
  number: number
): string => names[number % names.length];

/** `onEnd` : fini, arrêté ou jamais parti. Rend de quoi l'arrêter à `at`. */
export const playTake = (
  output: AudioNode,
  names: ReadonlyArray<string>,
  number: number,
  onEnd: () => void
): ((at: number) => void) => {
  const ctx = output.context;
  const askedAt = Date.now();
  let source: AudioBufferSourceNode | null = null;
  let isStopped = false;
  loadTake(pickTake(names, number))
    // décoder vide le tampon reçu : on en garde l'original
    .then((data) => ctx.decodeAudioData(data.slice(0)))
    .then((buffer) => {
      if (isStopped || Date.now() - askedAt > LATEST_EFFECT_MS) {
        onEnd();
        return;
      }
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.onended = onEnd;
      source.start();
    })
    .catch((error) => {
      console.error(error);
      onEnd();
    });
  return (at) => {
    isStopped = true;
    source?.stop(at);
  };
};
