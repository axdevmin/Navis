import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useFragment, useMutation, useQuery } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { Modal, ModalDialogSize } from "../../modal";
import * as Button from "../../button";
import { ds } from "../../design-system";
import * as Icon from "../../feather-icons";
import type { CombatFaction } from "../../map-typings";
import { ToggleRow } from "../../token-inspector";
import { usePersistedState } from "../../hooks/use-persisted-state";
import { normalizeCharacterName } from "../../player/character";
import { getBaseName } from "../../../server/combat-turns";
import { LIBRARY_DRAG_TYPE, TokenPreset } from "../token-library";
import {
  LIBRARY_CHARACTER_DRAG_TYPE,
  LibraryCharacterDragPayload,
} from "../library/library-character-drag-type";
import {
  FACTION_META,
  FACTION_ORDER,
  defaultFactionForTokenType,
  getFactionMeta,
} from "./combat-faction";
import { combatSetupModal_MapFragment$key } from "./__generated__/combatSetupModal_MapFragment.graphql";
import { combatSetupModal_StartMutation } from "./__generated__/combatSetupModal_StartMutation.graphql";
import { combatSetupModal_LibraryCharactersQuery } from "./__generated__/combatSetupModal_LibraryCharactersQuery.graphql";

const LibraryCharactersQuery = graphql`
  query combatSetupModal_LibraryCharactersQuery {
    libraryCharacters {
      id
      name
      faction
      color
      tokenImage {
        id
        url
      }
    }
  }
`;

const CombatSetupModalMapFragment = graphql`
  fragment combatSetupModal_MapFragment on Map {
    id
    tokens {
      id
      label
      tokenType
      color
      imageUrl
      isVisibleForPlayers
      hp
      hpMax
      tokenImage {
        id
        url
      }
    }
  }
`;

const CombatStartMutation = graphql`
  mutation combatSetupModal_StartMutation($input: CombatStartInput!) {
    combatStart(input: $input) {
      updatedMap {
        id
        ...combatBar_MapFragment
        ...combatTracker_MapFragment
      }
    }
  }
`;

type DraftParticipant = {
  key: string;
  name: string;
  faction: CombatFaction;
  color: string;
  imageUrl: string | null;
  tokenId: string | null;
  isVisibleForPlayers: boolean;
  included: boolean;
  /** Saisie libre ; vide : points de vie non suivis. */
  hpMax: string;
  /** Points de vie actuels du token, s'ils sont déjà suivis. */
  current: { hp: number; hpMax: number } | null;
};

const withoutHitPoints = { hpMax: "", current: null };

/** Un maximum inchangé garde les blessures déjà notées sur le token. */
const getHitPoints = (draft: DraftParticipant) => {
  const hpMax = parseInt(draft.hpMax, 10);
  if (Number.isNaN(hpMax) || hpMax <= 0) return {};
  return {
    hpMax,
    hp: draft.current?.hpMax === hpMax ? draft.current.hp : hpMax,
  };
};

const UNNAMED = "Sans nom";

/** Ceux qui partagent cette clé joueront au même tour ; null : seul. */
const getGroupKey = (draft: DraftParticipant): string | null =>
  draft.faction === "hero" || draft.name.trim() === UNNAMED
    ? null
    : normalizeCharacterName(getBaseName(draft.name)) || null;

/** « Gobelin », puis « Gobelin 2 », « Gobelin 3 »… */
const getNextName = (name: string, existing: ReadonlyArray<string>) => {
  const base = getBaseName(name);
  const same = existing.filter((other) => getBaseName(other) === base);
  if (same.length === 0) return name;
  const highest = Math.max(
    ...same.map((other) => Number(other.slice(base.length)) || 1)
  );
  return `${base} ${highest + 1}`;
};

const onByDefault = {
  encode: String,
  decode: (value: unknown) => value !== "false",
};

/** Sauf demande du MJ, toutes les initiatives sont tirées au lancement. */
const offByDefault = {
  encode: String,
  decode: (value: unknown) => value === "true",
};

let draftKeyCounter = 0;
const nextDraftKey = () => `draft-${draftKeyCounter++}`;

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 120px;
  padding: 4px;
  border-radius: ${ds.radii.md};
  border: 1px dashed ${ds.colors.border};
`;

const DropHint = styled.div`
  padding: 20px 12px;
  text-align: center;
  font-size: 12px;
  color: ${ds.colors.textMuted};
  font-family: ${ds.font.sans};
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.surfaceHover};

  > input[type="checkbox"] {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: ${ds.colors.accent};
  }
`;

const Avatar = styled.div<{ color: string }>`
  width: 26px;
  height: 26px;
  min-width: 26px;
  border-radius: 50%;
  background: ${(p) => p.color};
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const NameInput = styled.input`
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  &:focus {
    outline: none;
  }
`;

const HitPointsInput = styled.input`
  width: 52px;
  height: 26px;
  border: 1px solid ${ds.colors.border};
  border-radius: ${ds.radii.sm};
  outline: none;
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  text-align: center;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
  }
`;

const FactionButtons = styled.div`
  display: flex;
  gap: 2px;
`;

const FactionButton = styled.button<{
  isActive: boolean;
  factionColor: string;
}>`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 7px;
  border-radius: ${ds.radii.sm};
  cursor: pointer;
  font-family: ${ds.font.sans};
  font-size: 12px;
  color: ${(p) => (p.isActive ? ds.colors.textPrimary : ds.colors.textMuted)};
  border: 1px solid ${(p) => (p.isActive ? p.factionColor : ds.colors.border)};
  background: ${(p) => (p.isActive ? `${p.factionColor}33` : "transparent")};

  &:hover {
    border-color: ${(p) => p.factionColor};
  }
`;

const RemoveButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: ${ds.radii.sm};
  background: transparent;
  color: ${ds.colors.textMuted};
  cursor: pointer;

  &:hover {
    background: ${ds.colors.dangerMuted};
    color: ${ds.colors.danger};
  }
`;

const AddRow = styled.div`
  display: flex;
  gap: 6px;
  margin-top: 10px;
`;

const Options = styled.div`
  margin-top: 14px;
  padding-top: 8px;
  border-top: 1px solid ${ds.colors.border};
  font-family: ${ds.font.sans};
  font-size: 13px;
`;

const AddInput = styled.input`
  flex: 1;
  min-width: 0;
  padding: 6px 10px;
  border-radius: ${ds.radii.md};
  border: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 13px;

  &::placeholder {
    color: ${ds.colors.textMuted};
  }

  &:focus {
    outline: none;
    border-color: ${ds.colors.accentBorder};
  }
`;

const HelpText = styled.p`
  margin: 0 0 10px;
  font-size: 12px;
  color: ${ds.colors.textMuted};
  font-family: ${ds.font.sans};
`;

const randomManualColor = () => {
  const colors = ["#5588cc", "#cc5555", "#55aa77", "#cc9944", "#8866cc"];
  return colors[Math.floor(Math.random() * colors.length)];
};

const LibrarySection = styled.div`
  margin-bottom: 12px;
`;

const LibrarySectionTitle = styled.div`
  font-size: 12px;
  font-weight: 500;
  color: ${ds.colors.textMuted};
  font-family: ${ds.font.sans};
  margin-bottom: 6px;
`;

const LibraryChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const LibraryChip = styled.button<{ factionColor: string }>`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 4px;
  border-radius: ${ds.radii.full};
  border: 1px solid ${(p) => p.factionColor};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: ${(p) => `${p.factionColor}22`};
  }
`;

const LibraryChipAvatar = styled.div<{ color: string }>`
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: ${(p) => p.color};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

export const CombatSetupModal = (props: {
  map: combatSetupModal_MapFragment$key;
  onClose: () => void;
}): React.ReactElement => {
  const map = useFragment(CombatSetupModalMapFragment, props.map);
  const [startCombat] =
    useMutation<combatSetupModal_StartMutation>(CombatStartMutation);
  const { data: libraryData } =
    useQuery<combatSetupModal_LibraryCharactersQuery>(LibraryCharactersQuery);

  const [participants, setParticipants] = React.useState<
    Array<DraftParticipant>
  >(() =>
    map.tokens
      .filter((token) => token.tokenType !== "marker")
      .map((token) => ({
        key: token.id,
        name: token.label || UNNAMED,
        faction: defaultFactionForTokenType(token.tokenType),
        color: token.color,
        imageUrl: token.tokenImage?.url ?? token.imageUrl,
        tokenId: token.id,
        isVisibleForPlayers: token.isVisibleForPlayers,
        included:
          token.tokenType === "character" || token.tokenType === "creature",
        hpMax: token.hpMax != null ? String(token.hpMax) : "",
        current:
          token.hp != null && token.hpMax != null
            ? { hp: token.hp, hpMax: token.hpMax }
            : null,
      }))
  );

  const [manualName, setManualName] = React.useState("");

  const [waitForHeroes, setWaitForHeroes] = usePersistedState<boolean>(
    "dmPlayersRollInitiative",
    offByDefault
  );
  const [groupEnemies, setGroupEnemies] = usePersistedState<boolean>(
    "dmGroupEnemies",
    onByDefault
  );

  const addParticipant = (
    participant: Omit<DraftParticipant, "key">,
    copies = 1
  ) => {
    setParticipants((current) => {
      const next = [...current];
      for (let i = 0; i < copies; i++) {
        next.push({
          ...participant,
          name:
            participant.faction === "hero"
              ? participant.name
              : getNextName(
                  participant.name,
                  next.map((other) => other.name)
                ),
          key: nextDraftKey(),
        });
      }
      return next;
    });
  };

  const addManualParticipant = () => {
    const name = manualName.trim();
    if (!name) return;
    addParticipant({
      name,
      faction: "neutral",
      color: randomManualColor(),
      imageUrl: null,
      tokenId: null,
      isVisibleForPlayers: true,
      included: true,
      ...withoutHitPoints,
    });
    setManualName("");
  };

  const included = participants.filter((p) => p.included);
  const includedCount = included.length;
  const hasHeroes = included.some((p) => p.faction === "hero");
  const groupKeys = included.map(getGroupKey);
  const hasGroups = groupKeys.some(
    (key, index) => key !== null && groupKeys.indexOf(key) !== index
  );

  return (
    <Modal onPressEscape={props.onClose} onClickOutside={props.onClose}>
      <Modal.Dialog size={ModalDialogSize.SMALL}>
        <Modal.Header>
          <Modal.Heading3>Préparer le combat</Modal.Heading3>
        </Modal.Header>
        <Modal.Body style={{ maxHeight: "70vh", overflowY: "auto" }}>
          <HelpText>
            Cochez les participants ci-dessous, ajustez leur camp, ou ajoutez un
            personnage de la bibliothèque ou un nom manuellement.
          </HelpText>
          {libraryData && libraryData.libraryCharacters.length > 0 ? (
            <LibrarySection>
              <LibrarySectionTitle>Depuis la bibliothèque</LibrarySectionTitle>
              <LibraryChips>
                {libraryData.libraryCharacters.map((character) => {
                  const meta = getFactionMeta(character.faction);
                  return (
                    <LibraryChip
                      key={character.id}
                      type="button"
                      factionColor={meta.color}
                      onClick={() =>
                        addParticipant({
                          name: character.name,
                          faction: character.faction as CombatFaction,
                          color: character.color,
                          imageUrl: character.tokenImage?.url ?? null,
                          tokenId: null,
                          isVisibleForPlayers: true,
                          included: true,
                          ...withoutHitPoints,
                        })
                      }
                    >
                      <LibraryChipAvatar color={character.color}>
                        {character.tokenImage ? (
                          <img src={character.tokenImage.url} alt="" />
                        ) : (
                          meta.emoji
                        )}
                      </LibraryChipAvatar>
                      {character.name}
                      <Icon.Plus boxSize="12px" />
                    </LibraryChip>
                  );
                })}
              </LibraryChips>
            </LibrarySection>
          ) : null}
          <List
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
                addParticipant(
                  {
                    name: character.label,
                    faction: character.faction,
                    color: character.color,
                    imageUrl: character.imageUrl,
                    tokenId: null,
                    isVisibleForPlayers: true,
                    included: true,
                    ...withoutHitPoints,
                  },
                  character.copies
                );
                return;
              }

              const presetJson = ev.dataTransfer.getData(LIBRARY_DRAG_TYPE);
              if (!presetJson) return;
              ev.preventDefault();
              const preset = JSON.parse(presetJson) as TokenPreset;
              addParticipant(
                {
                  name: preset.label,
                  faction: defaultFactionForTokenType(preset.tokenType),
                  color: preset.color,
                  imageUrl: preset.imageUrl,
                  tokenId: null,
                  isVisibleForPlayers: true,
                  included: true,
                  ...withoutHitPoints,
                },
                preset.copies
              );
            }}
          >
            {participants.length === 0 ? (
              <DropHint>Aucun participant. Glissez un token ici.</DropHint>
            ) : (
              participants.map((participant) => (
                <Row key={participant.key}>
                  <input
                    type="checkbox"
                    aria-label={`${participant.name} participe au combat`}
                    checked={participant.included}
                    onChange={() =>
                      setParticipants((current) =>
                        current.map((p) =>
                          p.key === participant.key
                            ? { ...p, included: !p.included }
                            : p
                        )
                      )
                    }
                  />
                  <Avatar color={participant.color}>
                    {participant.imageUrl ? (
                      <img src={participant.imageUrl} alt="" />
                    ) : null}
                  </Avatar>
                  <NameInput
                    aria-label="Nom du participant"
                    value={participant.name}
                    onChange={(ev) =>
                      setParticipants((current) =>
                        current.map((p) =>
                          p.key === participant.key
                            ? { ...p, name: ev.target.value }
                            : p
                        )
                      )
                    }
                  />
                  <HitPointsInput
                    value={participant.hpMax}
                    inputMode="numeric"
                    placeholder="PV"
                    title="Points de vie maximum (facultatif)"
                    aria-label={`Points de vie de ${participant.name}`}
                    onChange={(ev) => {
                      const hpMax = ev.target.value
                        .replace(/\D/g, "")
                        .slice(0, 4);
                      setParticipants((current) =>
                        current.map((p) =>
                          p.key === participant.key ? { ...p, hpMax } : p
                        )
                      );
                    }}
                  />
                  <FactionButtons>
                    {FACTION_ORDER.map((faction) => (
                      <FactionButton
                        key={faction}
                        type="button"
                        isActive={participant.faction === faction}
                        factionColor={FACTION_META[faction].color}
                        aria-pressed={participant.faction === faction}
                        onClick={() =>
                          setParticipants((current) =>
                            current.map((p) =>
                              p.key === participant.key ? { ...p, faction } : p
                            )
                          )
                        }
                      >
                        {FACTION_META[faction].label}
                      </FactionButton>
                    ))}
                  </FactionButtons>
                  <RemoveButton
                    type="button"
                    title="Retirer de la liste"
                    aria-label={`Retirer ${participant.name} de la liste`}
                    onClick={() =>
                      setParticipants((current) =>
                        current.filter((p) => p.key !== participant.key)
                      )
                    }
                  >
                    <Icon.X boxSize="13px" />
                  </RemoveButton>
                </Row>
              ))
            )}
          </List>
          <AddRow>
            <AddInput
              placeholder="Ajouter manuellement (nom)…"
              value={manualName}
              onChange={(ev) => setManualName(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") {
                  ev.preventDefault();
                  addManualParticipant();
                }
              }}
            />
            <Button.Primary
              type="button"
              aria-label="Ajouter ce participant"
              title="Ajouter ce participant"
              onClick={addManualParticipant}
            >
              <Icon.Plus boxSize="16px" />
            </Button.Primary>
          </AddRow>
          {hasHeroes || hasGroups ? (
            <Options>
              {hasHeroes ? (
                <ToggleRow
                  label="Attendre que les joueurs lancent leur initiative"
                  checked={waitForHeroes}
                  onChange={setWaitForHeroes}
                />
              ) : null}
              {hasGroups ? (
                <ToggleRow
                  label="Les ennemis du même nom jouent au même tour"
                  checked={groupEnemies}
                  onChange={setGroupEnemies}
                />
              ) : null}
            </Options>
          ) : null}
        </Modal.Body>
        <Modal.Footer>
          <Modal.Actions>
            <Modal.ActionGroup>
              <div>
                <Button.Tertiary onClick={props.onClose}>
                  Annuler
                </Button.Tertiary>
              </div>
              <div>
                <Button.Primary
                  disabled={includedCount === 0}
                  onClick={() => {
                    startCombat({
                      variables: {
                        input: {
                          mapId: map.id,
                          participants: included.map((p) => ({
                            name: p.name,
                            faction: p.faction,
                            color: p.color,
                            imageUrl: p.imageUrl,
                            tokenId: p.tokenId,
                            isVisibleForPlayers: p.isVisibleForPlayers,
                            group: groupEnemies ? getGroupKey(p) : null,
                            ...getHitPoints(p),
                          })),
                          waitForHeroes: hasHeroes && waitForHeroes,
                        },
                      },
                      onCompleted: () => props.onClose(),
                    });
                  }}
                >
                  Lancer le combat ({includedCount})
                </Button.Primary>
              </div>
            </Modal.ActionGroup>
          </Modal.Actions>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal>
  );
};
