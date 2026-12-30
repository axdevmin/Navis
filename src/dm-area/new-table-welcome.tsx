import * as React from "react";
import styled from "@emotion/styled/macro";
import * as Button from "../button";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { getCurrentTable } from "../table";
import { TableSettingsModal } from "../table-settings/table-settings-modal";

/**
 * Tant qu'aucune carte n'est ouverte, la barre du MJ et son menu n'existent
 * pas : les réglages de la table s'ouvrent d'ici.
 */
export const NewTableWelcome = (): React.ReactElement => {
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  return (
    <Container>
      <Title>{getCurrentTable()?.name ?? "Votre table"}</Title>
      <Text>
        Ajoutez une carte, ou choisissez-en une dans la liste, pour ouvrir
        l'écran du MJ. Les mots de passe, le wiki et le Nextcloud de la table
        sont dans ses réglages.
      </Text>
      <Button.Secondary type="button" onClick={() => setIsSettingsOpen(true)}>
        <Icon.Settings boxSize="16px" />
        <span>Réglages de la table</span>
      </Button.Secondary>
      {isSettingsOpen ? (
        <TableSettingsModal close={() => setIsSettingsOpen(false)} />
      ) : null}
    </Container>
  );
};

const Container = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding: 32px clamp(20px, 6vw, 72px);
`;

const Title = styled.h2`
  margin: 0 0 8px;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: ${ds.colors.textPrimary};
  overflow-wrap: anywhere;
`;

const Text = styled.p`
  max-width: 48ch;
  margin: 0 0 20px;
  font-size: 14px;
  line-height: 1.55;
  color: ${ds.colors.textSecondary};
`;
