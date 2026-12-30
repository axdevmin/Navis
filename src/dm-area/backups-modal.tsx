import * as React from "react";
import styled from "@emotion/styled/macro";
import { Modal } from "../modal";
import * as Icon from "../feather-icons";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import { buildApiUrl } from "../public-url";
import { useAccessToken } from "../hooks/use-access-token";
import { useApiRequest } from "../hooks/use-api-request";
import { useConfirmationDialog } from "../hooks/use-confirmation-dialog";

type Backup = {
  name: string;
  createdAt: string;
  kind: "auto" | "manuelle" | "avant-restauration" | "importee";
  size: number;
  isInCloud: boolean;
};

type Status = {
  bootId: string;
  isAutomatic: boolean;
  hasCloud: boolean;
  cloudDirectory: string;
  cloudError: string | null;
  isBusy: boolean;
  backups: Backup[];
};

const KINDS: Record<Backup["kind"], string> = {
  auto: "Automatique",
  manuelle: "Manuelle",
  "avant-restauration": "Avant une restauration",
  importee: "Importée",
};

const RESTART_TIMEOUT_MS = 90_000;

const formatDate = (date: string) =>
  new Date(date).toLocaleString("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
  });

const formatSize = (bytes: number) =>
  bytes < 100_000
    ? "moins de 0,1 Mo"
    : `${(bytes / 1_000_000).toLocaleString("fr-FR", {
        maximumFractionDigits: 1,
      })} Mo`;

/** Sauvegardes de la table : en créer, les télécharger, revenir à l'une d'elles. */
export const BackupsModal = (props: { close: () => void }) => {
  const request = useApiRequest();
  const token = useAccessToken();
  const [status, setStatus] = React.useState<Status | null>(null);
  const [task, setTask] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dialogNode, showDialog] = useConfirmationDialog();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const refresh = React.useCallback(
    () => request<Status>("/backups").then(setStatus),
    [request]
  );

  React.useEffect(() => {
    refresh().catch((err: Error) => setError(err.message));
  }, [refresh]);

  const run = async (label: string, process: () => Promise<unknown>) => {
    setError(null);
    setTask(label);
    try {
      await process();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
    setTask(null);
  };

  const download = (backup: Backup) =>
    run("Téléchargement…", async () => {
      const response = await fetch(
        buildApiUrl(`/backups/${backup.name}/file`),
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!response.ok) throw new Error("Le téléchargement a échoué.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = backup.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });

  const restore = (backup: Backup) =>
    run("Restauration…", async () => {
      const { bootId } = await request<{ bootId: string }>(
        `/backups/${backup.name}/restore`,
        { method: "POST" }
      );
      // la table redémarre : on recharge la page dès qu'il est reparti
      const limit = Date.now() + RESTART_TIMEOUT_MS;
      while (Date.now() < limit) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        const next = await request<Status>("/backups").catch(() => null);
        if (next && next.bootId !== bootId) {
          window.location.reload();
          await new Promise(() => undefined);
        }
      }
      throw new Error(
        "La table ne s'est pas rouverte. Prévenez l'administrateur de Navis."
      );
    });

  const isBusy = task !== null || status === null;
  const close = () => {
    if (task === null) props.close();
  };

  return (
    <Modal onClickOutside={close} onPressEscape={close}>
      <Modal.Dialog style={{ maxWidth: 680, width: "100%" }}>
        <Modal.Header>
          <Modal.Heading3>Sauvegardes</Modal.Heading3>
          <IconButton
            type="button"
            onClick={close}
            aria-label="Fermer"
            style={{ marginLeft: "auto" }}
          >
            <Icon.X boxSize="16px" />
          </IconButton>
        </Modal.Header>
        <Modal.Body>
          <Text>
            Cartes, brouillard, tokens, notes, personnages et images. Les
            enregistrements audio des séances n'en font pas partie.
          </Text>
          {status ? (
            <Text>
              {status.isAutomatic
                ? "Une sauvegarde est faite chaque nuit ; les dix dernières sont gardées."
                : "La sauvegarde de nuit n'est pas activée sur ce serveur."}{" "}
              {status.hasCloud
                ? `Une copie part dans Nextcloud, dossier « ${status.cloudDirectory} ».`
                : "Aucune copie n'est envoyée ailleurs : téléchargez-les pour les garder à l'abri."}
            </Text>
          ) : null}
          {error ? <Alert role="alert">{error}</Alert> : null}
          {status?.cloudError ? (
            <Alert role="alert">{status.cloudError}</Alert>
          ) : null}
          <Actions>
            <PrimaryButton
              type="button"
              disabled={isBusy}
              onClick={() =>
                run("Sauvegarde…", () =>
                  request("/backups", { method: "POST" })
                )
              }
            >
              <Icon.Save boxSize="14px" />
              Sauvegarder maintenant
            </PrimaryButton>
            <SecondaryButton
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              Importer un fichier
            </SecondaryButton>
            <input
              ref={fileInputRef}
              type="file"
              accept=".gz,application/gzip"
              hidden
              onChange={(ev) => {
                const file = ev.target.files?.[0];
                ev.target.value = "";
                if (!file) return;
                run("Vérification du fichier…", () =>
                  request("/backups/import", { method: "POST", body: file })
                );
              }}
            />
            <span role="status">{task}</span>
          </Actions>
          <List>
            {status?.backups.length === 0 ? (
              <Text>Aucune sauvegarde pour l'instant.</Text>
            ) : null}
            {status?.backups.map((backup) => (
              <Row key={backup.name}>
                <RowText>
                  <strong>{formatDate(backup.createdAt)}</strong>
                  <span>
                    {KINDS[backup.kind]} · {formatSize(backup.size)}
                    {backup.isInCloud ? " · copiée dans Nextcloud" : ""}
                  </span>
                </RowText>
                <SecondaryButton
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    showDialog({
                      header: "Revenir à cette sauvegarde ?",
                      body: `La table reprendra son état du ${formatDate(
                        backup.createdAt
                      )}, pour vous et pour les joueurs, et sera coupée quelques secondes. L'état actuel est d'abord sauvegardé : vous pourrez y revenir.`,
                      confirmButtonText: "Restaurer",
                      onConfirm: () => restore(backup),
                    })
                  }
                >
                  Restaurer
                </SecondaryButton>
                <SecondaryButton
                  type="button"
                  disabled={isBusy}
                  onClick={() => download(backup)}
                >
                  Télécharger
                </SecondaryButton>
                <IconButton
                  type="button"
                  disabled={isBusy}
                  aria-label={`Supprimer la sauvegarde du ${formatDate(
                    backup.createdAt
                  )}`}
                  onClick={() =>
                    showDialog({
                      header: "Supprimer cette sauvegarde ?",
                      body: `La sauvegarde du ${formatDate(
                        backup.createdAt
                      )} sera effacée, sans retour possible.${
                        backup.isInCloud ? " Sa copie Nextcloud reste." : ""
                      }`,
                      confirmButtonText: "Supprimer",
                      onConfirm: () =>
                        run("Suppression…", () =>
                          request(`/backups/${backup.name}`, {
                            method: "DELETE",
                          })
                        ),
                    })
                  }
                >
                  <Icon.Trash boxSize="14px" />
                </IconButton>
              </Row>
            ))}
          </List>
          {dialogNode}
        </Modal.Body>
      </Modal.Dialog>
    </Modal>
  );
};

const Text = styled.p`
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.5;
  color: ${ds.colors.textSecondary};
`;

const Alert = styled(Text)`
  color: ${ds.colors.danger};
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 14px 0;
  font-size: 13px;
`;

const SecondaryButton = styled.button`
  ${controlBase}
  color: ${ds.colors.textPrimary};
  background: ${ds.colors.hover};

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const PrimaryButton = styled(SecondaryButton)`
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-weight: 600;

  &:hover:not(:disabled) {
    background: ${ds.colors.accentHover};
    color: ${ds.colors.onAccent};
  }
`;

const IconButton = styled.button`
  ${controlBase}
  width: 32px;
  padding: 0;
  justify-content: center;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const List = styled.div`
  max-height: min(380px, 45vh);
  overflow-y: auto;
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 0;
  border-top: 1px solid ${ds.colors.border};
`;

const RowText = styled.div`
  flex: 1;
  min-width: 200px;
  display: flex;
  flex-direction: column;
  font-size: 13px;
  line-height: 1.45;

  > strong {
    font-weight: 600;
    color: ${ds.colors.textPrimary};
  }

  > span {
    font-size: 12px;
    color: ${ds.colors.textMuted};
  }
`;
