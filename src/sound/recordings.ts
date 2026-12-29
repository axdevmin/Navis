/**
 * Les vrais enregistrements fournis avec Navis (`public/sounds`, sources et
 * licences dans `CREDITS.md`), réglés d'avance au même niveau perçu.
 */
import { buildUrl } from "../public-url";

/** Un son qui dure ; `stop` libère tout ce qu'il a démarré. */
export type Voice = { output: AudioNode; stop: () => void };

/** Gardés un an par les navigateurs : à changer avec un enregistrement. */
const VERSION = 2;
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

const wait = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const download = async (
  name: string,
  isWanted: (attempt: number) => boolean
): Promise<ArrayBuffer> => {
  for (let attempt = 1; ; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetch(buildUrl(`/sounds/${name}.m4a?v=${VERSION}`));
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

/** Un lieu enregistré, qui tourne sans raccord à partir d'un point au hasard. */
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
      source.start(at, LOOP_EDGE_SECONDS + Math.random() * seconds);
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

export const playTake = (
  output: AudioNode,
  names: ReadonlyArray<string>,
  number: number
) => {
  const ctx = output.context;
  const askedAt = Date.now();
  loadTake(pickTake(names, number))
    // décoder vide le tampon reçu : on en garde l'original
    .then((data) => ctx.decodeAudioData(data.slice(0)))
    .then((buffer) => {
      if (Date.now() - askedAt > LATEST_EFFECT_MS) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.onended = () => source.disconnect();
      source.start();
    })
    .catch(console.error);
};
