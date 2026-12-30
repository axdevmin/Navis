import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { Range } from "../../range";
import { formatDuration } from "./format-duration";

/** Où en est la musique ; on la déplace en lâchant le curseur. */
export const SeekBar = (props: {
  /** Secondes jouées à `receivedAt`. */
  position: number;
  receivedAt: number;
  duration: number;
  isRunning: boolean;
  onSeek: (seconds: number) => void;
}): React.ReactElement => {
  const { position, receivedAt, duration, isRunning } = props;
  const [now, setNow] = React.useState(Date.now);
  const [dragged, setDragged] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    // la nouvelle position est arrivée : le curseur rend la main
    setDragged(null);
    if (!isRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [isRunning, receivedAt]);

  const elapsed =
    position + (isRunning ? Math.max(0, now - receivedAt) / 1000 : 0);
  // seule, une musique tourne en boucle
  const value = dragged ?? elapsed % duration;
  const commit = () => {
    if (dragged !== null) props.onSeek(dragged);
  };
  return (
    <Container>
      <span>{formatDuration(value)}</span>
      <Range
        aria-label="Position dans la musique"
        aria-valuetext={`${formatDuration(value)} sur ${formatDuration(
          duration
        )}`}
        min={0}
        max={Math.floor(duration)}
        value={Math.floor(value)}
        onChange={(ev) => setDragged(Number(ev.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span>{formatDuration(duration)}</span>
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  /* le titre, à côté, peut se couper ; le curseur doit rester maniable */
  flex: 1 0 140px;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 420px;
  padding: 0 6px;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  font-variant-numeric: tabular-nums;

  > input {
    flex: 1;
    min-width: 0;
    height: 20px;
    margin: 0;
    cursor: pointer;
  }
`;
