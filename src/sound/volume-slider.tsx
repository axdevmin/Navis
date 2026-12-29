import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";

const SEND_EVERY_MS = 120;

/**
 * Pendant le geste, le curseur suit la main et non les réponses du serveur, qui
 * n'est prévenu que de temps en temps.
 */
export const useVolumeDrag = (
  volume: number,
  onVolume: (volume: number) => void
) => {
  const [dragged, setDragged] = React.useState<number | null>(null);
  const onVolumeRef = React.useRef(onVolume);
  onVolumeRef.current = onVolume;
  const timerRef = React.useRef(0);
  const pendingRef = React.useRef<number | null>(null);

  const flush = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = 0;
    if (pendingRef.current !== null) onVolumeRef.current(pendingRef.current);
    pendingRef.current = null;
  };
  const flushRef = React.useRef(flush);
  flushRef.current = flush;
  React.useEffect(() => () => flushRef.current(), []);

  // les réponses aux positions précédentes arrivent encore : le curseur ne
  // rend la main qu'à la dernière, ou au bout d'un moment
  React.useEffect(() => {
    if (dragged === null) return;
    if (Math.abs(volume - dragged) < 0.001) {
      if (pendingRef.current === null) setDragged(null);
      return;
    }
    const timer = window.setTimeout(() => setDragged(null), 2000);
    return () => window.clearTimeout(timer);
  }, [volume, dragged]);

  const value = Math.round((dragged ?? volume) * 100);
  return {
    type: "range",
    min: 0,
    max: 100,
    value,
    "aria-valuetext": `${value} %`,
    onChange: (ev: React.ChangeEvent<HTMLInputElement>) => {
      const next = Number(ev.target.value) / 100;
      setDragged(next);
      pendingRef.current = next;
      if (!timerRef.current) {
        timerRef.current = window.setTimeout(flush, SEND_EVERY_MS);
      }
    },
  };
};

/** Un volume et son bouton pour couper. Le curseur ne remonte pas le son coupé. */
export const VolumeSlider = (props: {
  label: string;
  volume: number;
  isMuted: boolean;
  /** Le curseur seul : son nom et sa valeur ne sont que lus. */
  isCompact?: boolean;
  /** Collé à l'icône : de quoi régler les autres volumes. */
  menu?: React.ReactNode;
  onVolume: (volume: number) => void;
  onMuted: (isMuted: boolean) => void;
}): React.ReactElement => {
  const slider = useVolumeDrag(props.volume, props.onVolume);
  return (
    <Container isMuted={props.isMuted} data-compact={props.isCompact}>
      <Mute
        type="button"
        data-muted={props.isMuted}
        aria-label={`${props.label} : ${
          props.isMuted ? "remettre le son" : "couper le son"
        }`}
        title={props.isMuted ? "Remettre le son" : "Couper le son"}
        onClick={() => props.onMuted(!props.isMuted)}
      >
        {props.isMuted ? (
          <Icon.VolumeOff boxSize="16px" />
        ) : (
          <Icon.Volume boxSize="16px" />
        )}
      </Mute>
      {props.menu}
      <label>
        <span>{props.label}</span>
        <input {...slider} />
        <output>{props.isMuted ? "coupé" : `${slider.value} %`}</output>
      </label>
    </Container>
  );
};

const Container = styled.div<{ isMuted: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  color: ${ds.colors.textPrimary};
  font-size: 13px;

  > label {
    display: grid;
    flex: 1;
    grid-template-columns: 108px 1fr 44px;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  &[data-compact="true"] {
    > label {
      grid-template-columns: 1fr;
    }

    span,
    output {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }

  input {
    width: 100%;
    min-width: 0;
    height: 24px;
    margin: 0;
    accent-color: ${ds.colors.accent};
    opacity: ${(p) => (p.isMuted ? 0.4 : 1)};
    cursor: pointer;
  }

  output {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
`;

const Mute = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;

  &[data-muted="true"] {
    color: ${ds.colors.danger};
  }
`;
