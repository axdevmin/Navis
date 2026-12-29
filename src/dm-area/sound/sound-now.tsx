import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Range } from "../../range";
import { useVideoSlot, videoDuration } from "../../sound/local-sound";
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
  // refusé par YouTube, le serveur ignore la durée ; la vidéo, elle, la connaît
  const seen = videoDuration.use();
  const duration =
    music.duration || (seen?.videoId === music.videoId ? seen!.seconds : 0);
  return (
    <Line>
      <Text>
        <strong>{music.trackTitle ?? music.title ?? "Musique"}</strong>
        {music.status === "error" && props.output === "dm" ? (
          // on l'entend : rien d'alarmant, mais le plateau, lui, ne l'aurait pas
          <Note role="status" title={music.error ?? undefined}>
            Lue par la vidéo, sur ce PC seulement. Pour l'entendre au plateau,
            importez son fichier audio.
          </Note>
        ) : music.status === "error" ? (
          <span role="alert">
            {music.error} En attendant, seul ce PC peut la jouer.{" "}
            <InlineButton
              type="button"
              onClick={() => change({ output: "dm" })}
            >
              Passer le son sur ce PC
            </InlineButton>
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
      {duration > 0 ? (
        <SeekBar
          key={`${music.itemId} ${music.videoId}`}
          position={music.position}
          receivedAt={receivedAt}
          duration={duration}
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

/**
 * Tout ce qu'on entend, chacun avec son volume et de quoi l'arrêter. À côté
 * des sons et non au-dessus : en lancer un ne déplace pas les autres.
 */
export const RunningSounds = (props: {
  running: ReadonlyArray<Running>;
  /** Quand c'est elle qui donne le son. */
  video: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement | null =>
  props.running.length === 0 ? null : (
    <RunningSection aria-label="Ce qui joue">
      <RunningHead>{props.children}</RunningHead>
      {props.video}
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

/** La vidéo qui donne le son se pose ici, sans rien recouvrir. */
const VideoSlot = styled.div`
  flex-shrink: 0;
  /* YouTube demande au moins 200 px de côté */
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

const Note = styled.span`
  && {
    white-space: normal;
  }
`;

const InlineButton = styled.button`
  padding: 0;
  border: 0;
  background: none;
  color: ${ds.colors.accent};
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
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
