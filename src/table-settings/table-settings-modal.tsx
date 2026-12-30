import * as React from "react";
import styled from "@emotion/styled/macro";
import { requestApi } from "../api";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { useAccessToken } from "../hooks/use-access-token";
import { Modal } from "../modal";
import { getCurrentTable, setCurrentTable } from "../table";
import { renewAccess } from "../table-access";
import { controlBase } from "../ui";
import { Notice, Paragraph } from "./fields";
import { TableSettings } from "./table-settings";
import type { SettingsRequest, TableSettingsData } from "./types";

/** Le MJ règle sa table : accès, wiki, nuage. */
export const TableSettingsModal = (props: {
  close: () => void;
}): React.ReactElement => {
  const token = useAccessToken();
  const [data, setData] = React.useState<TableSettingsData | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const request = React.useCallback<SettingsRequest>(
    (path, options) =>
      requestApi(`/table/settings${path}`, { ...options, token }),
    [token]
  );
  const isLoaded = data !== null;
  React.useEffect(() => {
    if (isLoaded) return;
    request("").then(setData, (err: Error) => setError(err.message));
  }, [request, isLoaded]);

  return (
    <Modal onClickOutside={props.close} onPressEscape={props.close}>
      <Dialog>
        <Modal.Header style={{ flexShrink: 0 }}>
          <Modal.Heading3>Réglages de la table</Modal.Heading3>
          <Close type="button" onClick={props.close} aria-label="Fermer">
            <Icon.X boxSize="16px" />
          </Close>
        </Modal.Header>
        {data ? (
          <TableSettings
            data={data}
            request={request}
            onChange={(next) => {
              setData(next);
              // le nom de la table et celui du MJ s'affichent un peu partout
              const { name, gameMaster, description } = next;
              setCurrentTable({
                ...getCurrentTable()!,
                name,
                gameMaster,
                description,
              });
            }}
            isAdmin={false}
            changeOwnPassword={renewAccess}
          />
        ) : (
          <div style={{ padding: 20 }}>
            {error ? (
              <Notice tone="danger">{error}</Notice>
            ) : (
              <Paragraph>Chargement…</Paragraph>
            )}
          </div>
        )}
      </Dialog>
    </Modal>
  );
};

/** Pas `Modal.Dialog` : c'est un formulaire, et chaque onglet a les siens. */
const Dialog = ({ children }: { children: React.ReactNode }) => (
  <Box
    role="dialog"
    aria-modal="true"
    aria-label="Réglages de la table"
    onClick={(ev) => ev.stopPropagation()}
  >
    {children}
  </Box>
);

const Box = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  /* fixe : passer d'un onglet à l'autre ne fait pas sauter la fenêtre */
  height: min(720px, calc(100% - 32px));
  margin: 0 8px;
  overflow: hidden;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: 14px;
  background: ${ds.colors.surface};
  box-shadow: ${ds.shadows.lg};
  font-family: ${ds.font.sans};
  text-align: left;
`;

const Close = styled.button`
  ${controlBase}
  width: 32px;
  margin-left: auto;
  padding: 0;
  justify-content: center;
`;
