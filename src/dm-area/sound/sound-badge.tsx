import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { describeNowPlaying, useNowPlaying } from "../../sound/now-playing";
import { useSoundChange } from "./use-sound-change";

const PLACES: Record<string, string> = {
  dm: "chez vous",
  board: "au plateau",
  players: "chez les joueurs",
};

/** Dans la barre du haut : ce qui joue, même panneau Son fermé. */
export const SoundBadge = (props: {
  onOpen: () => void;
}): React.ReactElement | null => {
  const playing = useNowPlaying("dm");
  const change = useSoundChange();
  if (!playing) return null;
  const { music } = playing;
  const text = describeNowPlaying(playing);
  const place = PLACES[playing.output];
  return (
    <Container>
      {music ? (
        <Toggle
          type="button"
          title={music.isPlaying ? "Pause" : "Reprendre"}
          aria-label={
            music.isPlaying ? "Mettre la musique en pause" : "Reprendre"
          }
          onClick={() => change({ isPlaying: !music.isPlaying })}
        >
          {music.isPlaying ? (
            <Icon.Pause boxSize="14px" />
          ) : (
            <Icon.Play boxSize="14px" />
          )}
        </Toggle>
      ) : null}
      <Open
        type="button"
        title={`${text} (${place})`}
        aria-label={`Ouvrir le son. En cours ${place} : ${text}`}
        onClick={props.onOpen}
      >
        {music ? null : <Icon.Music boxSize="14px" />}
        <span>{text}</span>
        <small>{music?.isLoading ? "préparation…" : place}</small>
      </Open>
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
  margin-left: 4px;

  @media (max-width: 1000px) {
    display: none;
  }
`;

const Toggle = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
  color: ${ds.colors.accent};
`;

const Open = styled.button`
  ${controlBase}
  min-width: 0;
  padding: 0 8px;

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.accent};
  }

  > span {
    min-width: 40px;
    max-width: 260px;
    overflow: hidden;
    color: ${ds.colors.textPrimary};
    text-overflow: ellipsis;
  }

  > small {
    flex-shrink: 0;
    font-size: 12px;
  }
`;
