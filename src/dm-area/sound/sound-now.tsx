import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Range } from "../../range";
import { localSound, videoError } from "../../sound/local-sound";
import { useVolumeDrag } from "../../sound/volume-slider";
import { SeekBar } from "./seek-bar";
import type { useSoundChange } from "./use-sound-change";

type Music = {
  duration: number;
  status: string;
  progress: number;
  isPlaying: boolean;
  position: number;
};

/** Ce qui empêche d'entendre la musique là où on l'attend ; null : rien. */
export const useMusicProblem = (
  music: Music | null,
  output: string
): { label: string; text: string; isError: boolean } | null => {
  const refusal = videoError.use();
  const { deviceId } = localSound.use();
  const hasChosenDevice = output === "dm" && deviceId !== "";
  if (music?.status === "error" && refusal) {
    return {
      label: "indisponible",
      text: `${refusal} Importez plutôt son fichier audio.`,
      isError: true,
    };
  }
  if (music?.status === "error" && hasChosenDevice) {
    return {
      label: "autre sortie",
      text: "YouTube joue sur la sortie habituelle de ce PC, pas sur celle que vous avez choisie. Pour l'y entendre, importez son fichier audio.",
      isError: false,
    };
  }
  if (music?.status === "loading" && music.isPlaying && hasChosenDevice) {
    const progress =
      music.progress > 0 ? ` ${Math.round(music.progress * 100)} %` : "…";
    return {
      label: `préparation${progress}`,
      text: `Préparation sur le serveur${progress}`,
      isError: false,
    };
  }
  return null;
};

/** Où en est la musique, et de quoi s'y déplacer. */
export const MusicTimeline = (props: {
  music: Music;
  change: ReturnType<typeof useSoundChange>;
}): React.ReactElement | null => {
  const { music, change } = props;
  const receivedAt = React.useMemo(() => Date.now(), [music]);
  return music.duration > 0 ? (
    <SeekBar
      position={music.position}
      receivedAt={receivedAt}
      duration={music.duration}
      isRunning={music.isPlaying}
      onSeek={(seek) => change({ seek })}
    />
  ) : null;
};

type Running = {
  id: string;
  label: string;
  volume: number;
  /** À la place du volume, quand il n'y a rien à régler. */
  note?: string;
  onVolume: (volume: number) => void;
  stop: () => void;
};

/**
 * Tout ce qu'on entend, chacun avec son volume et de quoi l'arrêter. À côté
 * des sons et non au-dessus : en lancer un ne déplace pas les autres.
 */
export const RunningSounds = (props: {
  running: ReadonlyArray<Running>;
  children: React.ReactNode;
}): React.ReactElement | null =>
  props.running.length === 0 ? null : (
    <RunningSection aria-label="Ce qui joue">
      <RunningHead>{props.children}</RunningHead>
      <RunningList>
        {props.running.map((sound) => (
          <RunningRow key={sound.id} {...sound} />
        ))}
      </RunningList>
    </RunningSection>
  );

const RunningRow = (props: Running) => {
  const slider = useVolumeDrag(props.volume, props.onVolume);
  return (
    <li>
      <span title={props.label}>{props.label}</span>
      {props.note ? null : <output aria-hidden>{slider.value} %</output>}
      <button
        type="button"
        title={`Arrêter : ${props.label}`}
        aria-label={`Arrêter : ${props.label}`}
        onClick={props.stop}
      >
        <Icon.X boxSize="14px" />
      </button>
      {props.note ? (
        <small>{props.note}</small>
      ) : (
        <Range {...slider} aria-label={`Volume : ${props.label}`} />
      )}
    </li>
  );
};

const RunningSection = styled.section`
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 10px;
  width: 264px;
  min-height: 0;
  padding: 14px;
  border-left: 1px solid ${ds.colors.border};
  overflow-y: auto;

  [data-is-stacked="true"] & {
    width: auto;
    max-height: 40%;
    border-top: 1px solid ${ds.colors.border};
    border-left: 0;
  }
`;

const RunningHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  /* le texte des boutons s'aligne sur celui de la colonne */
  margin: 0 -8px;

  > strong {
    flex: 1;
    padding-left: 8px;
    font-weight: 600;
  }
`;

const RunningList = styled.ul`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px 16px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 28px;
    align-items: center;
    column-gap: 6px;
    min-width: 0;
  }

  > li > span {
    overflow: hidden;
    color: ${ds.colors.textPrimary};
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  output,
  small {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  small,
  input {
    grid-column: 1 / -1;
    min-width: 0;
    margin: 0;
  }

  button {
    ${controlBase}
    grid-column: 3;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
  }
`;
