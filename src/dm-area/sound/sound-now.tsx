import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { useVideoSlot } from "../../sound/local-sound";
import { useVolumeDrag } from "../../sound/volume-slider";
import { SeekBar } from "./seek-bar";
import type { useSoundChange } from "./use-sound-change";

type Music = {
  itemId: string;
  videoId: string | null;
  title: string | null;
  trackTitle: string | null;
  duration: number;
  status: string;
  progress: number;
  error: string | null;
  isPlaying: boolean;
  position: number;
};

/** La musique en cours : son titre, où elle en est, et ce qui cloche. */
export const MusicNow = (props: {
  music: Music;
  isPlaylist: boolean;
  output: string;
  change: ReturnType<typeof useSoundChange>;
}): React.ReactElement => {
  const { music, change } = props;
  const receivedAt = React.useMemo(() => Date.now(), [music]);
  return (
    <Line>
      <Text>
        <strong>{music.trackTitle ?? music.title ?? "Musique"}</strong>
        {music.status === "error" ? (
          <span role="alert">
            {music.error}
            {props.output === "dm"
              ? " En attendant, la vidéo donne le son."
              : " Rien ne s'entend."}
          </span>
        ) : music.status === "loading" && music.isPlaying ? (
          <span role="status">
            Préparation sur le serveur
            {music.progress > 0
              ? ` ${Math.round(music.progress * 100)} %`
              : "…"}
          </span>
        ) : music.trackTitle ? (
          <span>{music.title}</span>
        ) : null}
      </Text>
      {props.isPlaylist ? (
        <Skips>
          <IconButton
            type="button"
            title="Titre précédent"
            aria-label="Titre précédent"
            onClick={() => change({ skip: -1 })}
          >
            <Icon.SkipBack boxSize="16px" />
          </IconButton>
          <IconButton
            type="button"
            title="Titre suivant"
            aria-label="Titre suivant"
            onClick={() => change({ skip: 1 })}
          >
            <Icon.SkipForward boxSize="16px" />
          </IconButton>
        </Skips>
      ) : null}
      {music.duration > 0 ? (
        <SeekBar
          key={`${music.itemId} ${music.videoId}`}
          position={music.position}
          receivedAt={receivedAt}
          duration={music.duration}
          isRunning={music.isPlaying && music.status !== "loading"}
          onSeek={(seek) => change({ seek })}
        />
      ) : null}
    </Line>
  );
};

/** Quand le serveur n'a pas la piste, la vidéo donne le son : elle se pose ici. */
export const HeardVideo = () => <VideoSlot ref={useVideoSlot()} />;

type Running = {
  id: string;
  label: string;
  volume: number;
  /** À la place du volume, quand il n'y a rien à régler. */
  note?: string;
  onVolume: (volume: number) => void;
  stop: () => void;
};

/** Tout ce qu'on entend, chacun avec son volume et de quoi l'arrêter. */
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
      <label title={props.label}>
        <span>{props.label}</span>
        {props.note ? (
          <small>{props.note}</small>
        ) : (
          <input {...slider} aria-label={`Volume : ${props.label}`} />
        )}
      </label>
      <button
        type="button"
        title={`Arrêter : ${props.label}`}
        aria-label={`Arrêter : ${props.label}`}
        onClick={props.stop}
      >
        <Icon.X boxSize="14px" />
      </button>
    </li>
  );
};

/** La vidéo qui donne le son se pose ici, sans rien recouvrir. */
const VideoSlot = styled.div`
  /* YouTube demande au moins 200 px */
  flex: 0 20 320px;
  min-width: 240px;
  height: 200px;
  border-radius: ${ds.radii.md};
  background: #000;
`;

const Line = styled.div`
  display: flex;
  flex: 1;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  min-height: 36px;
`;

const Text = styled.div`
  flex: 1 1 180px;
  min-width: 0;
  margin-right: 6px;

  > * {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > strong {
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  > span {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }

  > [role="alert"] {
    color: ${ds.colors.danger};
    white-space: normal;
  }

  /* la position dans la musique prend le reste de la ligne */
  ~ div {
    flex: 2 1 200px;
  }
`;

const Skips = styled.span`
  display: flex;
  flex-shrink: 0;
`;

const IconButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
`;

const RunningSection = styled.section`
  flex: 1 1 340px;
  min-width: 0;
`;

const RunningHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-height: 32px;

  > strong {
    margin-right: auto;
    font-weight: 600;
    white-space: nowrap;
  }
`;

const RunningList = styled.ul`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 2px 16px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  label {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    align-items: center;
    gap: 8px;
    min-width: 0;
    color: ${ds.colors.accent};
  }

  label > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: ${ds.colors.textSecondary};
    font-size: 12px;
  }

  input {
    width: 100%;
    min-width: 0;
    height: 24px;
    margin: 0;
    accent-color: ${ds.colors.accent};
    cursor: pointer;
  }

  button {
    ${controlBase}
    flex-shrink: 0;
    justify-content: center;
    width: 32px;
    padding: 0;
  }
`;
