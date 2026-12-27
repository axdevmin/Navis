import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useQuery, useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import * as Button from "../../button";
import { Input } from "../../input";
import { Stepper } from "../../stepper";
import { MAX_COPIES } from "../../../server/combat-turns";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import type { CombatFaction } from "../../map-typings";
import {
  FACTION_META,
  FACTION_ORDER,
  getFactionMeta,
} from "../combat/combat-faction";
import { useTokenImageUpload } from "../token-image-upload";
import {
  LIBRARY_DRAG_TYPE,
  TOKEN_PRESET_LIBRARY,
  TokenPreset,
} from "../token-library";
import {
  LIBRARY_CHARACTER_DRAG_TYPE,
  LibraryCharacterDragPayload,
  getLibraryTokenType,
} from "./library-character-drag-type";
import {
  AddButton,
  LibraryTools,
  Shelf,
  ShelfError,
  ShelfGrid,
  ShelfList,
  ShelfMessage,
} from "./library-ui";
import { matchesSearch } from "./matches-search";
import {
  characterShelf_Query,
  characterShelf_QueryResponse,
} from "./__generated__/characterShelf_Query.graphql";
import { characterShelf_CreateMutation } from "./__generated__/characterShelf_CreateMutation.graphql";
import { characterShelf_DeleteMutation } from "./__generated__/characterShelf_DeleteMutation.graphql";
import {
  characterShelf_AddToMapMutation,
  characterShelf_AddToMapMutationVariables,
} from "./__generated__/characterShelf_AddToMapMutation.graphql";

const Query = graphql`
  query characterShelf_Query {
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

const CreateMutation = graphql`
  mutation characterShelf_CreateMutation($input: LibraryCharacterCreateInput!) {
    libraryCharacterCreate(input: $input) {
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

const DeleteMutation = graphql`
  mutation characterShelf_DeleteMutation($input: LibraryCharacterDeleteInput!) {
    libraryCharacterDelete(input: $input)
  }
`;

const AddToMapMutation = graphql`
  mutation characterShelf_AddToMapMutation($input: MapTokenAddManyInput!) {
    mapTokenAddMany(input: $input)
  }
`;

type Character = characterShelf_QueryResponse["libraryCharacters"][number];
type NewToken =
  characterShelf_AddToMapMutationVariables["input"]["tokens"][number];

/** Modèles fournis avec Navis : ni héros ni ennemis du MJ. */
const PRESETS_FILTER = "presets";

const FILTERS = [
  { id: null, label: "Tous" },
  { id: "hero", label: "Héros" },
  { id: "enemy", label: "Ennemis" },
  { id: "neutral", label: "Neutres" },
  { id: PRESETS_FILTER, label: "Modèles" },
];

export const CharacterShelf = (props: {
  mapId: string;
  /** Où poser un token ajouté d'un clic (coordonnées image). */
  getDropPoint: () => [number, number];
  isWide: boolean;
}): React.ReactElement => {
  const { data, error, retry } = useQuery<characterShelf_Query>(
    Query,
    {},
    { fetchPolicy: "store-and-network" }
  );
  const [deleteCharacter] =
    useMutation<characterShelf_DeleteMutation>(DeleteMutation);
  const [addToMap] =
    useMutation<characterShelf_AddToMapMutation>(AddToMapMutation);
  const [dialogNode, showDialog] = useConfirmationDialog();

  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<string | null>(null);
  const [isCreating, setIsCreating] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const refresh = () => retry(undefined, { fetchPolicy: "network-only" });
  const [copies, setCopies] = React.useState(1);
  const place = (token: Omit<NewToken, "x" | "y">) => {
    setCopies(1);
    const [x, y] = props.getDropPoint();
    setActionError(null);
    addToMap({
      variables: {
        input: { mapId: props.mapId, tokens: [{ ...token, x, y }] },
      },
    }).catch((err) => {
      console.error(err);
      setActionError("Le token n'a pas pu être posé sur la carte.");
    });
  };

  const all = data?.libraryCharacters ?? [];
  const characters = all.filter(
    (character) =>
      (filter === null || character.faction === filter) &&
      matchesSearch(character.name, search)
  );
  const presets =
    filter === null || filter === PRESETS_FILTER
      ? TOKEN_PRESET_LIBRARY.map((section) => ({
          ...section,
          tokens: section.tokens.filter((preset) =>
            matchesSearch(`${preset.label} ${section.category}`, search)
          ),
        })).filter((section) => section.tokens.length > 0)
      : [];
  const cardWidth = props.isWide ? 120 : 88;

  return (
    <Shelf>
      <LibraryTools
        search={search}
        setSearch={setSearch}
        placeholder="Chercher un personnage"
        addButton={
          <AddButton
            type="button"
            aria-expanded={isCreating}
            onClick={() => setIsCreating((value) => !value)}
          >
            <Icon.Plus boxSize="16px" />
            Créer
          </AddButton>
        }
        filters={FILTERS}
        filter={filter}
        setFilter={setFilter}
      />
      {isCreating ? (
        <CreateForm
          close={() => setIsCreating(false)}
          onCreated={() => {
            // le nouveau venu doit être visible
            setSearch("");
            setFilter(null);
            refresh();
          }}
        />
      ) : null}
      {error || actionError ? (
        <ShelfError role="alert">
          {actionError ?? "Les personnages n'ont pas pu être chargés."}
        </ShelfError>
      ) : null}
      <Quantity>
        <span>Exemplaires à poser</span>
        <Stepper
          label="Exemplaires à poser"
          min={1}
          max={MAX_COPIES}
          value={copies}
          onChange={setCopies}
          format={(count) => `×${count}`}
        />
      </Quantity>
      <ShelfList>
        {characters.length > 0 ? (
          <ShelfGrid minWidth={cardWidth}>
            {characters.map((character) => (
              <CharacterCard
                key={character.id}
                character={character}
                copies={character.faction === "hero" ? 1 : copies}
                onPlaced={() => setCopies(1)}
                place={() =>
                  place({
                    copies: character.faction === "hero" ? 1 : copies,
                    color: character.color,
                    rotation: 0,
                    label: character.name,
                    isVisibleForPlayers: false,
                    isMovableByPlayers: false,
                    isLocked: false,
                    tokenType: getLibraryTokenType(character.faction),
                    isAlive: true,
                    imageUrl: character.tokenImage?.url ?? null,
                  })
                }
                remove={() =>
                  showDialog({
                    header: `Supprimer ${character.name} ?`,
                    body: "Ce personnage quittera la bibliothèque. Ses tokens déjà posés restent sur les cartes.",
                    confirmButtonText: "Supprimer",
                    onConfirm: () => {
                      deleteCharacter({
                        variables: { input: { id: character.id } },
                      })
                        .then(refresh)
                        .catch((err) => {
                          console.error(err);
                          setActionError(
                            "Le personnage n'a pas pu être supprimé."
                          );
                        });
                    },
                  })
                }
              />
            ))}
          </ShelfGrid>
        ) : !data || filter === PRESETS_FILTER ? null : search.trim() !== "" ||
          all.length > 0 ? (
          presets.length > 0 ? null : (
            <ShelfMessage>Aucun personnage ne correspond.</ShelfMessage>
          )
        ) : (
          <ShelfMessage>
            Créez vos personnages ici : ils resteront à portée de main sur
            toutes vos cartes.
          </ShelfMessage>
        )}
        {presets.map((section) => (
          <React.Fragment key={section.category}>
            <SectionTitle>{section.category}</SectionTitle>
            <ShelfGrid minWidth={cardWidth}>
              {section.tokens.map((preset) => (
                <PresetCard
                  key={preset.label}
                  preset={preset}
                  copies={copies}
                  onPlaced={() => setCopies(1)}
                  place={() =>
                    place({
                      copies,
                      color: preset.color,
                      rotation: 0,
                      label: preset.label,
                      isVisibleForPlayers: false,
                      isMovableByPlayers: false,
                      isLocked: false,
                      tokenType: preset.tokenType,
                      isAlive: true,
                      imageUrl: preset.imageUrl,
                      lightType: preset.lightType ?? null,
                      lightRadius: preset.lightRadius ?? null,
                    })
                  }
                />
              ))}
            </ShelfGrid>
          </React.Fragment>
        ))}
      </ShelfList>
      {dialogNode}
    </Shelf>
  );
};

const CARD_HINT = "glisser sur la carte, ou cliquer pour poser au centre";

const CharacterCard = (props: {
  character: Character;
  copies: number;
  onPlaced: () => void;
  place: () => void;
  remove: () => void;
}) => {
  const { character } = props;
  const faction = getFactionMeta(character.faction);
  const payload: LibraryCharacterDragPayload = {
    label: character.name,
    faction: character.faction as CombatFaction,
    color: character.color,
    imageUrl: character.tokenImage?.url ?? null,
    copies: props.copies,
  };
  return (
    <CardFrame>
      <CardButton
        type="button"
        title={`${character.name} (${faction.label}) : ${CARD_HINT}`}
        draggable
        onDragStart={(ev) => {
          ev.dataTransfer.setData(
            LIBRARY_CHARACTER_DRAG_TYPE,
            JSON.stringify(payload)
          );
          ev.dataTransfer.effectAllowed = "copy";
        }}
        onDragEnd={(ev) => {
          if (ev.dataTransfer.dropEffect !== "none") props.onPlaced();
        }}
        onClick={props.place}
      >
        <Avatar fill={character.color} ring={faction.color}>
          {character.tokenImage ? (
            <img src={character.tokenImage.url} alt="" draggable={false} />
          ) : (
            faction.emoji
          )}
        </Avatar>
        <CardName>{character.name}</CardName>
      </CardButton>
      <RemoveButton
        type="button"
        data-remove
        title="Supprimer de la bibliothèque"
        aria-label={`Supprimer ${character.name} de la bibliothèque`}
        onClick={props.remove}
      >
        <Icon.X boxSize="12px" />
      </RemoveButton>
    </CardFrame>
  );
};

const PresetCard = (props: {
  preset: TokenPreset;
  copies: number;
  onPlaced: () => void;
  place: () => void;
}) => (
  <CardButton
    type="button"
    title={`${props.preset.label} : ${CARD_HINT}`}
    draggable
    onDragStart={(ev) => {
      const preset: TokenPreset = { ...props.preset, copies: props.copies };
      ev.dataTransfer.setData(LIBRARY_DRAG_TYPE, JSON.stringify(preset));
      ev.dataTransfer.effectAllowed = "copy";
    }}
    onDragEnd={(ev) => {
      if (ev.dataTransfer.dropEffect !== "none") props.onPlaced();
    }}
    onClick={props.place}
  >
    <Avatar fill={props.preset.color} ring="transparent">
      <img src={props.preset.imageUrl} alt="" draggable={false} />
    </Avatar>
    <CardName>{props.preset.label}</CardName>
  </CardButton>
);

const CreateForm = (props: { close: () => void; onCreated: () => void }) => {
  const [createCharacter] =
    useMutation<characterShelf_CreateMutation>(CreateMutation);
  const [cropperNode, showCropper] = useTokenImageUpload();
  const [name, setName] = React.useState("");
  const [faction, setFaction] = React.useState<CombatFaction>("hero");
  const [portrait, setPortrait] = React.useState<{
    id: string;
    url: string;
  } | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [hasFailed, setHasFailed] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const portraitUrl = portrait?.url;
  React.useEffect(
    () => () => {
      if (portraitUrl) URL.revokeObjectURL(portraitUrl);
    },
    [portraitUrl]
  );

  const submit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || isSaving) return;
    setIsSaving(true);
    setHasFailed(false);
    try {
      await createCharacter({
        variables: {
          input: {
            name: trimmedName,
            faction,
            color: FACTION_META[faction].color,
            tokenImageId: portrait?.id ?? null,
          },
        },
      });
      // le formulaire reste ouvert : on en crée souvent plusieurs à la suite
      setName("");
      setPortrait(null);
      props.onCreated();
    } catch (err) {
      console.error(err);
      setHasFailed(true);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Form
        onSubmit={(ev) => {
          ev.preventDefault();
          submit();
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(ev) => {
            const file = ev.target.files?.[0];
            ev.target.value = "";
            if (!file) return;
            showCropper(file, [], ({ tokenImageId }) =>
              setPortrait({ id: tokenImageId, url: URL.createObjectURL(file) })
            );
          }}
        />
        <PortraitButton
          type="button"
          title="Choisir un portrait"
          aria-label="Choisir un portrait"
          onClick={() => fileInputRef.current?.click()}
        >
          {portrait ? (
            <img src={portrait.url} alt="" />
          ) : (
            <Icon.Image boxSize="18px" />
          )}
        </PortraitButton>
        <Input
          autoFocus
          placeholder="Nom du personnage"
          aria-label="Nom du personnage"
          value={name}
          onChange={(ev) => setName(ev.target.value)}
        />
        <Factions role="radiogroup" aria-label="Camp">
          {FACTION_ORDER.map((option) => (
            <FactionButton
              key={option}
              type="button"
              role="radio"
              aria-checked={faction === option}
              onClick={() => setFaction(option)}
            >
              {FACTION_META[option].label}
            </FactionButton>
          ))}
        </Factions>
        {hasFailed ? (
          <FormError role="alert">
            Le personnage n'a pas pu être enregistré.
          </FormError>
        ) : null}
        <FormActions>
          <Button.Tertiary type="button" small onClick={props.close}>
            <span>Fermer</span>
          </Button.Tertiary>
          <Button.Primary
            type="submit"
            small
            disabled={name.trim() === "" || isSaving}
          >
            <span>Ajouter</span>
          </Button.Primary>
        </FormActions>
      </Form>
      {/* hors du formulaire : valider le recadrage l'enverrait aussi */}
      {cropperNode}
    </>
  );
};

const Quantity = styled.div`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 12px 8px;
  color: ${ds.colors.textSecondary};
  font-size: 13px;
`;

const SectionTitle = styled.h3`
  margin: 0;
  padding: 18px 0 8px;
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  font-weight: 500;
`;

const CardFrame = styled.div`
  position: relative;
  min-width: 0;

  &:hover [data-remove],
  &:focus-within [data-remove] {
    opacity: 1;
  }
`;

const CardButton = styled.button`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 10px 4px 8px;
  border: none;
  border-radius: ${ds.radii.md};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  cursor: grab;

  &:hover {
    background: ${ds.colors.hover};
  }

  &:active {
    cursor: grabbing;
  }
`;

const Avatar = styled.span<{ fill: string; ring: string }>`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  overflow: hidden;
  border-radius: 50%;
  background: ${(p) => p.fill};
  box-shadow: 0 0 0 2px ${(p) => p.ring};
  color: #fff;
  font-size: 20px;
  font-weight: 600;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const CardName = styled.span`
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.3;
  overflow-wrap: anywhere;
  text-align: center;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
`;

const RemoveButton = styled.button`
  position: absolute;
  top: 2px;
  right: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: ${ds.radii.sm};
  background: ${ds.colors.surface};
  color: ${ds.colors.textSecondary};
  cursor: pointer;
  opacity: 0;

  &:hover {
    color: ${ds.colors.danger};
  }

  @media (hover: none) {
    opacity: 1;
  }
`;

const Form = styled.form`
  display: grid;
  flex-shrink: 0;
  grid-template-columns: 44px 1fr;
  align-items: center;
  gap: 10px;
  max-width: 420px;
  margin: 0 12px 10px;
  padding: 12px;
  border-radius: ${ds.radii.md};
  background: rgba(255, 255, 255, 0.04);
`;

const PortraitButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  overflow: hidden;
  border: 1px dashed ${ds.colors.borderStrong};
  border-radius: 50%;
  background: transparent;
  color: ${ds.colors.textSecondary};
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &:hover {
    border-color: ${ds.colors.accentBorder};
    color: ${ds.colors.accent};
  }
`;

const Factions = styled.div`
  display: flex;
  grid-column: 1 / -1;
  gap: 4px;
`;

const FactionButton = styled.button`
  ${controlBase}
  flex: 1;
  justify-content: center;

  &[aria-checked="true"] {
    background: ${ds.colors.selected};
    color: ${ds.colors.textPrimary};
  }
`;

const FormActions = styled.div`
  display: flex;
  grid-column: 1 / -1;
  justify-content: flex-end;
  gap: 8px;
`;

const FormError = styled.p`
  grid-column: 1 / -1;
  margin: 0;
  color: ${ds.colors.danger};
  font-size: 12px;
`;
