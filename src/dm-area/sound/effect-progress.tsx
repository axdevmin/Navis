import * as React from "react";
import styled from "@emotion/styled/macro";
import { keyframes } from "@emotion/react";
import { ds } from "../../design-system";
import { buildApiUrl } from "../../public-url";
import { BUILTIN_EFFECTS } from "../../sound/builtin-sounds";
import { getRecordingUrl, pickTake } from "../../sound/recordings";

type Effect = { number: number; sound: string; isStopped: boolean };
/** Un bruitage que la table entend en ce moment. */
export type EffectRun = { number: number; startedAt: number; seconds: number };
export type EffectRuns = ReadonlyMap<string, EffectRun>;

/** Un coup d'épée est fini avant qu'on ait visé la croix. */
const MIN_STOPPABLE_SECONDS = 3;
export const canStop = ({ seconds }: EffectRun) =>
  seconds >= MIN_STOPPABLE_SECONDS;

const durations = new Map<string, Promise<number>>();
/** Lue dans l'en-tête du fichier : le son peut sortir sur un autre écran. */
const readDuration = (url: string): Promise<number> => {
  const known = durations.get(url);
  if (known) return known;
  const duration = new Promise<number>((resolve, reject) => {
    const element = new Audio();
    element.preload = "metadata";
    element.onloadedmetadata = () => {
      resolve(element.duration);
      element.removeAttribute("src");
    };
    element.onerror = () => reject(new Error(`Durée illisible : ${url}`));
    element.src = url;
  });
  durations.set(url, duration);
  duration.catch(() => durations.delete(url));
  return duration;
};

const getUrl = ({ sound, number }: Pick<Effect, "sound" | "number">) => {
  const builtin = BUILTIN_EFFECTS.find(({ id }) => id === sound);
  return builtin
    ? // la prise que joue la table, pas une autre
      getRecordingUrl(pickTake(builtin.takes, number))
    : buildApiUrl(`/sounds/${sound}`);
};

/**
 * Les bruitages en train de jouer, d'où que vienne l'ordre et où que sorte le
 * son. Relancé avant sa fin, un bruitage repart du début.
 */
export const useEffectRuns = (
  effects: ReadonlyArray<Effect> | undefined
): EffectRuns => {
  const [runs, setRuns] = React.useState<EffectRuns>(new Map());
  const lastRef = React.useRef<number | null>(null);
  const timersRef = React.useRef(new Set<number>());
  const effectsRef = React.useRef(effects);
  effectsRef.current = effects;

  React.useEffect(() => {
    if (!effects) return;
    const last = lastRef.current;
    lastRef.current = Math.max(0, ...effects.map(({ number }) => number));
    // à l'ouverture de la page, ceux d'avant sont finis
    if (last === null) return;
    const isStopped = (number: number) =>
      effectsRef.current?.some((it) => it.number === number && it.isStopped);
    setRuns((runs) => {
      const left = Array.from(runs).filter(([, run]) => !isStopped(run.number));
      return left.length === runs.size ? runs : new Map(left);
    });
    const startedAt = Date.now();
    for (const effect of effects.filter(({ number }) => number > last)) {
      const { sound, number } = effect;
      readDuration(getUrl(effect))
        .then((seconds) => {
          const left = startedAt + seconds * 1000 - Date.now();
          if (!Number.isFinite(left) || left <= 0 || isStopped(number)) return;
          setRuns((runs) => {
            if ((runs.get(sound)?.number ?? 0) > number) return runs;
            return new Map(runs).set(sound, { number, startedAt, seconds });
          });
          const timer = window.setTimeout(() => {
            timersRef.current.delete(timer);
            setRuns((runs) => {
              if (runs.get(sound)?.number !== number) return runs;
              const next = new Map(runs);
              next.delete(sound);
              return next;
            });
          }, left);
          timersRef.current.add(timer);
        })
        .catch(console.error);
    }
  }, [effects]);

  React.useEffect(
    () => () => timersRef.current.forEach((timer) => clearTimeout(timer)),
    []
  );
  return runs;
};

/** À poser avec `key={run.number}` : une relance repart du début. */
export const EffectProgress = (props: {
  run: EffectRun;
}): React.ReactElement => {
  // figé : un nouvel affichage du bouton ne doit pas faire sauter la barre
  const [style] = React.useState(
    () =>
      ({
        "--seconds": `${props.run.seconds}s`,
        animationDelay: `${(props.run.startedAt - Date.now()) / 1000}s`,
      } as React.CSSProperties)
  );
  return <Fill aria-hidden data-effect-progress style={style} />;
};

const advance = keyframes`
  from {
    transform: scaleX(0);
  }
`;

const Fill = styled.i`
  position: absolute;
  inset: 0;
  border-bottom: 2px solid ${ds.colors.accent};
  background: ${ds.colors.accentMuted};
  transform-origin: left;
  animation: ${advance} linear both;
  /* il dit où en est le son : gardé même quand on limite les animations */
  animation-duration: var(--seconds) !important;
  pointer-events: none;
`;
