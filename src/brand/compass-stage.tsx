import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { CompassRose } from "./compass-rose";
import { Emblem } from "./emblem";
import { NeedleState } from "./use-needle";

/** Téléphone tenu droit : le dessin en haut, le texte dessous. */
export const UPRIGHT = "@media (max-aspect-ratio: 1/1)";
/** Téléphone couché. */
export const LOW = "@media (max-height: 500px)";

/** Les écrans qui n'ont pas de carte à montrer. */
export const Stage = styled.div`
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: ${ds.colors.bg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const EmblemSpot = styled.div`
  position: absolute;
  transform: translate(-50%, -50%);
`;

/** La rose des vents, l'emblème en son centre, posés sur un point. */
export const Rose = ({ needle }: { needle: NeedleState }) => (
  <>
    <CompassRose />
    <EmblemSpot>
      <Emblem size="33vmin" needle={needle} />
    </EmblemSpot>
  </>
);

/** La place de la rose quand un texte l'accompagne. */
export const RoseSpot = styled.div`
  position: absolute;
  top: 50%;
  left: 68%;

  ${UPRIGHT} {
    top: 25%;
    left: 50%;
  }
`;
