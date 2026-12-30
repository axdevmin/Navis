import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { getCurrentTable } from "../table";
import { goToTables } from "../table-exits";
import { TableSettingsModal } from "../table-settings/table-settings-modal";
import { controlBase } from "../ui";
import { MenuItem, MenuSeparator, MoreMenu } from "./more-menu";

/** La table où l'on est ; un clic pour la régler ou la quitter. */
export const TableMenu = (props: {
  onLogout: () => void;
}): React.ReactElement => {
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  // relu à la fermeture des réglages, où l'on peut la renommer
  const table = getCurrentTable();
  const name = table?.name ?? "";

  return (
    <>
      <MoreMenu
        label={`Table : ${name}. La régler ou la quitter`}
        renderTrigger={(triggerProps) => (
          <TableButton {...triggerProps}>
            <Icon.Users boxSize="15px" />
            <TableName>{name}</TableName>
            <Icon.ChevronDown boxSize="14px" />
          </TableButton>
        )}
      >
        {(close) => {
          const choose = (run: () => void) => () => {
            close();
            run();
          };
          return (
            <div role="menu" aria-label="Table">
              <Heading>
                <strong>{name}</strong>
                {table?.gameMaster ? `Menée par ${table.gameMaster}` : null}
              </Heading>
              <MenuItem icon={<Icon.Compass />} onClick={choose(goToTables)}>
                Revenir aux tables
              </MenuItem>
              <MenuItem
                icon={<Icon.Settings />}
                onClick={choose(() => setIsSettingsOpen(true))}
              >
                Réglages de la table
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                icon={<Icon.LogOut />}
                isDanger
                onClick={choose(props.onLogout)}
              >
                Se déconnecter
              </MenuItem>
            </div>
          );
        }}
      </MoreMenu>
      {isSettingsOpen ? (
        <TableSettingsModal close={() => setIsSettingsOpen(false)} />
      ) : null}
    </>
  );
};

const TableButton = styled.button`
  ${controlBase}
  && {
    flex-shrink: 1;
  }
  min-width: 0;
  gap: 8px;
  height: 36px;
  padding: 0 8px 0 10px;
  border: 1px solid ${ds.colors.border};
  color: ${ds.colors.textPrimary};
  font-weight: 600;

  &:hover {
    border-color: ${ds.colors.borderStrong};
  }

  &[aria-expanded="true"] {
    background: ${ds.colors.selected};
  }

  > svg {
    flex-shrink: 0;
    color: ${ds.colors.textSecondary};
  }

  /* à l'étroit, son nom se lit dans le menu */
  @media (max-width: 900px) {
    justify-content: center;
    width: 34px;
    min-width: 34px;
    padding: 0;

    > svg:last-of-type {
      display: none;
    }
  }

  @media (max-width: 380px) {
    width: 30px;
    min-width: 30px;
  }
`;

const TableName = styled.span`
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (max-width: 900px) {
    display: none;
  }
`;

const Heading = styled.div`
  max-width: 280px;
  margin-bottom: 5px;
  padding: 7px 10px 10px;
  border-bottom: 1px solid ${ds.colors.border};
  color: ${ds.colors.textSecondary};
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;

  > strong {
    display: block;
    color: ${ds.colors.textPrimary};
    font-size: 14px;
    font-weight: 600;
  }
`;
