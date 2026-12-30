import * as React from "react";
import * as Button from "../button";
import { useConfirmationDialog } from "../hooks/use-confirmation-dialog";
import {
  FormActions,
  Notice,
  Paragraph,
  useTask,
} from "../table-settings/fields";
import type {
  SettingsRequest,
  TableSettingsData,
} from "../table-settings/types";

/** Ferme une table sans rien effacer. */
export const ArchiveTable = (props: {
  table: TableSettingsData;
  request: SettingsRequest;
  onChange: (table: TableSettingsData) => void;
}): React.ReactElement => {
  const { table } = props;
  const { task, message, run } = useTask();
  const [dialogNode, showDialog] = useConfirmationDialog();

  if (table.isDefault) {
    return (
      <Paragraph>
        {table.name} est la table d'origine de ce Navis : les anciennes adresses
        et le projecteur y mènent. Elle ne peut pas être archivée, mais vous
        pouvez la masquer de l'accueil.
      </Paragraph>
    );
  }

  const change = (isArchived: boolean) =>
    run("archive", async () => {
      props.onChange(
        await props.request("", { method: "PATCH", body: { isArchived } })
      );
      return {
        tone: "success",
        text: isArchived
          ? "Table archivée. Ses données sont gardées."
          : "La table est de nouveau ouverte.",
      };
    });

  return (
    <>
      <Paragraph>
        {table.isArchived
          ? "Cette table est fermée : son adresse ne répond plus. Ses cartes, ses notes et ses séances sont intactes, prêtes à reprendre."
          : "Une partie finie ou en pause ? Archivée, la table disparaît de l'accueil et son adresse ne répond plus. Rien n'est effacé, et vous pouvez la rouvrir quand vous voulez."}
      </Paragraph>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <FormActions>
        {table.isArchived ? (
          <Button.Primary
            type="button"
            disabled={task !== null}
            onClick={() => change(false)}
          >
            {task ? "Ouverture…" : "Rouvrir la table"}
          </Button.Primary>
        ) : (
          <Button.Secondary
            type="button"
            disabled={task !== null}
            onClick={() =>
              showDialog({
                header: `Archiver « ${table.name} » ?`,
                body: "Les écrans connectés seront coupés tout de suite. Rien n'est effacé : vous pourrez la rouvrir.",
                confirmButtonText: "Archiver",
                onConfirm: () => change(true),
              })
            }
          >
            {task ? "Fermeture…" : "Archiver la table"}
          </Button.Secondary>
        )}
      </FormActions>
      {dialogNode}
    </>
  );
};
