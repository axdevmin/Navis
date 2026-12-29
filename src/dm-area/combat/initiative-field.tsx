import * as React from "react";
import styled from "@emotion/styled/macro";
import { ds } from "../../design-system";

/** L'initiative d'un participant, ou d'un groupe ; « ? » : on l'attend. */
export const InitiativeField = (props: {
  participant: {
    readonly initiative: number;
    readonly isInitiativePending: boolean;
  };
  label: string;
  onChange: (initiative: number) => void;
}): React.ReactElement => {
  const { initiative, isInitiativePending } = props.participant;
  const shown = isInitiativePending ? "" : String(initiative);
  return (
    <InitiativeInput
      // change de valeur quand le serveur la change
      key={shown}
      defaultValue={shown}
      placeholder="?"
      inputMode="numeric"
      title={isInitiativePending ? "Initiative attendue" : "Initiative"}
      aria-label={`Initiative de ${props.label}`}
      onFocus={(ev) => ev.target.select()}
      onKeyDown={(ev) => {
        if (ev.key === "Enter") ev.currentTarget.blur();
      }}
      onBlur={(ev) => {
        const next = parseInt(ev.target.value, 10);
        if (Number.isNaN(next)) ev.target.value = shown;
        else if (String(next) !== shown) props.onChange(next);
      }}
    />
  );
};

const InitiativeInput = styled.input`
  flex-shrink: 0;
  width: 30px;
  height: 26px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: ${ds.radii.sm};
  outline: none;
  background: transparent;
  color: ${ds.colors.textSecondary};
  font-family: ${ds.font.sans};
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: center;

  &::placeholder {
    color: ${ds.colors.accent};
    font-weight: 600;
  }

  &:hover {
    background: ${ds.colors.hover};
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    background: ${ds.colors.surface};
    color: ${ds.colors.textPrimary};
  }
`;
