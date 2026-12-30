import * as React from "react";
import { keyframes } from "@emotion/react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { LOW, Rose, RoseSpot, Stage, UPRIGHT } from "./compass-stage";
import { Emblem } from "./emblem";
import { NeedleState } from "./use-needle";
import { VersionTag } from "./version-tag";
import { Wordmark } from "./wordmark";

/** La boussole quitte le centre, où tournait le chargement. */
const makeRoom = keyframes`
  from { transform: translate(-18vw, -4vh); }
`;

const MovingRoseSpot = styled(RoseSpot)`
  animation: ${makeRoom} 0.9s cubic-bezier(0.16, 1, 0.3, 1);

  ${UPRIGHT} {
    animation: none;
  }

  /* un long formulaire a besoin de toute la hauteur du téléphone */
  &[data-is-wide-only="true"] {
    ${UPRIGHT} {
      display: none;
    }
  }
`;

const Panel = styled.div`
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  box-sizing: border-box;
  width: min(600px, 50%);
  display: flex;
  flex-direction: column;
  padding: clamp(24px, 7vh, 64px) clamp(24px, 5vw, 72px);
  overflow-y: auto;

  ${UPRIGHT} {
    width: 100%;
    padding: 24px;
  }
`;

const Name = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  > span {
    display: none;
  }

  ${UPRIGHT} {
    > span {
      display: block;
    }

    /* l'emblème est déjà là, en grand */
    &[data-is-beside-rose="true"] {
      display: none;
    }
  }
`;

const Body = styled.div`
  margin: auto 0;
  padding: 32px 0;

  ${LOW} {
    padding: 14px 0 0;
  }

  &[data-is-under-rose="true"] {
    ${UPRIGHT} {
      /* sous l'anneau de la rose */
      margin: calc(25vh + 50vmin - 24px) 0 0;
      padding: 0;
    }
  }

  h1 {
    margin: 0 0 clamp(16px, 3.6vh, 32px);
    font-size: clamp(26px, 3.2vw, 46px);
    font-weight: 650;
    line-height: 1.12;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
`;

/** Ce qu'on demande avant d'entrer, à côté de la boussole. */
export const CompassGate: React.FC<{
  title: string;
  needle: NeedleState;
  /** Sur un téléphone, laisse toute la place au formulaire. */
  isLong?: boolean;
  /** Le centre de la boussole, pour y viser quelque chose. */
  centerRef?: React.Ref<HTMLDivElement>;
}> = ({ title, needle, isLong = false, centerRef, children }) => (
  <Stage>
    <MovingRoseSpot ref={centerRef} data-is-wide-only={isLong}>
      <Rose needle={needle} />
    </MovingRoseSpot>
    <Panel>
      <Name data-is-beside-rose={!isLong}>
        <Emblem size={44} />
        <Wordmark height={34} />
        <VersionTag />
      </Name>
      <Body data-is-under-rose={!isLong}>
        <h1>{title}</h1>
        {children}
      </Body>
    </Panel>
  </Stage>
);

export const FieldLabel = styled.label`
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: ${ds.colors.textSecondary};
`;

export const TextField = styled.input`
  box-sizing: border-box;
  width: 100%;
  height: 46px;
  margin: 0;
  padding: 0 14px;
  border-radius: ${ds.radii.md};
  border: 1px solid ${ds.colors.borderStrong};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  /* 16 px : en dessous, iOS agrandit la page à la saisie */
  font-size: 16px;
  caret-color: ${ds.colors.accent};

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:focus {
    outline: none;
    border-color: ${ds.colors.accent};
  }

  &[aria-invalid="true"] {
    border-color: ${ds.colors.danger};
  }
`;

export const Footnote = styled.p`
  margin: 24px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: ${ds.colors.textSecondary};

  a {
    color: ${ds.colors.textPrimary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  a:hover {
    color: ${ds.colors.accent};
  }
`;
