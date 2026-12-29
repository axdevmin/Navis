import * as React from "react";
import { useControls, useCreateStore, LevaInputs } from "leva";
import type { StoreType } from "leva/dist/declarations/src/types";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import { TokenInspector } from "../token-inspector";
import { useSelectedItems } from "../shared-token-state";
import { UpdateTokenContext } from "../update-token-context";
import { Portrait } from "../combat-strip";
import { levaPluginTokenImage } from "../leva-plugin/leva-plugin-token-image";
import { HitPointsEditor } from "./combat/hit-points-editor";
import { InitiativeField } from "./combat/initiative-field";
import {
  BubbleDurationPicker,
  TokenSpeech,
  useBubbleDuration,
} from "./token-speech";
import { ConditionTimers } from "./combat/condition-timers";
import { isSameTurn } from "../../server/combat-turns";
import {
  tokenPanel_MapFragment,
  tokenPanel_MapFragment$key,
} from "./__generated__/tokenPanel_MapFragment.graphql";
import { tokenPanel_RemoveParticipantMutation } from "./__generated__/tokenPanel_RemoveParticipantMutation.graphql";
import { tokenPanel_UpdateParticipantMutation } from "./__generated__/tokenPanel_UpdateParticipantMutation.graphql";
import { tokenPanel_UpdateManyMutation } from "./__generated__/tokenPanel_UpdateManyMutation.graphql";

const TokenPanelMapFragment = graphql`
  fragment tokenPanel_MapFragment on Map {
    id
    tokens {
      id
      label
      color
      tokenType
      imageUrl
      hp
      hpMax
      showHpToPlayers
      isVisibleForPlayers
      conditions
      tokenImage {
        id
        url
      }
    }
    bubbles {
      id
      tokenId
      text
    }
    combat {
      isActive
      currentParticipantId
      participants {
        id
        name
        tokenId
        faction
        initiative
        groupId
        isInitiativePending
        conditionTimers {
          conditionId
          remaining
        }
      }
    }
  }
`;

const UpdateParticipantMutation = graphql`
  mutation tokenPanel_UpdateParticipantMutation(
    $input: CombatUpdateParticipantInput!
  ) {
    combatUpdateParticipant(input: $input) {
      updatedMap {
        id
        ...tokenPanel_MapFragment
        ...combatStrip_MapFragment
      }
    }
  }
`;

const RemoveParticipantMutation = graphql`
  mutation tokenPanel_RemoveParticipantMutation(
    $input: CombatRemoveParticipantInput!
  ) {
    combatRemoveParticipant(input: $input) {
      updatedMap {
        id
        ...tokenPanel_MapFragment
        ...combatStrip_MapFragment
      }
    }
  }
`;

/** Réglages du ou des tokens sélectionnés. */
export const TokenPanel = (props: {
  map: tokenPanel_MapFragment$key;
  /** À droite du nom : fermer le panneau. */
  actions: React.ReactNode;
}): React.ReactElement | null => {
  const map = useFragment(TokenPanelMapFragment, props.map);
  const [selectedItems] = useSelectedItems();
  const [first] = Array.from(selectedItems.entries());

  if (!first) return null;
  if (selectedItems.size > 1)
    return <MultiTokenPanel mapId={map.id} actions={props.actions} />;

  const [tokenId, store] = first;
  // la clé vide les champs en cours de saisie quand on change de token
  return (
    <SingleTokenPanel
      key={tokenId}
      map={map}
      tokenId={tokenId}
      store={store}
      actions={props.actions}
    />
  );
};

const SingleTokenPanel = (props: {
  map: tokenPanel_MapFragment;
  tokenId: string;
  store: StoreType;
  actions: React.ReactNode;
}) => {
  const updateToken = React.useContext(UpdateTokenContext);
  const bubbleDuration = useBubbleDuration();
  const [updateParticipant] = useMutation<tokenPanel_UpdateParticipantMutation>(
    UpdateParticipantMutation
  );
  const [removeParticipant] = useMutation<tokenPanel_RemoveParticipantMutation>(
    RemoveParticipantMutation
  );
  const { combat } = props.map;
  const token = props.map.tokens.find((token) => token.id === props.tokenId);
  const participant = combat.isActive
    ? combat.participants.find((other) => other.tokenId === props.tokenId)
    : undefined;
  const current = combat.participants.find(
    (other) => other.id === combat.currentParticipantId
  );
  if (!token) return null;

  // mêmes règles que le serveur : en combat, c'est le camp qui compte
  const isHero = participant
    ? participant.faction === "hero"
    : token.tokenType === "character";
  const hasHitPoints =
    token.hpMax != null ||
    participant !== undefined ||
    token.tokenType === "character" ||
    token.tokenType === "creature";
  const imageUrl = token.tokenImage?.url ?? token.imageUrl;
  const mapId = props.map.id;
  const isGrouped =
    participant !== undefined &&
    combat.participants.some(
      (other) => other.id !== participant.id && isSameTurn(other, participant)
    );

  return (
    <TokenInspector
      store={props.store}
      title="Token"
      portrait={
        <Portrait color={token.color} diameter={48}>
          {imageUrl ? (
            <img src={imageUrl} alt="" />
          ) : (
            token.label.trim().charAt(0).toUpperCase()
          )}
        </Portrait>
      }
      subtitle={
        participant
          ? current && isSameTurn(participant, current)
            ? "C'est son tour"
            : participant.isInitiativePending
            ? "Initiative attendue"
            : `Initiative ${participant.initiative}`
          : null
      }
      actions={props.actions}
      conditionTimers={
        participant && token.conditions.length > 0 ? (
          <Timers>
            <ConditionTimers
              mapId={mapId}
              participantId={participant.id}
              conditions={token.conditions}
              timers={participant.conditionTimers}
            />
          </Timers>
        ) : null
      }
      speech={
        <TokenSpeech
          mapId={mapId}
          tokenId={token.id}
          name={token.label}
          seconds={bubbleDuration.seconds}
          spoken={
            (props.map.bubbles ?? []).find(
              ({ tokenId }) => tokenId === token.id
            )?.text ?? null
          }
          isVisibleForPlayers={token.isVisibleForPlayers}
        />
      }
      settings={<BubbleDurationPicker {...bubbleDuration} />}
      combat={
        participant
          ? {
              summary: isGrouped
                ? "Joue avec son groupe"
                : "Initiative, K.O., retirer",
              body: (
                <>
                  <CombatRow>
                    <span>
                      {isGrouped ? "Initiative du groupe" : "Initiative"}
                    </span>
                    <InitiativeField
                      participant={participant}
                      label={participant.name}
                      onChange={(initiative) =>
                        updateParticipant({
                          variables: {
                            input: {
                              mapId,
                              participantId: participant.id,
                              initiative,
                            },
                          },
                        })
                      }
                    />
                  </CombatRow>
                  {isGrouped ? (
                    <CombatButton
                      type="button"
                      onClick={() =>
                        updateParticipant({
                          variables: {
                            input: {
                              mapId,
                              participantId: participant.id,
                              leaveGroup: true,
                            },
                          },
                        })
                      }
                    >
                      <Icon.ExternalLink boxSize="14px" />
                      Jouer séparément du groupe
                    </CombatButton>
                  ) : null}
                  <CombatButton
                    type="button"
                    onClick={() =>
                      removeParticipant({
                        variables: {
                          input: { mapId, participantId: participant.id },
                        },
                      })
                    }
                  >
                    <Icon.X boxSize="14px" />
                    Retirer du combat
                  </CombatButton>
                </>
              ),
            }
          : null
      }
    >
      {hasHitPoints ? (
        <HitPointsEditor
          hp={token.hp ?? null}
          hpMax={token.hpMax ?? null}
          isHero={isHero}
          isShownToPlayers={token.showHpToPlayers}
          onChange={(hitPoints) => updateToken(token.id, hitPoints)}
          onShowToPlayers={(showHpToPlayers) =>
            updateToken(token.id, { showHpToPlayers })
          }
        />
      ) : null}
    </TokenInspector>
  );
};

const Timers = styled.div`
  padding-top: 12px;
`;

const CombatRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  color: ${ds.colors.textSecondary};
`;

const CombatButton = styled.button`
  ${controlBase}
  align-self: flex-start;
  margin-left: -10px;
`;

const UpdateManyMutation = graphql`
  mutation tokenPanel_UpdateManyMutation($input: MapTokenUpdateManyInput!) {
    mapTokenUpdateMany(input: $input)
  }
`;

const MultiTokenPanel = (props: {
  mapId: string;
  actions: React.ReactNode;
}) => {
  const store = useCreateStore();
  const [selectedItems] = useSelectedItems();

  const allSelectedItemsRef = React.useRef(selectedItems);
  React.useEffect(() => {
    allSelectedItemsRef.current = selectedItems;
  });

  let tokenImageId: null | string = null;
  for (const store of selectedItems.values()) {
    let currentTokenImageId = store.get("tokenImageId");
    if (currentTokenImageId) {
      tokenImageId = "__ID_THAT_WILL_NOT_COLLIDE_SO_WE_CAN_CHOOSE_ANY_IMAGE__";
      break;
    }
  }

  const [mutate] =
    useMutation<tokenPanel_UpdateManyMutation>(UpdateManyMutation);

  const [, set] = useControls(
    () => {
      const firstItem = selectedItems.values().next().value;

      return {
        color: {
          type: LevaInputs.COLOR,
          label: "Couleur",
          value: firstItem.get("color"),
          onChange: (color: string, _, { initial, fromPanel }) => {
            if (initial || !fromPanel) {
              return;
            }
            for (const store of allSelectedItemsRef.current.values()) {
              store.set({ color }, false);
            }
          },
          onEditEnd: (color: string) => {
            mutate({
              variables: {
                input: {
                  mapId: props.mapId,
                  tokenIds: Array.from(allSelectedItemsRef.current.keys()),
                  properties: {
                    color,
                  },
                },
              },
            });
          },
        },
        isVisibleForPlayers: {
          type: LevaInputs.BOOLEAN,
          label: "Visibles par les joueurs",
          value: firstItem.get("isVisibleForPlayers"),
          onChange: (
            isVisibleForPlayers: boolean,
            _,
            { initial, fromPanel }
          ) => {
            if (initial || !fromPanel) {
              return;
            }
            for (const store of allSelectedItemsRef.current.values()) {
              store.set({ isVisibleForPlayers }, false);
            }
            mutate({
              variables: {
                input: {
                  mapId: props.mapId,
                  tokenIds: Array.from(allSelectedItemsRef.current.keys()),
                  properties: {
                    isVisibleForPlayers,
                  },
                },
              },
            });
          },
        },
        isMovableByPlayers: {
          type: LevaInputs.BOOLEAN,
          label: "Déplaçables par les joueurs",
          value: firstItem.get("isMovableByPlayers"),
          onChange: (
            isMovableByPlayers: boolean,
            _,
            { initial, fromPanel }
          ) => {
            if (initial || !fromPanel) {
              return;
            }
            for (const store of allSelectedItemsRef.current.values()) {
              store.set({ isMovableByPlayers }, false);
            }
            mutate({
              variables: {
                input: {
                  mapId: props.mapId,
                  tokenIds: Array.from(allSelectedItemsRef.current.keys()),
                  properties: {
                    isMovableByPlayers,
                  },
                },
              },
            });
          },
        },
        tokenImageId: levaPluginTokenImage({
          value: tokenImageId,
          onChange: (
            tokenImageId: null | string,
            _,
            { initial, fromPanel }
          ) => {
            if (initial || !fromPanel) {
              return;
            }
            for (const store of allSelectedItemsRef.current.values()) {
              store.set({ tokenImageId }, false);
            }
            mutate({
              variables: {
                input: {
                  mapId: props.mapId,
                  tokenIds: Array.from(allSelectedItemsRef.current.keys()),
                  properties: {
                    tokenImageId,
                  },
                },
              },
            });
          },
          transient: false,
        }),
      };
    },
    { store }
  );

  // Workaround as dependency array does not seem to work atm :(
  React.useEffect(() => {
    set({ tokenImageId });
  }, [tokenImageId]);

  return (
    <TokenInspector
      store={store}
      title={`${selectedItems.size} tokens sélectionnés`}
      actions={props.actions}
    />
  );
};
