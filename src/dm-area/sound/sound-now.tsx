import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { useVideoSlot } from "../../sound/local-sound";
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

/** Les ambiances en cours ; un clic arrête celle qu'on ne veut plus. */
export const RunningAmbiences = (props: {
  running: ReadonlyArray<{ id: string; label: string; stop: () => void }>;
}): React.ReactElement | null =>
  props.running.length === 0 ? null : (
    <Running aria-label="Ambiances en cours">
      {props.running.map(({ id, label, stop }) => (
        <li key={id}>
          <button
            type="button"
            title={`Arrêter : ${label}`}
            aria-label={`Arrêter : ${label}`}
            onClick={stop}
          >
            {label}
            <Icon.X boxSize="12px" />
          </button>
        </li>
      ))}
    </Running>
  );

/** La vidéo qui donne le son se pose ici, sans rien recouvrir. */
const VideoSlot = styled.div`
  flex-shrink: 0;
  width: 320px;
  max-width: 100%;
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

const Running = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  button {
    ${controlBase}
    gap: 5px;
    height: 28px;
    padding: 0 8px;
    background: ${ds.colors.accentMuted};
    color: ${ds.colors.accent};
    font-size: 12px;
  }
`;
