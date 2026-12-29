import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";
import { controlBase } from "../../ui";
import * as Icon from "../../feather-icons";
import { Input } from "../../input";
import { useConfirmationDialog } from "../../hooks/use-confirmation-dialog";
import { useErrorToast } from "../../hooks/use-error-toast";
import { getServerMessage } from "../../server-message";
import {
  isMoodPlaying,
  MAX_MOOD_NAME_LENGTH,
} from "../../../server/sound-moods";
import { FoldSection } from "./fold-section";
import type { useSoundChange } from "./use-sound-change";
import { soundMoods_SaveMutation } from "./__generated__/soundMoods_SaveMutation.graphql";
import { soundMoods_DeleteMutation } from "./__generated__/soundMoods_DeleteMutation.graphql";

const SaveMutation = graphql`
  mutation soundMoods_SaveMutation($input: SoundMoodSaveInput!) {
    soundMoodSave(input: $input) {
      id
      name
      musicId
      ambiences
    }
  }
`;

const DeleteMutation = graphql`
  mutation soundMoods_DeleteMutation($input: SoundMoodDeleteInput!) {
    soundMoodDelete(input: $input)
  }
`;

export type Mood = {
  id: string;
  name: string;
  musicId: string | null;
  ambiences: ReadonlyArray<string>;
};

const useSaveMood = () => {
  const [mutate, { loading: isSaving }] =
    useMutation<soundMoods_SaveMutation>(SaveMutation);
  const showError = useErrorToast();
  /** Vrai si l'ambiance est enregistrée. */
  const save = (input: { id?: string; name?: string; isReplaced?: boolean }) =>
    mutate({ variables: { input } }).then(
      () => true,
      (error) => {
        showError(
          getServerMessage(error, "L'ambiance n'a pas été enregistrée.")
        )(error);
        return false;
      }
    );
  return { save, isSaving };
};

/** Faire de ce qui joue, volumes compris, une ambiance prête. */
export const KeepMood = (props: {
  /** Ni musique ni ambiance : la météo, elle, vient de la carte. */
  isEmpty: boolean;
  /** Le reste de la ligne, remplacé le temps de donner un nom. */
  children: React.ReactNode;
}): React.ReactElement => {
  const [draft, setDraft] = React.useState<string | null>(null);
  const { save, isSaving } = useSaveMood();
  if (draft === null) {
    return (
      <>
        <strong>En cours</strong>
        {props.children}
        {props.isEmpty ? null : (
          <TitleButton
            type="button"
            title="En faire une ambiance prête, volumes compris"
            onClick={() => setDraft("")}
          >
            <Icon.Plus boxSize="14px" />
            Garder cette ambiance
          </TitleButton>
        )}
      </>
    );
  }
  return (
    <Form
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (draft.trim() === "" || isSaving) return;
        if (await save({ name: draft })) setDraft(null);
      }}
    >
      <Input
        autoFocus
        value={draft}
        maxLength={MAX_MOOD_NAME_LENGTH}
        placeholder="Nom de cette ambiance"
        aria-label="Nom de cette ambiance"
        onChange={(ev) => setDraft(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key !== "Escape") return;
          // referme le champ, pas tout le volet
          ev.stopPropagation();
          setDraft(null);
        }}
      />
      <TitleButton type="submit" disabled={draft.trim() === "" || isSaving}>
        Garder
      </TitleButton>
      <TitleButton type="button" onClick={() => setDraft(null)}>
        Annuler
      </TitleButton>
    </Form>
  );
};

/** Les ambiances prêtes : un clic lance tous leurs sons. */
export const SoundMoods = (props: {
  moods: ReadonlyArray<Mood>;
  heard: { musicId: string | null; ambiences: ReadonlyArray<string> };
  /** Les ambiances de la carte projetée, tant qu'elles sont arrêtées. */
  ofMap: { title: string | null; ambiences: ReadonlyArray<string> } | null;
  getName: (sound: string) => string | null;
  change: ReturnType<typeof useSoundChange>;
}): React.ReactElement => {
  const { heard, ofMap, getName, change } = props;
  const [isEditing, setIsEditing] = React.useState(false);
  const { save } = useSaveMood();
  const [mutateDelete] = useMutation<soundMoods_DeleteMutation>(DeleteMutation);
  const showError = useErrorToast();
  const [dialog, confirm] = useConfirmationDialog();
  const isSilent = heard.musicId === null && heard.ambiences.length === 0;
  const describe = (sounds: ReadonlyArray<string | null>) =>
    sounds
      .map((sound) => (sound ? getName(sound) : null))
      .filter(Boolean)
      .join(", ");

  return (
    <FoldSection
      id="moods"
      title="Ambiances prêtes"
      isOpenAtFirst
      content={props.moods.map(({ name }) => name)}
      playing={props.moods
        .filter((mood) => isMoodPlaying(mood, heard))
        .map(({ name }) => name)}
      action={
        <TitleButton
          type="button"
          aria-pressed={isEditing}
          onClick={() => setIsEditing(!isEditing)}
        >
          {isEditing ? "Terminé" : "Modifier"}
        </TitleButton>
      }
    >
      {dialog}
      {isEditing ? (
        <EditList>
          {props.moods.map((mood) => (
            <li key={mood.id}>
              <Input
                aria-label={`Nom de l'ambiance ${mood.name}`}
                defaultValue={mood.name}
                maxLength={MAX_MOOD_NAME_LENGTH}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") ev.currentTarget.blur();
                }}
                onBlur={(ev) => {
                  const name = ev.target.value.trim();
                  if (name === "") ev.target.value = mood.name;
                  else if (name !== mood.name) save({ id: mood.id, name });
                }}
              />
              <TitleButton
                type="button"
                disabled={isSilent}
                title={
                  isSilent
                    ? "Lancez d'abord les sons voulus"
                    : "Son contenu devient ce qui joue en ce moment"
                }
                onClick={() =>
                  confirm({
                    header: "Remplacer cette ambiance",
                    body: `« ${mood.name} » lancera désormais ce qui joue en ce moment.`,
                    confirmButtonText: "Remplacer",
                    onConfirm: () => {
                      save({ id: mood.id, isReplaced: true });
                    },
                  })
                }
              >
                Remplacer par ce qui joue
              </TitleButton>
              <DeleteButton
                type="button"
                aria-label={`Retirer l'ambiance ${mood.name}`}
                title="Retirer"
                onClick={() => {
                  confirm({
                    header: "Retirer cette ambiance",
                    body: `« ${mood.name} » ne sera plus proposée. Ses sons restent dans Navis.`,
                    confirmButtonText: "Retirer",
                    onConfirm: () => {
                      mutateDelete({
                        variables: { input: { id: mood.id } },
                      }).catch(
                        showError("L'ambiance n'a pas pu être retirée.")
                      );
                    },
                  });
                }}
              >
                <Icon.Trash boxSize="14px" />
              </DeleteButton>
            </li>
          ))}
        </EditList>
      ) : (
        <Grid>
          {ofMap ? (
            <Card
              type="button"
              title={`Relancer les ambiances de « ${ofMap.title ?? ""} »`}
              onClick={() => change({ resumeMap: true })}
            >
              <strong>Reprendre</strong>
              <small>{describe(ofMap.ambiences)}</small>
            </Card>
          ) : null}
          {props.moods.map((mood) => {
            const isOn = isMoodPlaying(mood, heard);
            const content = describe([mood.musicId, ...mood.ambiences]);
            return (
              <Card
                key={mood.id}
                type="button"
                aria-pressed={isOn}
                title={content}
                onClick={() => change({ mood: { id: mood.id, isOn: !isOn } })}
              >
                <strong>{mood.name}</strong>
                <small>{content}</small>
              </Card>
            );
          })}
        </Grid>
      )}
    </FoldSection>
  );
};

export const TitleButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  font-size: 12px;
  white-space: nowrap;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 6px;
`;

const Card = styled.button`
  ${controlBase}
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  height: 50px;
  background: ${ds.colors.hover};
  text-align: left;

  &:hover {
    background: ${ds.colors.selected};
  }

  > strong,
  > small {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > strong {
    color: ${ds.colors.textPrimary};
    font-weight: 600;
  }

  > small {
    font-size: 12px;
    font-weight: 400;
  }

  &[aria-pressed="true"] {
    box-shadow: inset 0 0 0 1px ${ds.colors.accentBorder};
    background: ${ds.colors.accentMuted};
  }

  &[aria-pressed="true"] > strong {
    color: ${ds.colors.accent};
  }
`;

const EditList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  input {
    flex: 1;
    min-width: 0;
  }
`;

const DeleteButton = styled.button`
  ${controlBase}
  flex-shrink: 0;
  justify-content: center;
  width: 32px;
  padding: 0;
  color: ${ds.colors.danger};
`;

const Form = styled.form`
  display: flex;
  flex: 1;
  align-items: center;
  gap: 4px;

  > input {
    flex: 1;
    min-width: 0;
    max-width: 260px;
  }
`;
