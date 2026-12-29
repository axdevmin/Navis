import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { NeedleState, REST_ANGLE, useNeedle } from "./use-needle";

/**
 * L'emblème de la Boussole : barre de navire, rose des vents, et au centre une
 * aiguille qui dit où en est Navis. index.html, `public/images/icons` et les
 * images d'Android reprennent ces tracés.
 */
const RAYS_LIGHT =
  "M37.12 15.72L40.34 11.86L38.51 16.29ZM47.13 24.11L52.14 23.66L47.71 25.49ZM48.28 37.12L52.14 40.34L47.71 38.51ZM39.89 47.13L40.34 52.14L38.51 47.71ZM26.88 48.28L23.66 52.14L25.49 47.71ZM16.87 39.89L11.86 40.34L16.29 38.51ZM15.72 26.88L11.86 23.66L16.29 25.49ZM24.11 16.87L23.66 11.86L25.49 16.29ZM42.11 18.07L50.03 13.97L44.02 19.98ZM45.93 42.11L50.03 50.03L44.02 44.02ZM21.89 45.93L13.97 50.03L19.98 44.02ZM18.07 21.89L13.97 13.97L19.98 19.98ZM49 28.4L61.5 32L49 32ZM35.6 49L32 61.5L32 49ZM15 35.6L2.5 32L15 32ZM28.4 15L32 0.5L32 15Z";
const RAYS_DARK =
  "M38.51 16.29L40.34 11.86L39.89 16.87ZM47.71 25.49L52.14 23.66L48.28 26.88ZM47.71 38.51L52.14 40.34L47.13 39.89ZM38.51 47.71L40.34 52.14L37.12 48.28ZM25.49 47.71L23.66 52.14L24.11 47.13ZM16.29 38.51L11.86 40.34L15.72 37.12ZM16.29 25.49L11.86 23.66L16.87 24.11ZM25.49 16.29L23.66 11.86L26.88 15.72ZM44.02 19.98L50.03 13.97L45.93 21.89ZM44.02 44.02L50.03 50.03L42.11 45.93ZM19.98 44.02L13.97 50.03L18.07 42.11ZM19.98 19.98L13.97 13.97L21.89 18.07ZM49 32L61.5 32L49 35.6ZM32 49L32 61.5L28.4 49ZM15 32L2.5 32L15 28.4ZM32 15L32 0.5L35.6 15Z";
const NEEDLE_LIGHT = "M32 18.8L28.5 32L32 45.2Z";
const NEEDLE_DARK = "M32 18.8L35.5 32L32 45.2Z";
/** En petit : quatre pointes, un anneau épais, une seule teinte. */
const SMALL_RAYS =
  "M49.5 26.8L61.5 32L49.5 37.2ZM37.2 49.5L32 61.5L26.8 49.5ZM14.5 37.2L2.5 32L14.5 26.8ZM26.8 14.5L32 0.5L37.2 14.5Z";
const SMALL_NEEDLE = "M32 19.4L27.4 32L32 44.6L36.6 32Z";

const TONES = {
  brass: { light: "#f0cf8e", dark: "#8d6a2e", ring: ds.colors.accent },
  muted: { light: "#8a8a90", dark: "#4a4a50", ring: "#6a6a70" },
};

const Frame = styled.span`
  position: relative;
  display: block;
  flex-shrink: 0;

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
`;

const Needle = styled.span`
  position: absolute;
  display: block;
  inset: 0;
  will-change: transform;
`;

/** Le grand dessin, à partir de 40 px. Purement décoratif : pas de texte. */
export const Emblem = ({
  size,
  needle = "rest",
  tone = "brass",
}: {
  /** En pixels, ou une longueur CSS. */
  size: number | string;
  needle?: NeedleState;
  tone?: keyof typeof TONES;
}): React.ReactElement => {
  const { light, dark, ring } = TONES[tone];
  return (
    <Frame style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <path d={RAYS_LIGHT} fill={light} />
        <path d={RAYS_DARK} fill={dark} />
        <circle
          cx="32"
          cy="32"
          r="17"
          fill="none"
          stroke={ring}
          strokeWidth="2.6"
        />
      </svg>
      <Needle {...useNeedle(needle)}>
        <svg viewBox="0 0 64 64">
          <path d={NEEDLE_LIGHT} fill={light} />
          <path d={NEEDLE_DARK} fill={dark} />
        </svg>
      </Needle>
    </Frame>
  );
};

/** Le dessin simplifié, pour les petites tailles, dans la couleur du texte. */
export const SmallEmblem = ({ size }: { size: number }): React.ReactElement => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="currentColor"
    aria-hidden="true"
    style={{ display: "block", flexShrink: 0 }}
  >
    <path d={SMALL_RAYS} />
    <circle
      cx="32"
      cy="32"
      r="17.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="4.4"
    />
    <path d={SMALL_NEEDLE} transform={`rotate(${REST_ANGLE} 32 32)`} />
  </svg>
);
