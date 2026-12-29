import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { localSound } from "./local-sound";
import { describeNowPlaying, useNowPlaying } from "./now-playing";
import type { SoundScreen } from "./sound-output";

/** Ce que cet écran fait entendre : une ligne, ou rien. */
export const HeardLine = (props: {
  screen: SoundScreen;
}): React.ReactElement | null => {
  const playing = useNowPlaying(props.screen);
  const { isMuted } = localSound.use();
  // une musique en pause ne s'entend pas
  const heard =
    playing && playing.music && !playing.music.isPlaying
      ? { ...playing, music: null }
      : playing;
  const text = heard ? describeNowPlaying(heard) : "";
  if (text === "") return null;
  return (
    <Line title={text}>
      {isMuted ? (
        <Icon.VolumeOff boxSize="14px" />
      ) : (
        <Icon.Music boxSize="14px" />
      )}
      <span>{isMuted ? `Son coupé · ${text}` : text}</span>
    </Line>
  );
};

const Line = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.accent};
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;
