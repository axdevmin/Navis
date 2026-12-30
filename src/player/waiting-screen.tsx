import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { keyframes } from "@emotion/react";
import styled from "@emotion/styled/macro";
import { LOW, Rose, RoseSpot, Stage, UPRIGHT } from "../brand/compass-stage";
import { Emblem } from "../brand/emblem";
import type { NeedleState } from "../brand/use-needle";
import { Wordmark } from "../brand/wordmark";
import { Portrait } from "../combat-strip";
import { ds } from "../design-system";
import { useLiveQuery } from "../hooks/use-live-query";
import { startWithGameMaster } from "../game-master";
import { formatSessionDate, useMemories } from "./use-memories";
import type { ViewMode } from "./view-mode";
import { waitingScreen_UsersQuery } from "./__generated__/waitingScreen_UsersQuery.graphql";

const UsersQuery = graphql`
  query waitingScreen_UsersQuery @live {
    users(first: 100) {
      edges {
        node {
          id
          name
          characterName
          isDungeonMaster
        }
      }
    }
  }
`;

const appear = keyframes`
  from { opacity: 0; }
`;

const approach = keyframes`
  to { transform: scale(1.05); }
`;

const Picture = styled.img`
  position: absolute;
  top: 0;
  right: 0;
  height: 100%;
  max-width: 78%;
  object-fit: cover;
  transform-origin: 60% 40%;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 46%);
  mask-image: linear-gradient(to right, transparent, #000 46%);
  transition: opacity 2s ease-in-out;
  animation: ${appear} 2s ease-in-out, ${approach} 16s ease-in-out forwards;

  /* la suivante vient d'arriver */
  &[data-is-leaving="true"] {
    opacity: 0;
  }

  ${UPRIGHT} {
    width: 100%;
    max-width: none;
    height: 62%;
    object-position: 50% 20%;
    -webkit-mask-image: linear-gradient(to bottom, #000 50%, transparent);
    mask-image: linear-gradient(to bottom, #000 50%, transparent);
  }
`;

const Name = styled.div`
  position: absolute;
  top: clamp(24px, 7vh, 64px);
  left: clamp(24px, 5vw, 72px);

  ${UPRIGHT}, ${LOW} {
    display: none;
  }
`;

const Panel = styled.div`
  position: absolute;
  top: 0;
  bottom: 0;
  left: clamp(24px, 5vw, 72px);
  width: min(440px, 42%);
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: clamp(16px, 3.6vh, 32px);

  ${UPRIGHT} {
    /* au-dessus de la barre du joueur */
    bottom: 170px;
    left: 24px;
    right: 24px;
    width: auto;
    justify-content: flex-end;
    gap: 24px;
  }
`;

const Headline = styled.div`
  display: flex;
  flex-direction: column;
  gap: clamp(14px, 3.6vh, 32px);

  h1 {
    margin: 0;
    font-size: clamp(26px, 3.2vw, 46px);
    font-weight: 650;
    line-height: 1.12;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }

  ${UPRIGHT} {
    flex-direction: row;
    align-items: center;
    gap: 16px;
  }
`;

const Caption = styled.div`
  font-size: 16px;
  color: ${ds.colors.textSecondary};

  strong {
    display: block;
    margin-top: 6px;
    font-size: clamp(17px, 1.7vw, 24px);
    font-weight: 600;
    line-height: 1.3;
    color: ${ds.colors.textPrimary};
    text-wrap: balance;
  }

  > div {
    animation: ${appear} 1.2s ease-out;
  }

  &[data-place="bottom"] {
    position: absolute;
    left: 0;
    right: 0;
    bottom: clamp(24px, 7vh, 64px);
  }
`;

const Players = styled.div`
  font-size: 15px;
  color: ${ds.colors.textSecondary};

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 18px;
    margin: 14px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 84px;
    font-size: 13px;
    color: ${ds.colors.textPrimary};
  }

  li > span:last-of-type {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  ${LOW} {
    display: none;
  }
`;

/** Qui est déjà là : on patiente mieux ensemble. */
const PlayersAtTheTable = (): React.ReactElement | null => {
  const { data } = useLiveQuery<waitingScreen_UsersQuery>(UsersQuery);
  const players =
    data?.users.edges
      .map(({ node }) => node)
      .filter((user) => !user.isDungeonMaster)
      .map(({ id, name, characterName }) => ({
        id,
        name: characterName ?? name,
      })) ?? [];
  if (players.length === 0) return null;
  return (
    <Players>
      Déjà à la table
      <ul>
        {players.map(({ id, name }) => (
          <li key={id}>
            <Portrait
              color={ds.colors.surfaceActive}
              diameter={48}
              style={{ color: ds.colors.textPrimary }}
              aria-hidden="true"
            >
              {name.charAt(0).toUpperCase()}
            </Portrait>
            <span>{name}</span>
          </li>
        ))}
      </ul>
    </Players>
  );
};

const RingText = styled.svg`
  position: absolute;
  top: 50%;
  left: 50%;
  width: 100vmin;
  height: 100vmin;
  transform: translate(-50%, -50%);
  fill: ${ds.colors.textPrimary};
  font-size: 25px;
  font-weight: 600;
  letter-spacing: 0.4px;
`;

const CenterSpot = styled.div`
  position: absolute;
  top: 50%;
  left: 50%;
`;

const RING = 232;
const RING_PATH = `M${-RING} 0A${RING} ${RING} 0 0 0 ${RING} 0A${RING} ${RING} 0 0 0 ${-RING} 0A${RING} ${RING} 0 0 0 ${RING} 0`;

/** Projeté sur la table : le message se lit des quatre côtés. */
const RoundTable = (props: { message: string; needle: NeedleState }) => (
  <>
    <CenterSpot>
      <Rose needle={props.needle} />
    </CenterSpot>
    <RingText viewBox="-450 -450 900 900" role="img" aria-label={props.message}>
      <defs>
        <path id="waiting-ring" d={RING_PATH} />
      </defs>
      {[1, 2, 3, 4].map((side) => (
        <text key={side} textAnchor="middle">
          <textPath
            href="#waiting-ring"
            startOffset={(Math.PI / 2) * RING * side}
          >
            {props.message}
          </textPath>
        </text>
      ))}
    </RingText>
  </>
);

/** Au-delà, les quatre messages de l'anneau se toucheraient. */
const MAX_RING_LENGTH = 26;

const getPreparingMessage = (isOnRing: boolean) => {
  const message = `${startWithGameMaster({
    withRole: false,
  })} prépare la carte`;
  return isOnRing && message.length > MAX_RING_LENGTH
    ? "Le MJ prépare la carte"
    : message;
};

/** Aucune carte n'est diffusée : on revoit des scènes déjà jouées. */
export const WaitingScreen = (props: {
  mode: ViewMode;
  fetch: typeof window.fetch;
  /** Le MJ vient de lancer une carte, elle se charge. */
  isArriving: boolean;
}): React.ReactElement => {
  const scenes = useMemories(props.fetch);
  const scene = scenes.length > 0 ? scenes[scenes.length - 1] : null;
  const message = props.isArriving
    ? "La carte arrive"
    : getPreparingMessage(props.mode === "board" && !scene);
  const needle = props.isArriving ? "north" : "drift";

  if (props.mode === "board" && !scene) {
    return (
      <Stage>
        <RoundTable message={message} needle={needle} />
      </Stage>
    );
  }

  const caption = scene ? (
    <Caption data-place={props.mode === "board" ? "bottom" : undefined}>
      <div key={scene.key}>
        Séance du {formatSessionDate(scene.date)}
        <strong>{scene.title}</strong>
      </div>
    </Caption>
  ) : null;

  return (
    <Stage>
      {scene ? (
        scenes.map(({ key, src }) => (
          <Picture
            key={key}
            src={src}
            alt=""
            data-is-leaving={key !== scene.key}
          />
        ))
      ) : (
        <RoseSpot>
          <Rose needle={needle} />
        </RoseSpot>
      )}
      <Name>
        <Wordmark height={34} />
      </Name>
      <Panel>
        <Headline>
          {scene ? (
            <Emblem size="clamp(64px, 12vmin, 112px)" needle={needle} />
          ) : null}
          <h1 role="status">{message}</h1>
        </Headline>
        {caption}
        {props.mode === "player" ? <PlayersAtTheTable /> : null}
      </Panel>
    </Stage>
  );
};
