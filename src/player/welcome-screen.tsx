import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { useRandomBackground } from "../hooks/use-random-background";
import { Container } from "../background-image-container";
import { enterFullscreen, ViewMode } from "./view-mode";

/** Fond d'image commun aux écrans qui précèdent la carte. */
export const WelcomeBackground: React.FC<{}> = ({ children }) => (
  <Container
    bgImage={useRandomBackground()}
    style={{ width: "100%", height: "100%", overflowY: "auto" }}
  >
    <Content>{children}</Content>
  </Container>
);

const Content = styled.div`
  width: 100%;
  max-width: 760px;
  margin: auto;
  padding: 32px 20px;
  font-family: ${ds.font.sans};
  color: ${ds.colors.textPrimary};
`;

export const Brand = styled.div`
  margin-bottom: 28px;
  font-family: ${ds.font.brand};
  font-size: 34px;
  line-height: 1;
  color: ${ds.colors.accent};
`;

export const Title = styled.h1`
  margin: 0 0 24px;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
`;

const Choices = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
`;

const Choice = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 190px;
  padding: 22px;
  border-radius: ${ds.radii.lg};
  border: 1px solid ${ds.colors.borderStrong};
  background: ${ds.colors.glass};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  text-align: left;
  cursor: pointer;
  transition: border-color ${ds.transitions.base},
    background ${ds.transitions.base};

  &:hover,
  &:focus-visible {
    border-color: ${ds.colors.accent};
    background: ${ds.colors.surfaceHover};
  }

  svg {
    color: ${ds.colors.accent};
  }

  strong {
    margin-top: auto;
    padding-top: 24px;
    font-size: 19px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  span {
    margin-top: 6px;
    font-size: 14px;
    line-height: 1.5;
    color: ${ds.colors.textSecondary};
  }
`;

const Footnote = styled.p`
  margin: 20px 0 0;
  font-size: 13px;
  color: ${ds.colors.textSecondary};

  a {
    color: ${ds.colors.textPrimary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`;

/** Première question posée à un appareil : montrer le plateau, ou jouer ? */
export const WelcomeScreen = (props: {
  onChoose: (mode: ViewMode) => void;
}): React.ReactElement => (
  <div style={{ height: "100vh" }}>
    <WelcomeBackground>
      <Brand>Navis</Brand>
      <Title>Que fait cet écran ?</Title>
      <Choices>
        <Choice
          type="button"
          onClick={() => {
            enterFullscreen();
            props.onChoose("board");
          }}
        >
          <Icon.Map boxSize="30px" />
          <strong>Afficher le plateau</strong>
          <span>
            Pour l'écran projeté sur la table. En plein écran, avec la carte et
            rien d'autre.
          </span>
        </Choice>
        <Choice type="button" onClick={() => props.onChoose("player")}>
          <Icon.Users boxSize="30px" />
          <strong>Rejoindre en tant que joueur</strong>
          <span>
            Pour jouer à distance ou depuis son téléphone, avec son personnage,
            les dés et le chat.
          </span>
        </Choice>
      </Choices>
      <Footnote>
        Cet appareil s'en souviendra. Vous êtes le MJ ?{" "}
        <a href="/mj">Ouvrir l'écran du MJ</a>
      </Footnote>
    </WelcomeBackground>
  </div>
);
