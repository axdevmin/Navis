import * as React from "react";

/**
 * - `rest` : immobile, en biais comme dans le logo ;
 * - `search` : elle cherche le nord, pendant un chargement ;
 * - `drift` : elle flotte autour du nord, pendant une attente ;
 * - `lost` : elle s'affole, sans connexion ;
 * - `north` : elle se fixe, c'est prêt ;
 * - `west`, `east` : elle montre le choix de gauche ou de droite.
 */
export type NeedleState =
  | "rest"
  | "search"
  | "drift"
  | "lost"
  | "north"
  | "west"
  | "east";

export const REST_ANGLE = -43;

/** Là où l'aiguille s'arrête, après s'être balancée. */
const TARGETS = { north: 0, west: -90, east: 90 };

const isTarget = (state: NeedleState): state is keyof typeof TARGETS =>
  state in TARGETS;

/** Les mêmes angles et la même durée dans index.html, avant le JavaScript. */
const LOOPS: Record<
  "search" | "drift" | "lost",
  { angles: number[]; duration: number }
> = {
  search: { angles: [-43, 64, -38, 26, -55, 40, -43], duration: 5400 },
  drift: { angles: [-7, 5, -2, 6, -7], duration: 11000 },
  lost: { angles: [-30, 150, 95, 290, 215, 330], duration: 7000 },
};

const toTransform = (angle: number) => `rotate(${angle}deg)`;

const readAngle = (element: Element) => {
  const matrix = /matrix\(([^,]+),([^,]+)/.exec(
    getComputedStyle(element).transform
  );
  if (!matrix) return 0;
  return (Math.atan2(Number(matrix[2]), Number(matrix[1])) * 180) / Math.PI;
};

/**
 * Anime l'aiguille sans passer par React ni par le fil principal, occupé à
 * préparer la carte au moment précis où on la regarde.
 */
export const useNeedle = (
  state: NeedleState
): {
  ref: React.RefObject<HTMLSpanElement>;
  style: React.CSSProperties;
} => {
  const ref = React.useRef<HTMLSpanElement>(null);
  const lastAngle = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (
      !element?.animate ||
      state === "rest" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    let animation: Animation;
    if (isTarget(state)) {
      const target = TARGETS[state];
      const swing = (lastAngle.current ?? REST_ANGLE) - target;
      animation = element.animate(
        [swing, -swing * 0.28, swing * 0.08, 0].map((offset) => ({
          transform: toTransform(target + offset),
          easing: "ease-in-out",
        })),
        { duration: 900 }
      );
    } else {
      const { angles, duration } = LOOPS[state];
      animation = element.animate(
        angles.map((angle) => ({
          transform: toTransform(angle),
          easing: "ease-in-out",
        })),
        { duration, iterations: Infinity }
      );
      // Le chargement passe par plusieurs écrans : calée sur l'horloge de la
      // page, l'aiguille continue son mouvement de l'un à l'autre.
      animation.currentTime = performance.now() % duration;
    }
    return () => {
      lastAngle.current = readAngle(element);
      animation.cancel();
    };
  }, [state]);

  return {
    ref,
    style: {
      transform: toTransform(
        isTarget(state) ? TARGETS[state] : state === "drift" ? 0 : REST_ANGLE
      ),
    },
  };
};
