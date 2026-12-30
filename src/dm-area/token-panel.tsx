import * as React from "react";
import { useControls, useCreateStore, LevaInputs } from "leva";
import type { StoreType } from "leva/dist/declarations/src/types";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import * as Icon from "../feather-icons";
import {
  NameInput,
  SettingsPanel,
  ToggleRow,
  TokenInspector,
} from "../token-inspector";
import {
  useSelectedFighter,
  useSelectedItems,
  useSelectFighter,
} from "../shared-token-state";
import { UpdateTokenContext } from "../update-token-context";
import { Portrait } from "../combat-strip";
import { levaPluginTokenImage } from "../leva-plugin/leva-plugin-token-image";
import { HitPointsEditor } from "./combat/hit-points-editor";
import { InitiativeField } from "./combat/initiative-field";
import { TokenSpeech } from "./token-speech";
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
        color
        imageUrl
        isVisibleForPlayers
        isDown
        hp
        hpMax
        showHpToPlayers
        conditions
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

/** Réglages du ou des tokens choisis, ou d'un combattant sans token. */
export const TokenPanel = (props: {
  map: tokenPanel_MapFragment$key;
  /** À droite du nom : fermer le panneau. */
  actions: React.ReactNode;
}): React.ReactElement | null => {
  const map = useFragment(TokenPanelMapFragment, props.map);
  const [selectedItems] = useSelectedItems();
  const selectedFighter = useSelectedFighter();
  const [first] = Array.from(selectedItems.entries());

  if (selectedFighter)
    return (
      <FighterPanel
        key={selectedFighter.id}
        map={map}
        fighterId={selectedFighter.id}
        actions={props.actions}
      />
    );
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

type Fighter = tokenPanel_MapFragment["combat"]["participants"][number];

/** Ce qu'un combat ajoute au volet, avec ou sans token sur la carte. */
const useCombatSettings = (map: tokenPanel_MapFragment) => {
  const [updateParticipant] = useMutation<tokenPanel_UpdateParticipantMutation>(
    UpdateParticipantMutation
  );
  const [removeParticipant] = useMutation<tokenPanel_RemoveParticipantMutation>(
    RemoveParticipantMutation
  );
  const mapId = map.id;
  const { participants, currentParticipantId } = map.combat;

  return ({ id, name, ...fighter }: Fighter) => {
    const participantId = id;
    const update = (
      patch: Omit<
        tokenPanel_UpdateParticipantMutation["variables"]["input"],
        "mapId" | "participantId"
      >
    ) =>
      updateParticipant({
        variables: { input: { mapId, participantId, ...patch } },
      });
    const turn = { id, groupId: fighter.groupId };
    const current = participants.find(({ id }) => id === currentParticipantId);
    const isGrouped = participants.some(
      (other) => other.id !== id && isSameTurn(other, turn)
    );
    return {
      update,
      subtitle:
        current && isSameTurn(turn, current)
          ? "C'est son tour"
          : fighter.isInitiativePending
          ? "Initiative attendue"
          : `Initiative ${fighter.initiative}`,
      renderTimers: (conditions: ReadonlyArray<string>) =>
        conditions.length > 0 ? (
          <Timers>
            <ConditionTimers
              mapId={mapId}
              participantId={id}
              conditions={conditions}
              timers={fighter.conditionTimers}
            />
          </Timers>
        ) : null,
      initiative: (
        <CombatRow>
          <span>{isGrouped ? "Initiative du groupe" : "Initiative"}</span>
          <InitiativeField
            participant={fighter}
            label={name}
            onChange={(initiative) => update({ initiative })}
          />
        </CombatRow>
      ),
      actions: (
        <CombatActions>
          <button
            type="button"
            onClick={() =>
              removeParticipant({
                variables: { input: { mapId, participantId } },
              })
            }
          >
            <Icon.X boxSize="14px" />
            Retirer du combat
          </button>
          {isGrouped ? (
            <button
              type="button"
              title="Jouer séparément du groupe"
              onClick={() => update({ leaveGroup: true })}
            >
              <Icon.ExternalLink boxSize="14px" />
              Jouer séparément
            </button>
          ) : null}
        </CombatActions>
      ),
    };
  };
};

/** Un combattant sans token : le même volet, sans les réglages de la carte. */
const FighterPanel = (props: {
  map: tokenPanel_MapFragment;
  fighterId: string;
  actions: React.ReactNode;
}) => {
  const fighter = props.map.combat.participants.find(
    ({ id }) => id === props.fighterId
  );
  const getCombatSettings = useCombatSettings(props.map);
  const [, clearSelection] = useSelectedItems();
  const selectFighter = useSelectFighter();
  const id = fighter?.id;
  const tokenId = fighter?.tokenId ?? null;
  const hasToken = props.map.tokens.some((token) => token.id === tokenId);
  React.useEffect(() => {
    // retiré du combat ; ou son token vient d'être posé
    if (id === undefined) clearSelection();
    else if (hasToken) selectFighter({ id, tokenId });
  }, [id, tokenId, hasToken, clearSelection, selectFighter]);
  if (!fighter) return null;

  const { update, subtitle, renderTimers, initiative, actions } =
    getCombatSettings(fighter);
  return (
    <SettingsPanel
      portrait={
        <PanelPortrait
          color={fighter.color}
          imageUrl={fighter.imageUrl}
          name={fighter.name}
        />
      }
      name={
        <NameInput
          // change de valeur quand le serveur la change
          key={fighter.name}
          defaultValue={fighter.name}
          placeholder="Nom du combattant"
          aria-label="Nom du combattant"
          onKeyDown={(ev) => {
            if (ev.key === "Enter") ev.currentTarget.blur();
          }}
          onBlur={(ev) => {
            const name = ev.target.value.trim();
            if (name === "") ev.target.value = fighter.name;
            else if (name !== fighter.name) update({ name });
          }}
        />
      }
      subtitle={subtitle}
      visibility={{
        isVisible: fighter.isVisibleForPlayers,
        onChange: (isVisibleForPlayers) => update({ isVisibleForPlayers }),
      }}
      actions={props.actions}
      hitPoints={
        <HitPointsEditor
          hp={fighter.hp ?? null}
          hpMax={fighter.hpMax ?? null}
          isShownToPlayers={fighter.showHpToPlayers}
          onChange={update}
          onShowToPlayers={(showHpToPlayers) => update({ showHpToPlayers })}
        />
      }
      conditions={{
        value: fighter.conditions,
        onChange: (conditions) => update({ conditions }),
        timers: renderTimers(fighter.conditions),
      }}
      combat={{
        initiative,
        aliveToggle: (
          <ToggleRow
            label="Vivant"
            checked={!fighter.isDown}
            onChange={(isAlive) => update({ isDown: !isAlive })}
          />
        ),
        actions,
      }}
    />
  );
};

const PanelPortrait = (props: {
  color: string;
  imageUrl: string | null;
  name: string;
}) => (
  <Portrait color={props.color} diameter={48}>
    {props.imageUrl ? (
      <img src={props.imageUrl} alt="" />
    ) : (
      props.name.trim().charAt(0).toUpperCase()
    )}
  </Portrait>
);

const SingleTokenPanel = (props: {
  map: tokenPanel_MapFragment;
  tokenId: string;
  store: StoreType;
  actions: React.ReactNode;
}) => {
  const updateToken = React.useContext(UpdateTokenContext);
  const getCombatSettings = useCombatSettings(props.map);
  const { combat } = props.map;
  const token = props.map.tokens.find((token) => token.id === props.tokenId);
  const participant = combat.isActive
    ? combat.participants.find((other) => other.tokenId === props.tokenId)
    : undefined;
  if (!token) return null;

  const hasHitPoints =
    token.hpMax != null ||
    participant !== undefined ||
    token.tokenType === "character" ||
    token.tokenType === "creature";
  const imageUrl = token.tokenImage?.url ?? token.imageUrl;
  const mapId = props.map.id;
  const settings = participant ? getCombatSettings(participant) : null;

  return (
    <TokenInspector
      store={props.store}
      title="Token"
      portrait={
        <PanelPortrait
          color={token.color}
          imageUrl={imageUrl ?? null}
          name={token.label}
        />
      }
      subtitle={settings?.subtitle}
      actions={props.actions}
      conditionTimers={settings?.renderTimers(token.conditions)}
      speech={
        <TokenSpeech
          mapId={mapId}
          tokenId={token.id}
          name={token.label}
          spoken={
            (props.map.bubbles ?? []).find(
              ({ tokenId }) => tokenId === token.id
            )?.text ?? null
          }
          isVisibleForPlayers={token.isVisibleForPlayers}
        />
      }
      combat={settings}
    >
      {hasHitPoints ? (
        <HitPointsEditor
          hp={token.hp ?? null}
          hpMax={token.hpMax ?? null}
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
  gap: 8px;
  min-height: 32px;
  color: ${ds.colors.textSecondary};
`;

const CombatActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  margin: 0 -10px;

  > button {
    ${controlBase}
  }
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
