import * as React from "react";
import { keyframes } from "@emotion/react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";

/** Une unité vaut un neuf-centième du plus petit côté de l'écran. */
const RADIUS = 404;
const REACH = 900;

const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const at = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(angle)).toFixed(1)} ${(
    -radius * Math.cos(angle)
  ).toFixed(1)}`;
};

/** Les lignes de vent d'un portulan : seize points, tous reliés entre eux. */
const WINDS = range(16)
  .flatMap((i) =>
    range(16)
      // les diamètres traverseraient l'emblème
      .filter((j) => j > i && j - i !== 8)
      .map((j) => `M${at(RADIUS, i * 22.5)}L${at(RADIUS, j * 22.5)}`)
  )
  .join("");
const rays = (offset: number) =>
  range(16)
    .map((i) => i * 22.5 + offset)
    .map((angle) => `M${at(RADIUS, angle)}L${at(REACH, angle)}`)
    .join("");

const turn = keyframes`
  to { transform: rotate(360deg); }
`;

const Place = styled.div`
  position: absolute;
  width: ${(REACH * 2) / 9}vmin;
  height: ${(REACH * 2) / 9}vmin;
  /* centré sur le point où on le pose */
  margin: -${REACH / 9}vmin;

  svg {
    display: block;
    width: 100%;
    height: 100%;
    will-change: transform;
    animation: ${turn} 420s linear infinite;
  }
`;

/** Fond d'attente quand il n'y a pas d'illustration à montrer. */
export const CompassRose = (): React.ReactElement => (
  <Place aria-hidden="true">
    <svg
      viewBox={`${-REACH} ${-REACH} ${REACH * 2} ${REACH * 2}`}
      fill="none"
      stroke={ds.colors.accent}
    >
      <defs>
        <radialGradient
          id="compass-rose-fade"
          gradientUnits="userSpaceOnUse"
          cx="0"
          cy="0"
          r={REACH}
        >
          <stop offset="0.28" stopColor="#000" />
          <stop offset="0.35" stopColor="#fff" />
          <stop offset="0.5" stopColor="#fff" />
          <stop offset="1" stopColor="#333" />
        </radialGradient>
        <mask
          id="compass-rose-mask"
          maskUnits="userSpaceOnUse"
          x={-REACH}
          y={-REACH}
          width={REACH * 2}
          height={REACH * 2}
        >
          <circle r={REACH} fill="url(#compass-rose-fade)" stroke="none" />
        </mask>
      </defs>
      <g mask="url(#compass-rose-mask)">
        <path d={WINDS} strokeOpacity="0.2" />
        <path d={rays(0)} strokeOpacity="0.3" />
        <path d={rays(11.25)} strokeOpacity="0.12" />
        <circle r={RADIUS} strokeWidth="1.4" strokeOpacity="0.5" />
        <circle r={RADIUS + 6} strokeOpacity="0.5" />
        <circle
          r={RADIUS + 11}
          strokeWidth="5"
          strokeOpacity="0.55"
          strokeDasharray={(2 * Math.PI * (RADIUS + 11)) / 128}
        />
        <circle r={RADIUS + 16} strokeOpacity="0.5" />
        {range(16).map((i) => {
          const [x, y] = at(RADIUS, i * 22.5).split(" ");
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i % 4 === 0 ? 4 : 2.6}
              fill={ds.colors.accent}
              stroke="none"
            />
          );
        })}
      </g>
    </svg>
  </Place>
);
