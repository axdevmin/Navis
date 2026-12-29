import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";

export const getHitPointsColor = (hp: number, hpMax: number): string => {
  const ratio = hpMax > 0 ? hp / hpMax : 0;
  return ratio > 0.5
    ? ds.colors.success
    : ratio > 0.25
    ? ds.colors.warning
    : ds.colors.danger;
};

const Track = styled.span`
  display: block;
  width: 100%;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
`;

const Fill = styled.span`
  display: block;
  height: 100%;
  border-radius: 3px;
  transition: width ${ds.transitions.slow}, background ${ds.transitions.slow};
`;

export const HitPointsBar = (props: {
  hp: number;
  hpMax: number;
  height?: number;
}): React.ReactElement => (
  <Track
    role="img"
    aria-label={`${props.hp} points de vie sur ${props.hpMax}`}
    style={{ height: props.height ?? 4 }}
  >
    <Fill
      style={{
        width: `${(100 * props.hp) / Math.max(1, props.hpMax)}%`,
        background: getHitPointsColor(props.hp, props.hpMax),
      }}
    />
  </Track>
);
