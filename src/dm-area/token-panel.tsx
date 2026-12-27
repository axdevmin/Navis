import * as React from "react";
import { useControls, useCreateStore, LevaInputs } from "leva";
import type { StoreType } from "leva/dist/declarations/src/types";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { TokenInspector } from "../token-inspector";
import { useSelectedItems } from "../shared-token-state";
import { UpdateTokenContext } from "../update-token-context";
import { Portrait } from "../combat-strip";
import { levaPluginTokenImage } from "../leva-plugin/leva-plugin-token-image";
import { HitPointsEditor } from "./combat/hit-points-editor";
import { TokenSpeech } from "./token-speech";
import { ConditionTimers } from "./combat/condition-timers";
import { isSameTurn } from "../../server/combat-turns";
import {
  tokenPanel_MapFragment,
  tokenPanel_MapFragment$key,
} from "./__generated__/tokenPanel_MapFragment.graphql";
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

/** Réglages du ou des tokens sélectionnés. */
export const TokenPanel = (props: {
  map: tokenPanel_MapFragment$key;
}): React.ReactElement => {
  const map = useFragment(TokenPanelMapFragment, props.map);
  const [selectedItems] = useSelectedItems();
  const [first] = Array.from(selectedItems.entries());

  if (!first) {
    return (
      <Empty>
        Cliquez sur un token de la carte pour ses points de vie, ses états et sa
        visibilité.
      </Empty>
    );
  }
  if (selectedItems.size > 1) return <MultiTokenPanel mapId={map.id} />;

  const [tokenId, store] = first;
  // la clé vide les champs en cours de saisie quand on change de token
  return (
    <SingleTokenPanel key={tokenId} map={map} tokenId={tokenId} store={store} />
  );
};

const SingleTokenPanel = (props: {
  map: tokenPanel_MapFragment;
  tokenId: string;
  store: StoreType;
}) => {
  const updateToken = React.useContext(UpdateTokenContext);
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
      {participant && token.conditions.length > 0 ? (
        <Timers>
          <ConditionTimers
            mapId={props.map.id}
            participantId={participant.id}
            conditions={token.conditions}
            timers={participant.conditionTimers}
          />
        </Timers>
      ) : null}
      <TokenSpeech
        mapId={props.map.id}
        tokenId={token.id}
        spoken={
          (props.map.bubbles ?? []).find(({ tokenId }) => tokenId === token.id)
            ?.text ?? null
        }
        isVisibleForPlayers={token.isVisibleForPlayers}
      />
    </TokenInspector>
  );
};

const Timers = styled.div`
  padding-top: 16px;
`;

const Empty = styled.div`
  padding: 24px 16px;
  font-size: 13px;
  line-height: 1.55;
  color: ${ds.colors.textSecondary};
`;

const UpdateManyMutation = graphql`
  mutation tokenPanel_UpdateManyMutation($input: MapTokenUpdateManyInput!) {
    mapTokenUpdateMany(input: $input)
  }
`;

const MultiTokenPanel = (props: { mapId: string }) => {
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
    />
  );
};
