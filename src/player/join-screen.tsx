import * as React from "react";
import { useLiveQuery } from "../hooks/use-live-query";
import graphql from "babel-plugin-relay/macro";

import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import * as Button from "../button";
import * as Icon from "../feather-icons";
import * as userSession from "../chat/user-session";
import { Portrait } from "../combat-strip";
import { Brand, Title, WelcomeBackground } from "./welcome-screen";
import { isSameCharacter } from "./character";
import { joinScreen_Query } from "./__generated__/joinScreen_Query.graphql";

const JoinScreenQuery = graphql`
  query joinScreen_Query @live {
    activeMap {
      id
      tokens {
        id
        label
        color
        tokenType
        imageUrl
        tokenImage {
          id
          url
        }
      }
    }
    users(first: 100) {
      edges {
        node {
          id
          name
          characterName
        }
      }
    }
  }
`;

const Label = styled.label`
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
  color: ${ds.colors.textSecondary};
`;

const NameInput = styled.input`
  width: 100%;
  height: 46px;
  margin-bottom: 24px;
  padding: 0 14px;
  border-radius: ${ds.radii.md};
  border: 1px solid ${ds.colors.borderStrong};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  /* 16 px : en dessous, iOS agrandit la page à la saisie */
  font-size: 16px;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:focus {
    outline: none;
    border-color: ${ds.colors.accent};
  }
`;

const Characters = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
  margin-bottom: 24px;
`;

const Character = styled.button<{ isSelected: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: ${ds.radii.lg};
  border: 1px solid
    ${(p) => (p.isSelected ? ds.colors.accent : ds.colors.borderStrong)};
  background: ${(p) =>
    p.isSelected ? ds.colors.surfaceActive : ds.colors.glass};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;

  small {
    display: block;
    margin-top: 2px;
    font-size: 13px;
    font-weight: 400;
    color: ${ds.colors.textSecondary};
  }

  > svg {
    margin-left: auto;
    color: ${ds.colors.accent};
  }
`;

const Empty = styled.p`
  margin: 0 0 24px;
  font-size: 14px;
  line-height: 1.5;
  color: ${ds.colors.textSecondary};
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

export type JoinAnswer = { name: string; characterName: string | null };

/** Choix du prénom et du personnage, avant d'entrer ou pour en changer. */
export const JoinScreen = (props: {
  onJoin: (answer: JoinAnswer) => void;
  onCancel: () => void;
  cancelLabel: string;
  submitLabel: string;
}): React.ReactElement => {
  const { data } = useLiveQuery<joinScreen_Query>(JoinScreenQuery);
  const [saved] = React.useState(userSession.getUser);
  // les noms tirés au sort (« SlimDragon42 ») ne sont pas à garder
  const [name, setName] = React.useState(
    saved && !/^[A-Z][a-z]+[A-Z][a-z]+\d{1,3}$/.test(saved.name)
      ? saved.name
      : ""
  );
  const [character, setCharacter] = React.useState<string | null>(
    saved?.characterName ?? null
  );

  const characters: Array<{
    name: string;
    color: string;
    imageUrl: string | null;
  }> = [];
  for (const token of data?.activeMap?.tokens ?? []) {
    if (
      token.tokenType === "character" &&
      token.label.trim() !== "" &&
      !characters.some((other) => isSameCharacter(other.name, token.label))
    ) {
      characters.push({
        name: token.label.trim(),
        color: token.color,
        imageUrl: token.tokenImage?.url ?? token.imageUrl ?? null,
      });
    }
  }

  return (
    <WelcomeBackground>
      <Brand>Navis</Brand>
      <Title>Qui joues-tu ce soir ?</Title>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (name.trim() === "") return;
          props.onJoin({
            name: name.trim(),
            // un personnage absent de cette carte peut revenir sur la suivante
            characterName: character,
          });
        }}
      >
        <Label htmlFor="join-name">Ton prénom</Label>
        <NameInput
          id="join-name"
          value={name}
          onChange={(ev) => setName(ev.target.value)}
          maxLength={40}
          autoComplete="given-name"
          autoFocus={name === ""}
        />
        <Label as="div" id="join-characters">
          Ton personnage
        </Label>
        {characters.length === 0 ? (
          <Empty>
            {data
              ? "Aucun personnage sur la carte pour l'instant. Tu pourras choisir le tien plus tard."
              : "Chargement…"}
          </Empty>
        ) : (
          <Characters role="group" aria-labelledby="join-characters">
            {characters.map((other) => {
              const isSelected = isSameCharacter(other.name, character);
              const takenBy = data?.users.edges.find(
                ({ node }) =>
                  node.id !== saved?.id &&
                  isSameCharacter(node.characterName, other.name)
              )?.node.name;
              return (
                <Character
                  key={other.name}
                  type="button"
                  isSelected={isSelected}
                  aria-pressed={isSelected}
                  onClick={() => setCharacter(isSelected ? null : other.name)}
                >
                  <Portrait color={other.color} diameter={42}>
                    {other.imageUrl ? (
                      <img src={other.imageUrl} alt="" />
                    ) : (
                      other.name.charAt(0).toUpperCase()
                    )}
                  </Portrait>
                  <span>
                    {other.name}
                    <small>{takenBy ? `Joué par ${takenBy}` : "Libre"}</small>
                  </span>
                  {isSelected ? <Icon.Check boxSize="18px" /> : null}
                </Character>
              );
            })}
          </Characters>
        )}
        <Actions>
          <Button.Primary big type="submit" disabled={name.trim() === ""}>
            {character !== null || characters.length === 0
              ? props.submitLabel
              : `${props.submitLabel} sans personnage`}
          </Button.Primary>
          <Button.Secondary big type="button" onClick={props.onCancel}>
            {props.cancelLabel}
          </Button.Secondary>
        </Actions>
      </form>
    </WelcomeBackground>
  );
};
