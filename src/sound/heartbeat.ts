/**
 * Le seul son que Navis fabrique lui-même : un cœur sous la peau, qu'aucun
 * micro ne capte. Tous les autres sont de vrais enregistrements : voir
 * `recordings.ts`.
 */
import type { Voice } from "./recordings";

/** Mesuré, pour s'entendre comme les enregistrements. */
const LEVEL = 0.8;
const ATTACK_SECONDS = 0.012;

/** Un coup sourd : la note tombe pendant qu'elle s'éteint. */
const beat = (
  output: AudioNode,
  {
    at,
    from,
    to,
    peak,
    decay,
  }: Record<"at" | "from" | "to" | "peak" | "decay", number>
) => {
  const ctx = output.context;
  const start = ctx.currentTime + at;
  const end = start + ATTACK_SECONDS + decay;
  const source = ctx.createOscillator();
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(to, end);
  const volume = ctx.createGain();
  volume.gain.value = 0;
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(peak, start + ATTACK_SECONDS);
  volume.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(volume);
  volume.connect(output);
  source.start(start);
  source.stop(end + 0.05);
};

export const heartbeat = (ctx: BaseAudioContext): Voice => {
  const output = ctx.createGain();
  output.gain.value = LEVEL;
  let timer = 0;
  const schedule = () => {
    // à peine irrégulier, comme un vrai
    timer = window.setTimeout(() => {
      beat(output, { at: 0, from: 62, to: 38, peak: 0.95, decay: 0.16 });
      beat(output, { at: 0.27, from: 54, to: 34, peak: 0.7, decay: 0.2 });
      schedule();
    }, 1000 + Math.random() * 20);
  };
  schedule();
  return {
    output,
    stop: () => {
      window.clearTimeout(timer);
      output.disconnect();
    },
  };
};
