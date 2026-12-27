import * as React from "react";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import {
  ConditionIcon,
  ConditionToggleGrid,
  resolveConditions,
} from "../../token-conditions";
import { UpdateTokenContext } from "../../update-token-context";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import * as Icon from "../../feather-icons";
import { controlBase } from "../../ui";
import { ToggleRow } from "../../token-inspector";
import { HitPointsEditor } from "./hit-points-editor";
import { ConditionTimers } from "./condition-timers";
import { Stepper } from "../../stepper";
import { getTurnName, groupTurns, moveTurn } from "../../combat-groups";
import { MAX_COPIES } from "../../../server/combat-turns";
import { LIBRARY_DRAG_TYPE, TokenPreset } from "../token-library";
import {
  LIBRARY_CHARACTER_DRAG_TYPE,
  LibraryCharacterDragPayload,
} from "../library/library-character-drag-type";
import type { CombatFaction } from "../../map-typings";
import {
  FACTION_META,
  FACTION_ORDER,
  defaultFactionForTokenType,
  getFactionMeta,
} from "./combat-faction";
import { combatTracker_MapFragment$key } from "./__generated__/combatTracker_MapFragment.graphql";
import { combatTracker_ReorderMutation } from "./__generated__/combatTracker_ReorderMutation.graphql";
import { combatTracker_RemoveParticipantMutation } from "./__generated__/combatTracker_RemoveParticipantMutation.graphql";
import { combatTracker_EndMutation } from "./__generated__/combatTracker_EndMutation.graphql";
import { combatTracker_UpdateParticipantMutation } from "./__generated__/combatTracker_UpdateParticipantMutation.graphql";
import { combatTracker_AddParticipantMutation } from "./__generated__/combatTracker_AddParticipantMutation.graphql";

const COMBAT_DRAG_TYPE = "application/navis-combat-participant";

const CombatTrackerMapFragment = graphql`
  fragment combatTracker_MapFragment on Map {
    id
    combat {
      isActive
      round
      currentParticipantId
      participants {
        id
        name
        faction
        initiative
        color
        imageUrl
        isVisibleForPlayers
        isDown
        tokenId
        conditions
        groupId
        isInitiativePending
        conditionTimers {
          conditionId
          remaining
        }
        hp
        hpMax
        showHpToPlayers
      }
    }
    tokens {
      id
      conditions
      imageUrl
      tokenImage {
        id
        url
      }
    }
  }
`;

const ReorderMutation = graphql`
  mutation combatTracker_ReorderMutation(
    $input: CombatReorderParticipantsInput!
  ) {
    combatReorderParticipants(input: $input) {
      updatedMap {
        id
        ...combatTracker_MapFragment
      }
    }
  }
`;

const RemoveParticipantMutation = graphql`
  mutation combatTracker_RemoveParticipantMutation(
    $input: CombatRemoveParticipantInput!
  ) {
    combatRemoveParticipant(input: $input) {
      updatedMap {
        id
        ...combatTracker_MapFragment
      }
    }
  }
`;

const EndMutation = graphql`
  mutation combatTracker_EndMutation($input: CombatEndInput!) {
    combatEnd(input: $input) {
      updatedMap {
        id
        ...combatTracker_MapFragment
      }
    }
  }
`;

const UpdateParticipantMutation = graphql`
  mutation combatTracker_UpdateParticipantMutation(
    $input: CombatUpdateParticipantInput!
  ) {
    combatUpdateParticipant(input: $input) {
      updatedMap {
        id
        ...combatTracker_MapFragment
      }
    }
  }
`;

const AddParticipantMutation = graphql`
  mutation combatTracker_AddParticipantMutation(
    $input: CombatAddParticipantInput!
  ) {
    combatAddParticipant(input: $input) {
      updatedMap {
        id
        ...combatTracker_MapFragment
      }
    }
  }
`;

const Panel = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  font-family: ${ds.font.sans};
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 8px 8px 8px 16px;
  color: ${ds.colors.textPrimary};
  font-size: 13px;
  font-weight: 600;

  > span {
    flex: 1;
  }
`;

const HeaderButton = styled.button<{ isDanger?: boolean }>`
  ${controlBase}

  &:hover {
    color: ${(p) => (p.isDanger ? ds.colors.danger : ds.colors.textPrimary)};
    background: ${(p) =>
      p.isDanger ? ds.colors.dangerMuted : ds.colors.hover};
  }
`;

const Setting = styled.div`
  flex-shrink: 0;
  padding: 4px 16px;
  border-top: 1px solid ${ds.colors.border};
  font-size: 13px;
`;

const AddForm = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-bottom: 1px solid ${ds.colors.border};
  flex-shrink: 0;
`;

const AddFormInput = styled.input`
  flex: 1 0 100%;
  min-width: 0;
  padding: 5px 8px;
  border-radius: ${ds.radii.sm};
  border: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 12px;

  &:focus {
    outline: none;
    border-color: ${ds.colors.accentBorder};
  }
`;

const AddFormFactionButton = styled.button<{
  isActive: boolean;
  factionColor: string;
}>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: ${ds.radii.sm};
  cursor: pointer;
  font-size: 11px;
  border: 1px solid ${(p) => (p.isActive ? p.factionColor : ds.colors.border)};
  background: ${(p) => (p.isActive ? `${p.factionColor}33` : "transparent")};

  &:hover {
    border-color: ${(p) => p.factionColor};
  }
`;

const AddFormConfirmButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  flex-shrink: 0;
  border-radius: ${ds.radii.sm};
  border: 1px solid ${ds.colors.accentBorder};
  background: ${ds.colors.accentMuted};
  color: ${ds.colors.accent};
  cursor: pointer;

  &:hover {
    background: rgba(227, 181, 101, 0.2);
  }
`;

const List = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 8px 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const Row = styled.div<{ isCurrent: boolean; isDragOver: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  /* marge à gauche pour les pastilles d'état autour de l'avatar */
  padding: 6px 8px 6px 12px;
  border-radius: ${ds.radii.md};
  background: ${(p) => (p.isCurrent ? ds.colors.accentMuted : "transparent")};
  border: 1px solid
    ${(p) =>
      p.isDragOver
        ? ds.colors.accent
        : p.isCurrent
        ? ds.colors.accentBorder
        : "transparent"};
  transition: background ${ds.transitions.fast};

  &:hover {
    background: ${(p) =>
      p.isCurrent ? ds.colors.accentMuted : ds.colors.surfaceHover};
  }

  &:hover [data-row-actions] > button,
  &:focus-within [data-row-actions] > button {
    display: flex;
  }
`;

const Avatar = styled.div<{ color: string; isDown: boolean }>`
  width: 28px;
  height: 28px;
  min-width: 28px;
  border-radius: 50%;
  background: ${(p) => p.color};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: rgba(0, 0, 0, 0.65);
  opacity: ${(p) => (p.isDown ? 0.4 : 1)};
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

/** Avatar et ses pastilles d'état ; cliquable pour régler les états. */
const AvatarWrap = styled.button<{ isClickable: boolean }>`
  position: relative;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: ${(p) => (p.isClickable ? "pointer" : "default")};

  &:hover > div:first-of-type {
    box-shadow: ${(p) =>
      p.isClickable ? `0 0 0 2px ${ds.colors.borderStrong}` : "none"};
  }
`;

/** Places des pastilles autour de l'avatar (en degrés), comme sur la carte. */
const AVATAR_BADGE_ANGLES = [100, 145, 190, 235, 330, 285];

/** Pastilles d'état disposées autour de l'avatar. */
const AvatarConditionBadges = (props: {
  conditions: ReadonlyArray<string>;
}): React.ReactElement | null => {
  const conditions = resolveConditions(props.conditions).slice(
    0,
    AVATAR_BADGE_ANGLES.length
  );
  if (conditions.length === 0) return null;
  const size = 14;
  // à cheval sur le bord, pour rester attachées au portrait
  const distance = 14;
  return (
    <>
      {conditions.map((condition, index) => {
        const angle = (AVATAR_BADGE_ANGLES[index] / 180) * Math.PI;
        const x = 14 + Math.cos(angle) * distance - size / 2;
        const y = 14 - Math.sin(angle) * distance - size / 2;
        return (
          <AvatarBadge
            key={condition.id}
            title={condition.label}
            style={{
              left: x,
              top: y,
              width: size,
              height: size,
              background: condition.color,
            }}
          >
            <ConditionIcon condition={condition} size={10} color="#141416" />
          </AvatarBadge>
        );
      })}
    </>
  );
};

const AvatarBadge = styled.span`
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  box-shadow: 0 0 0 1.5px rgba(11, 11, 12, 0.85);
  pointer-events: none;
`;

const Tray = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 8px 8px 14px;
`;

const Name = styled.span<{ isDown: boolean; isEditable: boolean }>`
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: ${ds.colors.textPrimary};
  opacity: ${(p) => (p.isDown ? 0.5 : 1)};
  text-decoration: ${(p) => (p.isDown ? "line-through" : "none")};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: ${(p) => (p.isEditable ? "text" : "inherit")};

  &:hover {
    text-decoration: ${(p) => (p.isEditable ? "underline" : undefined)};
  }
`;

const NameInput = styled.input`
  flex: 1;
  min-width: 0;
  padding: 1px 4px;
  border-radius: ${ds.radii.sm};
  border: 1px solid ${ds.colors.accentBorder};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  &:focus {
    outline: none;
  }
`;

const InitiativeInput = styled.input`
  flex-shrink: 0;
  width: 30px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: ${ds.radii.sm};
  outline: none;
  background: transparent;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: center;

  &::placeholder {
    color: ${ds.colors.accent};
    font-weight: 600;
  }

  &:hover {
    background: ${ds.colors.hover};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    background: ${ds.colors.surface};
    color: ${ds.colors.textPrimary};
  }
`;

const HitPointsText = styled.button`
  flex-shrink: 0;
  height: 26px;
  padding: 0 4px;
  border: none;
  border-radius: ${ds.radii.sm};
  background: transparent;
  color: ${ds.colors.textMuted};
  font-family: ${ds.font.sans};
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;

  &:hover {
    background: ${ds.colors.surfaceActive};
    color: ${ds.colors.textPrimary};
  }
`;

const RowActionButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: ${ds.radii.sm};
  background: transparent;
  color: ${ds.colors.textMuted};
  cursor: pointer;

  &:hover {
    background: ${ds.colors.surfaceActive};
    color: ${ds.colors.textPrimary};
  }
`;

/**
 * Les actions d'une ligne n'apparaissent qu'au survol (ou au clavier) : au
 * repos, une ligne ne montre que l'essentiel. Un état qui compte, comme
 * « masqué aux joueurs », reste affiché en permanence.
 */
const RowActions = styled.div`
  display: flex;
  align-items: center;
  gap: 0;
  margin: -4px -4px -4px 0;

  > button:not([data-persistent]) {
    display: none;
  }

  @media (hover: none) {
    > button:not([data-persistent]) {
      display: flex;
    }
  }
`;

/** L'initiative d'un participant, ou d'un groupe ; « ? » : on l'attend. */
const InitiativeField = (props: {
  participant: {
    readonly initiative: number;
    readonly isInitiativePending: boolean;
  };
  label: string;
  onChange: (initiative: number) => void;
}) => {
  const { initiative, isInitiativePending } = props.participant;
  const shown = isInitiativePending ? "" : String(initiative);
  return (
    <InitiativeInput
      // change de valeur quand le serveur la change
      key={shown}
      defaultValue={shown}
      placeholder="?"
      inputMode="numeric"
      title={isInitiativePending ? "Initiative attendue" : "Initiative"}
      aria-label={`Initiative de ${props.label}`}
      onFocus={(ev) => ev.target.select()}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") ev.currentTarget.blur();
      }}
      onBlur={(ev) => {
        const next = parseInt(ev.target.value, 10);
        if (Number.isNaN(next)) ev.target.value = shown;
        else if (String(next) !== shown) props.onChange(next);
      }}
    />
  );
};

/** Ceux qui jouent au même tour, réunis dans un même cadre. */
const Group = styled.div<{ isCurrent: boolean }>`
  border: 1px solid
    ${(p) => (p.isCurrent ? ds.colors.accentBorder : ds.colors.border)};
  border-radius: ${ds.radii.md};
  background: ${(p) => (p.isCurrent ? ds.colors.accentMuted : "transparent")};
`;

const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px 0 12px;
  font-size: 13px;
  color: ${ds.colors.textPrimary};

  > strong {
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > span {
    flex: 1;
    color: ${ds.colors.textSecondary};
    font-size: 12px;
    white-space: nowrap;
  }
`;

const EmptyState = styled.div`
  padding: 12px;
  font-size: 12px;
  color: ${ds.colors.textMuted};
  text-align: center;
`;

export const CombatTracker = (props: {
  map: combatTracker_MapFragment$key;
  /** Participant déplié : ses points de vie et ses états. */
  expandedId: string | null;
  setExpandedId: (participantId: string | null) => void;
}): React.ReactElement | null => {
  const map = useFragment(CombatTrackerMapFragment, props.map);
  const [dragOverId, setDragOverId] = React.useState<string | null>(null);
  const [isAdding, setIsAdding] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newCopies, setNewCopies] = React.useState(1);
  const [newFaction, setNewFaction] = React.useState<CombatFaction>("neutral");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editValue, setEditValue] = React.useState("");
  const updateToken = React.useContext(UpdateTokenContext);
  const conditionsByTokenId = new Map(
    map.tokens.map((token) => [token.id, token.conditions] as const)
  );

  const imageByTokenId = new Map(
    map.tokens.map(
      (token) => [token.id, token.tokenImage?.url ?? token.imageUrl] as const
    )
  );

  const [reorder] = useMutation<combatTracker_ReorderMutation>(ReorderMutation);
  const [removeParticipant] =
    useMutation<combatTracker_RemoveParticipantMutation>(
      RemoveParticipantMutation
    );
  const [endCombat] = useMutation<combatTracker_EndMutation>(EndMutation);
  const [updateParticipant] =
    useMutation<combatTracker_UpdateParticipantMutation>(
      UpdateParticipantMutation
    );
  const [addParticipant] = useMutation<combatTracker_AddParticipantMutation>(
    AddParticipantMutation
  );

  const [confirmDialogNode, showDialog] = useConfirmationDialog();

  const combat = map.combat;
  const mapId = map.id;

  // garde le participant dont c'est le tour au milieu de la liste
  const listRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!combat.isActive || !combat.currentParticipantId) return;
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      if (!list || list.scrollHeight <= list.clientHeight) return;
      const row = list.querySelector<HTMLElement>(
        `[data-participant-id="${combat.currentParticipantId}"]`
      );
      if (!row) return;
      const rowTopInList = row.offsetTop - list.offsetTop;
      const target = rowTopInList - (list.clientHeight - row.clientHeight) / 2;
      list.scrollTo({
        top: Math.max(0, Math.min(target, list.scrollHeight)),
        behavior: "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [combat.isActive, combat.currentParticipantId]);

  if (!combat.isActive) {
    return null;
  }

  const { participants } = combat;
  // les PV des héros sont toujours visibles, ceux des autres au choix du MJ
  const secretHitPoints = participants.filter(
    (participant) => participant.faction !== "hero" && participant.hpMax != null
  );
  const hiddenHitPoints = secretHitPoints.filter((p) => !p.showHpToPlayers);
  const shownHitPoints = secretHitPoints.filter((p) => p.showHpToPlayers);

  const moveParticipant = (draggedId: string, targetId: string) => {
    const reordered = moveTurn(participants, draggedId, targetId);
    if (reordered === null) return;
    reorder({
      variables: { input: { mapId: map.id, participantIds: reordered } },
    });
  };

  const commitRename = (participantId: string) => {
    const trimmed = editValue.trim();
    const current = participants.find((p) => p.id === participantId);
    if (trimmed && current && trimmed !== current.name) {
      updateParticipant({
        variables: {
          input: { mapId: map.id, participantId, name: trimmed },
        },
      });
    }
    setEditingId(null);
  };

  const submitNewParticipant = () => {
    const name = newName.trim();
    if (!name) return;
    addParticipant({
      variables: {
        input: {
          mapId: map.id,
          participant: {
            name,
            faction: newFaction,
            color: FACTION_META[newFaction].color,
            imageUrl: null,
            tokenId: null,
            isVisibleForPlayers: true,
          },
          copies: newCopies,
        },
      },
    });
    setNewName("");
    setNewCopies(1);
  };

  return (
    <Panel>
      <Header>
        <span>Ordre du tour</span>
        <HeaderButton
          type="button"
          aria-expanded={isAdding}
          onClick={() => setIsAdding((value) => !value)}
        >
          <Icon.Plus boxSize="14px" />
          Ajouter
        </HeaderButton>
        <HeaderButton
          type="button"
          isDanger
          onClick={() =>
            showDialog({
              header: "Terminer le combat",
              body: "L'ordre d'initiative et la manche en cours seront perdus.",
              confirmButtonText: "Terminer le combat",
              onConfirm: () =>
                endCombat({ variables: { input: { mapId: map.id } } }),
            })
          }
        >
          Terminer
        </HeaderButton>
      </Header>
      {isAdding ? (
        <AddForm onClick={(ev) => ev.stopPropagation()}>
          <AddFormInput
            autoFocus
            placeholder="Nom du participant…"
            value={newName}
            onChange={(ev) => setNewName(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") {
                ev.preventDefault();
                submitNewParticipant();
              } else if (ev.key === "Escape") {
                setIsAdding(false);
              }
            }}
          />
          {FACTION_ORDER.map((faction) => (
            <AddFormFactionButton
              key={faction}
              type="button"
              isActive={newFaction === faction}
              factionColor={FACTION_META[faction].color}
              title={FACTION_META[faction].label}
              aria-label={FACTION_META[faction].label}
              aria-pressed={newFaction === faction}
              onClick={() => setNewFaction(faction)}
            >
              {FACTION_META[faction].emoji}
            </AddFormFactionButton>
          ))}
          <Stepper
            label="Exemplaires"
            min={1}
            max={MAX_COPIES}
            value={newCopies}
            onChange={setNewCopies}
            format={(count) => `×${count}`}
          />
          <AddFormConfirmButton
            type="button"
            title="Ajouter"
            onClick={submitNewParticipant}
          >
            <Icon.Check boxSize="14px" />
          </AddFormConfirmButton>
        </AddForm>
      ) : null}
      <List
        ref={listRef}
        onDragOver={(ev) => {
          if (
            ev.dataTransfer.types.includes(LIBRARY_DRAG_TYPE) ||
            ev.dataTransfer.types.includes(LIBRARY_CHARACTER_DRAG_TYPE)
          ) {
            ev.preventDefault();
          }
        }}
        onDrop={(ev) => {
          const characterJson = ev.dataTransfer.getData(
            LIBRARY_CHARACTER_DRAG_TYPE
          );
          if (characterJson) {
            ev.preventDefault();
            const character = JSON.parse(
              characterJson
            ) as LibraryCharacterDragPayload;
            addParticipant({
              variables: {
                input: {
                  mapId: map.id,
                  participant: {
                    name: character.label,
                    faction: character.faction,
                    color: character.color,
                    imageUrl: character.imageUrl,
                    tokenId: null,
                    isVisibleForPlayers: true,
                  },
                  copies: character.copies ?? 1,
                },
              },
            });
            return;
          }

          const presetJson = ev.dataTransfer.getData(LIBRARY_DRAG_TYPE);
          if (!presetJson) return;
          ev.preventDefault();
          const preset = JSON.parse(presetJson) as TokenPreset;
          addParticipant({
            variables: {
              input: {
                mapId: map.id,
                participant: {
                  name: preset.label,
                  faction: defaultFactionForTokenType(preset.tokenType),
                  color: preset.color,
                  imageUrl: preset.imageUrl,
                  tokenId: null,
                  isVisibleForPlayers: true,
                },
                copies: preset.copies ?? 1,
              },
            },
          });
        }}
      >
        {participants.length === 0 ? (
          <EmptyState>Aucun participant</EmptyState>
        ) : (
          groupTurns(participants).map((members) => {
            const rows = members.map((participant) => {
              const isGrouped = members.length > 1;
              const isCurrent =
                !isGrouped && participant.id === combat.currentParticipantId;
              const faction = getFactionMeta(participant.faction);
              // un participant lié à un token partage les états du token ;
              // sans token (ou si son token a été supprimé de la carte), il
              // garde les siens dans le combat
              const tokenId =
                participant.tokenId &&
                conditionsByTokenId.has(participant.tokenId)
                  ? participant.tokenId
                  : null;
              const conditions =
                (tokenId
                  ? conditionsByTokenId.get(tokenId)
                  : participant.conditions) ?? [];
              const imageUrl =
                (tokenId ? imageByTokenId.get(tokenId) : null) ??
                participant.imageUrl;
              const isExpanded = props.expandedId === participant.id;
              const toggleExpanded = () =>
                props.setExpandedId(isExpanded ? null : participant.id);
              const update = (
                patch: Omit<
                  combatTracker_UpdateParticipantMutation["variables"]["input"],
                  "mapId" | "participantId"
                >
              ) =>
                updateParticipant({
                  variables: {
                    input: {
                      mapId: map.id,
                      participantId: participant.id,
                      ...patch,
                    },
                  },
                });
              return (
                <React.Fragment key={participant.id}>
                  <Row
                    data-participant-id={participant.id}
                    isCurrent={isCurrent}
                    isDragOver={dragOverId === participant.id}
                    draggable
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData(COMBAT_DRAG_TYPE, participant.id);
                      ev.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(ev) => {
                      if (ev.dataTransfer.types.includes(COMBAT_DRAG_TYPE)) {
                        ev.preventDefault();
                        setDragOverId(participant.id);
                      }
                    }}
                    onDragLeave={() => {
                      setDragOverId((current) =>
                        current === participant.id ? null : current
                      );
                    }}
                    onDrop={(ev) => {
                      const draggedId =
                        ev.dataTransfer.getData(COMBAT_DRAG_TYPE);
                      setDragOverId(null);
                      if (!draggedId) return;
                      ev.preventDefault();
                      ev.stopPropagation();
                      moveParticipant(draggedId, participant.id);
                    }}
                  >
                    <AvatarWrap
                      type="button"
                      isClickable
                      title="Points de vie et états"
                      aria-label={`Points de vie et états de ${participant.name}`}
                      aria-expanded={isExpanded}
                      onClick={toggleExpanded}
                    >
                      <Avatar
                        color={participant.color}
                        isDown={participant.isDown}
                      >
                        {imageUrl ? (
                          <img src={imageUrl} alt="" />
                        ) : (
                          faction.emoji
                        )}
                      </Avatar>
                      <AvatarConditionBadges conditions={conditions} />
                    </AvatarWrap>
                    {editingId === participant.id ? (
                      <NameInput
                        autoFocus
                        value={editValue}
                        onChange={(ev) => setEditValue(ev.target.value)}
                        onClick={(ev) => ev.stopPropagation()}
                        onBlur={() => commitRename(participant.id)}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter") {
                            ev.preventDefault();
                            commitRename(participant.id);
                          } else if (ev.key === "Escape") {
                            setEditingId(null);
                          }
                        }}
                      />
                    ) : (
                      <Name
                        isDown={participant.isDown}
                        isEditable
                        title="Cliquer pour renommer"
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setEditingId(participant.id);
                          setEditValue(participant.name);
                        }}
                        onKeyDown={(ev) => {
                          if (ev.key !== "Enter") return;
                          ev.preventDefault();
                          setEditingId(participant.id);
                          setEditValue(participant.name);
                        }}
                      >
                        {participant.name}
                      </Name>
                    )}
                    {/* avant les PV : au survol seul le nom rétrécit, rien ne bouge sous la souris */}
                    <RowActions data-row-actions>
                      <RowActionButton
                        title={participant.isDown ? "Relever" : "Mettre K.O."}
                        onClick={() => update({ isDown: !participant.isDown })}
                      >
                        <Icon.Skull boxSize="14px" />
                      </RowActionButton>
                      <RowActionButton
                        data-persistent={
                          participant.isVisibleForPlayers ? undefined : true
                        }
                        title={
                          participant.isVisibleForPlayers
                            ? "Masquer aux joueurs"
                            : "Montrer aux joueurs"
                        }
                        onClick={() =>
                          update({
                            isVisibleForPlayers:
                              !participant.isVisibleForPlayers,
                          })
                        }
                      >
                        {participant.isVisibleForPlayers ? (
                          <Icon.Eye boxSize="13px" />
                        ) : (
                          <Icon.EyeOff boxSize="13px" />
                        )}
                      </RowActionButton>
                      {isGrouped ? (
                        <RowActionButton
                          title="Jouer séparément du groupe"
                          onClick={() => update({ leaveGroup: true })}
                        >
                          <Icon.ExternalLink boxSize="13px" />
                        </RowActionButton>
                      ) : null}
                      <RowActionButton
                        title="Retirer du combat"
                        onClick={() =>
                          removeParticipant({
                            variables: {
                              input: {
                                mapId: map.id,
                                participantId: participant.id,
                              },
                            },
                          })
                        }
                      >
                        <Icon.X boxSize="13px" />
                      </RowActionButton>
                    </RowActions>
                    {participant.hp != null && participant.hpMax != null ? (
                      <HitPointsText
                        type="button"
                        title="Dégâts et soins"
                        onClick={toggleExpanded}
                      >
                        {participant.hp}/{participant.hpMax}
                      </HitPointsText>
                    ) : null}
                    {isGrouped ? null : (
                      <InitiativeField
                        participant={participant}
                        label={participant.name}
                        onChange={(initiative) => update({ initiative })}
                      />
                    )}
                  </Row>
                  {isExpanded ? (
                    <Tray>
                      <HitPointsEditor
                        hp={participant.hp ?? null}
                        hpMax={participant.hpMax ?? null}
                        isHero={participant.faction === "hero"}
                        isShownToPlayers={participant.showHpToPlayers}
                        onChange={update}
                        onShowToPlayers={(showHpToPlayers) =>
                          update({ showHpToPlayers })
                        }
                      />
                      <ConditionToggleGrid
                        columns={9}
                        value={conditions}
                        onChange={(next) => {
                          if (tokenId) {
                            updateToken(tokenId, { conditions: next });
                            return;
                          }
                          update({ conditions: [...next] });
                        }}
                      />
                      <ConditionTimers
                        mapId={map.id}
                        participantId={participant.id}
                        conditions={conditions}
                        timers={participant.conditionTimers}
                      />
                    </Tray>
                  ) : null}
                </React.Fragment>
              );
            });
            if (members.length === 1) return rows;
            const [first] = members;
            const isCurrent = members.some(
              ({ id }) => id === combat.currentParticipantId
            );
            return (
              <Group
                key={first.id}
                role="group"
                aria-label={getTurnName(members)}
                isCurrent={isCurrent}
              >
                <GroupHeader>
                  <strong>{getTurnName(members)}</strong>
                  <span>jouent ensemble</span>
                  <InitiativeField
                    participant={first}
                    label={getTurnName(members)}
                    onChange={(initiative) =>
                      updateParticipant({
                        variables: {
                          input: {
                            mapId: map.id,
                            participantId: first.id,
                            initiative,
                          },
                        },
                      })
                    }
                  />
                </GroupHeader>
                {rows}
              </Group>
            );
          })
        )}
      </List>
      {hiddenHitPoints.length > 0 || shownHitPoints.length > 0 ? (
        <Setting>
          <ToggleRow
            label="Montrer les PV des ennemis aux joueurs"
            checked={hiddenHitPoints.length === 0}
            onChange={(showHpToPlayers) => {
              for (const participant of showHpToPlayers
                ? hiddenHitPoints
                : shownHitPoints) {
                updateParticipant({
                  variables: {
                    input: {
                      mapId: map.id,
                      participantId: participant.id,
                      showHpToPlayers,
                    },
                  },
                });
              }
            }}
          />
        </Setting>
      ) : null}
      {confirmDialogNode}
    </Panel>
  );
};
