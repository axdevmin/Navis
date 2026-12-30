import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import * as Icon from "./feather-icons";
import { buildUrl } from "./public-url";
import { controlBase } from "./ui";

export const goToTables = () => {
  window.location.href = buildUrl("/");
};

/**
 * Les deux façons de sortir, au bas des écrans qui n'ont pas de menu : choisir
 * une autre table, ou faire oublier celle-ci à l'appareil.
 */
export const TableExits = (props: {
  /** Absent tant que personne n'est connecté. */
  onLogout?: () => void;
  className?: string;
}): React.ReactElement => (
  <Exits className={props.className}>
    <a href={buildUrl("/")}>
      <Icon.Compass boxSize="16px" />
      Changer de table
    </a>
    {props.onLogout ? (
      <button type="button" onClick={props.onLogout}>
        <Icon.LogOut boxSize="16px" />
        Se déconnecter
      </button>
    ) : null}
  </Exits>
);

const Exits = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 20px -10px 0;

  > a,
  > button {
    ${controlBase}
    height: 40px;
    font-size: 14px;
    text-decoration: none;

    &:focus-visible {
      outline: 2px solid ${ds.colors.accent};
      outline-offset: -2px;
    }
  }
`;
