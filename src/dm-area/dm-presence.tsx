import * as React from "react";
import { useLiveQuery } from "../hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";

import styled from "@emotion/styled/macro";
import { useToast } from "@chakra-ui/react";
import { ds } from "../design-system";
import { controlBase, floatingSurface } from "../ui";
import * as Icon from "../feather-icons";
import { buildUrl } from "../public-url";
import { useOnClickOutside } from "../hooks/use-on-click-outside";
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

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

/** Qui est là : joueurs connectés et écrans qui affichent le plateau. */
export const DmPresence = (): React.ReactElement | null => {
  const { data } = useLiveQuery<dmPresence_Query>(PresenceQuery);
  const [isOpen, setIsOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, () => setIsOpen(false));
  const showToast = useToast();

  if (!data) return null;
  const players = data.users.edges
    .map((edge) => edge.node)
    .filter((user) => !user.isDungeonMaster);
  const boards = data.boardsCount;
  const summary = [
    boards > 0 ? (boards > 1 ? `${boards} plateaux` : "Plateau") : null,
    players.length > 0 ? plural(players.length, "joueur") : null,
  ].filter(Boolean);
  const address = new URL(buildUrl("/"), window.location.href).href;

  return (
    <Container ref={ref}>
      <Trigger
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      >
        <Dot isOn={summary.length > 0} />
        <span>{summary.join(" et ") || "Aucun joueur connecté"}</span>
      </Trigger>
      {isOpen ? (
        <Popup>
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
              {player.name}
              {player.characterName ? (
                <small>joue {player.characterName}</small>
              ) : null}
            </Entry>
          ))}
          <Address>
            Pour rejoindre ou afficher le plateau :<strong>{address}</strong>
            {navigator.clipboard ? (
              <CopyButton
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(address).then(() => {
                    setIsOpen(false);
                    showToast({
                      title: "Adresse copiée",
                      status: "success",
                      duration: 2000,
                      position: "top",
                    });
                  })
                }
              >
                <Icon.Clipboard boxSize="14px" />
                Copier l'adresse
              </CopyButton>
            ) : null}
          </Address>
        </Popup>
      ) : null}
    </Container>
  );
};

const Container = styled.div`
  position: relative;
`;

const Trigger = styled.button`
  ${controlBase}

  @media (max-width: 960px) {
    > span:last-of-type {
      display: none;
    }
  }
`;

const Dot = styled.span<{ isOn: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => (p.isOn ? ds.colors.success : ds.colors.textMuted)};
`;

const Popup = styled.div`
  ${floatingSurface}
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 100;
  width: 280px;
  padding: 8px;
  font-size: 13px;
`;

const Entry = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding: 0 8px;

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textMuted};
  }

  > small {
    margin-left: auto;
    font-size: 12px;
    color: ${ds.colors.textSecondary};
  }
`;

const Address = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 8px;
  color: ${ds.colors.textSecondary};

  > strong {
    color: ${ds.colors.textPrimary};
    font-weight: 500;
    word-break: break-all;
    user-select: text;
  }
`;

const CopyButton = styled.button`
  ${controlBase}
  margin-top: 6px;
  background: ${ds.colors.hover};
`;
