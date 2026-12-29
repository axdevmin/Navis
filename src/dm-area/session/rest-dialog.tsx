import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation, useQuery } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import * as Button from "../../button";
import { Modal, ModalDialogSize } from "../../modal";
import { useErrorToast } from "../../hooks/use-error-toast";
import {
  restDialog_HeroesQuery,
  restDialog_HeroesQueryResponse,
} from "./__generated__/restDialog_HeroesQuery.graphql";
import { restDialog_RestMutation } from "./__generated__/restDialog_RestMutation.graphql";

const HeroesQuery = graphql`
  query restDialog_HeroesQuery($mapId: ID!) {
    map(id: $mapId) {
      id
      title
      tokens {
        id
        label
        tokenType
        hp
        hpMax
        conditions
        isAlive
      }
      combat {
        participants {
          id
          name
          faction
          tokenId
          hp
          hpMax
          conditions
          isDown
        }
      }
    }
  }
`;

const RestMutation = graphql`
  mutation restDialog_RestMutation($input: HeroesRestInput!) {
    heroesRest(input: $input) {
      updatedMap {
        id
      }
    }
  }
`;

type HeroesMap = NonNullable<restDialog_HeroesQueryResponse["map"]>;

const getHeroes = (map: HeroesMap) => {
  const { participants } = map.combat;
  return [
    ...map.tokens
      .filter((token) => {
        // en combat, c'est le camp qui dit s'il est un héros
        const participant = participants.find(
          (participant) => participant.tokenId === token.id
        );
        return participant
          ? participant.faction === "hero"
          : token.tokenType === "character";
      })
      .map((token) => ({ ...token, name: token.label })),
    ...participants
      .filter((other) => other.tokenId === null && other.faction === "hero")
      .map((other) => ({ ...other, isAlive: !other.isDown })),
  ].filter((hero) => hero.name.trim() !== "");
};

const needsRest = (hero: ReturnType<typeof getHeroes>[number]) =>
  hero.hp !== hero.hpMax || hero.conditions.length > 0 || !hero.isAlive;

/** Repos du groupe : dit qui récupère quoi avant de le faire. */
export const RestDialog = (props: {
  mapId: string;
  close: () => void;
}): React.ReactElement | null => {
  const { data } = useQuery<restDialog_HeroesQuery>(
    HeroesQuery,
    { mapId: props.mapId },
    { fetchPolicy: "network-only" }
  );
  const [rest] = useMutation<restDialog_RestMutation>(RestMutation);
  const showError = useErrorToast();
  const map = data?.map;
  if (!map) return null;
  const heroes = getHeroes(map);
  const tired = heroes.filter(needsRest);

  return (
    <Modal onClickOutside={props.close} onPressEscape={props.close}>
      <Modal.Dialog
        size={ModalDialogSize.SMALL}
        onSubmit={(ev) => {
          ev.preventDefault();
          props.close();
          rest({ variables: { input: { mapId: props.mapId } } }).catch(
            showError("Le repos n'a pas été enregistré.")
          );
        }}
      >
        <Modal.Header>
          <Modal.Heading3>Repos du groupe</Modal.Heading3>
        </Modal.Header>
        <Modal.Body>
          {heroes.length === 0 ? (
            <p>
              Aucun héros sur « {map.title} ». Ouvrez la carte où ils se
              trouvent.
            </p>
          ) : tired.length === 0 ? (
            <p>Tout le monde est déjà en pleine forme.</p>
          ) : (
            <>
              <p>
                Ils retrouvent tous leurs points de vie et perdent leurs états,
                sur toutes les cartes.
              </p>
              <Heroes>
                {tired.map((hero) => (
                  <li key={hero.id}>
                    <strong>{hero.name}</strong>
                    <span>
                      {[
                        hero.hpMax !== null
                          ? `${hero.hp ?? 0} → ${hero.hpMax} PV`
                          : null,
                        hero.conditions.length > 0
                          ? `${hero.conditions.length} état${
                              hero.conditions.length > 1 ? "s" : ""
                            } en moins`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "se relève"}
                    </span>
                  </li>
                ))}
              </Heroes>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Modal.Actions>
            <Modal.ActionGroup>
              <Button.Tertiary type="button" onClick={props.close}>
                {tired.length > 0 ? "Annuler" : "Fermer"}
              </Button.Tertiary>
              {tired.length > 0 ? (
                <Button.Primary type="submit">Se reposer</Button.Primary>
              ) : null}
            </Modal.ActionGroup>
          </Modal.Actions>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal>
  );
};

const Heroes = styled.ul`
  margin: 16px 0 0;
  padding: 0;
  list-style: none;

  > li {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 9px 0;
    border-top: 1px solid ${ds.colors.border};
  }

  strong {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    flex-shrink: 0;
    color: ${ds.colors.textSecondary};
    font-variant-numeric: tabular-nums;
  }
`;
