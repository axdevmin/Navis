import * as React from "react";
import { useLiveQuery } from "../hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";

import styled from "@emotion/styled/macro";
import { useToast } from "@chakra-ui/react";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import { buildTableUrl } from "../public-url";
import { dmPresence_Query } from "./__generated__/dmPresence_Query.graphql";

const PresenceQuery = graphql`
  query dmPresence_Query @live {
    users(first: 50) {
      edges {
        node {
          id
          name
          isDungeonMaster
          characterName
        }
      }
    }
    boardsCount
  }
`;

type Player = { id: string; name: string; characterName: string | null };
export type Presence = { boards: number; players: ReadonlyArray<Player> };

/** Qui est là ; `null` tant que ce n'est pas chargé. */
export const usePresence = (): Presence | null => {
  const { data } = useLiveQuery<dmPresence_Query>(PresenceQuery);
  if (!data) return null;
  return {
    boards: data.boardsCount,
    players: data.users.edges
      .map((edge) => edge.node)
      .filter((user) => !user.isDungeonMaster),
  };
};

/** Joueurs connectés, écrans qui affichent le plateau, et comment rejoindre. */
export const PresenceDetails = (props: {
  presence: Presence;
}): React.ReactElement => {
  const { boards, players } = props.presence;
  const showToast = useToast();
  const address = new URL(buildTableUrl(), window.location.href).href;

  return (
    <Container>
      {boards > 0 ? (
        <Entry>
          <Icon.Map boxSize="16px" />
          {boards > 1
            ? `${boards} écrans affichent le plateau`
            : "Un écran affiche le plateau"}
        </Entry>
      ) : null}
      {players.map((player) => (
        <Entry key={player.id}>
          <Icon.Users boxSize="16px" />
          <span>{player.name}</span>
          {player.characterName ? (
            <small>joue {player.characterName}</small>
          ) : null}
        </Entry>
      ))}
      {boards === 0 && players.length === 0 ? (
        <Entry>Aucun joueur connecté</Entry>
      ) : null}
      <Address>
        <span>
          Pour rejoindre ou afficher le plateau :<strong>{address}</strong>
        </span>
        {navigator.clipboard ? (
          <CopyButton
            type="button"
            onClick={() =>
              navigator.clipboard.writeText(address).then(() =>
                showToast({
                  title: "Adresse copiée",
                  status: "success",
                  duration: 2000,
                  position: "top",
                })
              )
            }
          >
            <Icon.Clipboard boxSize="14px" />
            Copier
          </CopyButton>
        ) : null}
      </Address>
    </Container>
  );
};

const Container = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
`;

const Entry = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textMuted};
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > small {
    flex-shrink: 0;
    max-width: 50%;
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: ${ds.colors.textSecondary};
  }
`;

const Address = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding-top: 6px;
  color: ${ds.colors.textSecondary};

  strong {
    display: block;
    color: ${ds.colors.textPrimary};
    font-weight: 500;
    word-break: break-all;
    user-select: text;
  }
`;

const CopyButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
`;
