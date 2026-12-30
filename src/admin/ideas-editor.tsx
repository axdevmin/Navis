import * as React from "react";
import { requestApi } from "../api";
import * as Button from "../button";
import type { Ideas } from "../home/idea-box";
import {
  FormActions,
  Notice,
  Paragraph,
  SectionTitle,
  TextArea,
  useTask,
} from "../table-settings/fields";
import type { SettingsRequest } from "../table-settings/types";

/** Le fichier d'idées entier, à trier au fil des nouveautés. */
export const IdeasEditor = (props: {
  request: SettingsRequest;
}): React.ReactElement => {
  const [saved, setSaved] = React.useState<Ideas | null>(null);
  const [text, setText] = React.useState("");
  const { task, message, run } = useTask();

  const load = async () => {
    const ideas = await requestApi<Ideas>("/ideas");
    setSaved(ideas);
    setText(ideas.text);
    return null;
  };
  React.useEffect(() => {
    run("load", load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("save", async () => {
          const ideas = await props.request<Ideas>("/ideas", {
            method: "PUT",
            body: { text, version: saved?.version },
          });
          setSaved(ideas);
          setText(ideas.text);
          return { tone: "success", text: "Enregistré." };
        });
      }}
    >
      <SectionTitle as="h2" style={{ fontSize: 20 }}>
        Boîte à idées
      </SectionTitle>
      <Paragraph>
        Ce que les MJ et les joueurs ont noté à l'accueil. Le texte est à vous :
        corrigez, regroupez, effacez ce qui est fait. Sur le serveur, c'est le
        fichier <strong>idees.txt</strong> du dossier de données.
      </Paragraph>
      <TextArea
        label="Idées"
        value={text}
        onChange={setText}
        disabled={saved === null}
        rows={18}
        placeholder="Aucune idée pour l'instant."
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        <Button.Primary
          type="submit"
          disabled={saved === null || task !== null || text === saved.text}
        >
          {task === "save" ? "Enregistrement…" : "Enregistrer"}
        </Button.Primary>
        <Button.Secondary
          type="button"
          disabled={task !== null}
          onClick={() => run("load", load)}
        >
          Recharger
        </Button.Secondary>
      </FormActions>
    </form>
  );
};
