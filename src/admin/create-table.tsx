import * as React from "react";
import * as Button from "../button";
import {
  Checkbox,
  FormActions,
  NewPasswordInput,
  Notice,
  SectionTitle,
  TextArea,
  TextInput,
  useTask,
} from "../table-settings/fields";
import { suggestPassword } from "../table-settings/suggest-password";
import type {
  SettingsRequest,
  TableSettingsData,
} from "../table-settings/types";

export type CreatedTable = { id: string; dmPassword: string };

/** Ouvre une table neuve, avec ses propres données. */
export const CreateTable = (props: {
  request: SettingsRequest;
  onCreated: (created: CreatedTable) => Promise<void>;
}): React.ReactElement => {
  const [draft, setDraft] = React.useState(() => ({
    name: "",
    gameMaster: "",
    description: "",
    isListed: true,
    dmPassword: suggestPassword(),
    pcPassword: suggestPassword(),
  }));
  const set =
    <K extends keyof typeof draft>(key: K) =>
    (value: typeof draft[K]) =>
      setDraft((current) => ({ ...current, [key]: value }));
  const { task, message, run } = useTask();

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("create", async () => {
          const { id } = await props.request<TableSettingsData>("/tables", {
            method: "POST",
            body: draft,
          });
          await props.onCreated({ id, dmPassword: draft.dmPassword.trim() });
          return null;
        });
      }}
    >
      <SectionTitle as="h2" style={{ fontSize: 20, marginBottom: 20 }}>
        Nouvelle table
      </SectionTitle>
      <TextInput
        label="Nom de la table"
        hint="Son adresse en découle. Vous pourrez changer les deux."
        value={draft.name}
        onChange={set("name")}
        maxLength={60}
        required
        autoFocus
      />
      <TextInput
        label="Nom du MJ"
        hint="Affiché à l'accueil, et partout où Navis parle du MJ."
        value={draft.gameMaster}
        onChange={set("gameMaster")}
        maxLength={60}
      />
      <TextArea
        label="Présentation"
        hint="Une phrase, affichée sous le nom à l'accueil."
        value={draft.description}
        onChange={set("description")}
        maxLength={200}
        rows={2}
      />
      <NewPasswordInput
        label="Mot de passe du MJ"
        value={draft.dmPassword}
        onChange={set("dmPassword")}
      />
      <NewPasswordInput
        label="Mot de passe des joueurs"
        value={draft.pcPassword}
        onChange={set("pcPassword")}
      />
      <Checkbox
        label="Affichée à l'accueil de Navis"
        hint="Décochée, la table reste ouverte à qui connaît son adresse."
        isChecked={draft.isListed}
        onChange={set("isListed")}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        <Button.Primary
          type="submit"
          disabled={
            task !== null ||
            draft.name.trim() === "" ||
            draft.dmPassword.trim() === "" ||
            draft.pcPassword.trim() === ""
          }
        >
          {task ? "Création…" : "Créer la table"}
        </Button.Primary>
      </FormActions>
    </form>
  );
};
