import * as React from "react";
import styled from "@emotion/styled/macro";
import { Emblem } from "./brand/emblem";
import { NeedleState } from "./brand/use-needle";
import { ds } from "./design-system";
import { getTableSlug } from "./public-url";
import { TableExits } from "./table-exits";

/**
 * Centre de l'emblème pendant un chargement, et point d'où s'ouvre la carte.
 * Même place et même taille dans index.html, qui s'affiche avant lui.
 */
export const EMBLEM_TOP = "46%";
export const EMBLEM_SIZE = "clamp(140px, 26vmin, 240px)";

const Screen = styled.div`
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: ${ds.colors.bg};
  font-family: ${ds.font.sans};
  text-align: center;
`;

const Center = styled.div`
  position: absolute;
  top: ${EMBLEM_TOP};
  left: 50%;
  transform: translate(-50%, -50%);
`;

const Message = styled.div`
  position: absolute;
  top: calc(${EMBLEM_TOP} + ${EMBLEM_SIZE} / 2 + clamp(20px, 4vmin, 40px));
  left: 24px;
  right: 24px;
  font-size: 18px;
  font-weight: 500;
  color: ${ds.colors.textSecondary};

  strong {
    display: block;
    margin-bottom: 8px;
    font-size: 22px;
    font-weight: 600;
    color: ${ds.colors.textPrimary};
  }
`;

/** Tout chargement : l'aiguille cherche le nord, sans image à attendre. */
export const SplashScreen: React.FC<{
  text?: string;
  needle?: NeedleState;
}> = ({ text = "Connexion à la table", needle = "search" }) => (
  <Screen>
    <Center>
      <Emblem size={EMBLEM_SIZE} needle={needle} />
    </Center>
    <Message role="status">{text}</Message>
  </Screen>
);

const LostExits = styled(TableExits)`
  justify-content: center;
`;

/** Le serveur ne répond pas, et rien n'est encore affiché. */
export const ConnectionLostScreen: React.FC<{}> = () => (
  <Screen>
    <Center>
      <Emblem size={EMBLEM_SIZE} needle="lost" tone="muted" />
    </Center>
    <Message role="status">
      <strong>Connexion perdue</strong>
      Nouvel essai en cours, la partie reprendra toute seule.
      {getTableSlug() === null ? null : <LostExits />}
    </Message>
  </Screen>
);
