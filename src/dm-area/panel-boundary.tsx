import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import { controlBase } from "../ui";
import { ErrorBoundary } from "../error-boundary";

/** À la place d'un panneau qui a échoué ; le reste de l'écran continue. */
export const PanelError = (props: {
  retry: () => void;
  close?: () => void;
}): React.ReactElement => (
  <Container role="alert">
    <strong>Ce panneau ne s'affiche pas</strong>
    <span>La carte et les joueurs ne sont pas touchés.</span>
    <Buttons>
      <ActionButton type="button" onClick={props.retry}>
        Réessayer
      </ActionButton>
      {props.close ? (
        <ActionButton type="button" onClick={props.close}>
          Fermer
        </ActionButton>
      ) : null}
    </Buttons>
  </Container>
);

/** Une panne dans un panneau ne doit pas emporter la séance avec elle. */
export const PanelBoundary: React.FC<{ close?: () => void }> = (props) => (
  <ErrorBoundary
    fallback={(retry) => <PanelError retry={retry} close={props.close} />}
  >
    {props.children}
  </ErrorBoundary>
);

const Container = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 20px 16px;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  line-height: 1.5;

  > strong {
    color: ${ds.colors.textPrimary};
    font-size: 14px;
    font-weight: 600;
  }
`;

const Buttons = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 8px;
`;

const ActionButton = styled.button`
  ${controlBase}
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
`;
