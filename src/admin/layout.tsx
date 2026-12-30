import * as React from "react";
import styled from "@emotion/styled/macro";
import { VersionTag } from "../brand/version-tag";
import { Wordmark } from "../brand/wordmark";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { buildUrl } from "../public-url";
import { controlBase } from "../ui";

export const LoginForm = styled.form`
  max-width: 380px;

  button {
    width: 100%;
    margin-top: 16px;
  }
`;

export const LoginError = styled.p`
  margin: 10px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: #f87171;
`;

export const NARROW = "@media (max-width: 760px)";

export const Page = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: ${ds.colors.bg};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
`;

const TopBar = styled.header`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 16px;
  min-height: 56px;
  padding: 0 16px 0 20px;
  border-bottom: 1px solid ${ds.colors.border};
  background: ${ds.colors.surface};

  > a:first-of-type {
    display: flex;
    align-items: center;
    gap: 10px;
    color: inherit;
    text-decoration: none;
  }
`;

const TopTitle = styled.h1`
  margin: 0 auto 0 0;
  font-size: 14px;
  font-weight: 500;
  color: ${ds.colors.textSecondary};
`;

export const focusRing = `
  &:focus-visible {
    outline: 2px solid ${ds.colors.accent};
    outline-offset: -2px;
  }
`;

/** Sur un téléphone, il ne reste que les icônes. */
const topControl = `
  ${controlBase}
  ${focusRing}
  height: 40px;
  text-decoration: none;

  ${NARROW} {
    justify-content: center;
    min-width: 40px;

    > span {
      display: none;
    }
  }
`;

const TopButton = styled.button`
  ${topControl}
`;

const TopLink = styled.a`
  ${topControl}
`;

export const Main = styled.main`
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;

  /* une ligne de réglage trop longue ne se lit plus */
  [role="tabpanel"] > *,
  [role="tabpanel"] > form > * {
    max-width: 720px;
  }
`;

export const Heading = styled.h2`
  margin: 0 0 10px;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  text-wrap: balance;
  overflow-wrap: anywhere;
`;

export const TableHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  padding: 18px 20px 12px;

  > h2 {
    margin: 0;
  }
`;

export const HeaderLink = styled.a`
  ${controlBase}
  text-decoration: none;
  ${focusRing}
`;

/** Le haut des pages d'administration : l'accueil et la sortie. */
export const AdminTopBar = (props: {
  title: string;
  onLogOut: () => void;
}): React.ReactElement => (
  <TopBar>
    <a href={buildUrl("/")} aria-label="Accueil de Navis">
      <Wordmark height={26} />
      <VersionTag />
    </a>
    <TopTitle>{props.title}</TopTitle>
    <TopLink href={buildUrl("/")} title="Changer de table">
      <Icon.Compass boxSize="16px" />
      <span>Changer de table</span>
    </TopLink>
    <TopButton type="button" onClick={props.onLogOut} title="Se déconnecter">
      <Icon.LogOut boxSize="16px" />
      <span>Se déconnecter</span>
    </TopButton>
  </TopBar>
);
