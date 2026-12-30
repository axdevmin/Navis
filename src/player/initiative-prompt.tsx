import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "../design-system";
import * as Icon from "../feather-icons";
import { Stepper } from "../stepper";
import { useErrorToast } from "../hooks/use-error-toast";
import { usePersistedState } from "../hooks/use-persisted-state";
import { getTableKey } from "../table";
import { initiativePrompt_SetMutation } from "./__generated__/initiativePrompt_SetMutation.graphql";

const SetMutation = graphql`
  mutation initiativePrompt_SetMutation($input: CombatSetMyInitiativeInput!) {
    combatSetMyInitiative(input: $input) {
      updatedMap {
        id
      }
    }
  }
`;

const formatBonus = (bonus: number) => (bonus < 0 ? `−${-bonus}` : `+${bonus}`);

/** Le combat commence : le joueur lance le dé ici, ou donne son résultat. */
export const InitiativePrompt = (props: {
  mapId: string;
}): React.ReactElement => {
  const [setInitiative, { loading: isSending }] =
    useMutation<initiativePrompt_SetMutation>(SetMutation);
  const showError = useErrorToast();
  const [bonus, setBonus] = usePersistedState<number>(
    getTableKey("playerInitiativeBonus"),
    {
      encode: String,
      decode: (value) => parseInt(String(value), 10) || 0,
    }
  );
  const [total, setTotal] = React.useState("");
  const typed = parseInt(total, 10);
  const send = (initiative: number) => {
    setInitiative({
      variables: { input: { mapId: props.mapId, initiative } },
    }).catch(showError("Ton initiative n'est pas partie. Réessaie."));
  };

  return (
    <Form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!Number.isNaN(typed)) send(typed);
      }}
    >
      <h2 role="status">Le combat commence : ton initiative ?</h2>
      <div>
        <Stepper
          isLarge
          label="Bonus d'initiative"
          min={-10}
          max={20}
          value={bonus}
          onChange={setBonus}
          format={formatBonus}
        />
        <Roll
          type="button"
          disabled={isSending}
          onClick={() => send(1 + Math.floor(Math.random() * 20) + bonus)}
        >
          <Icon.Dice boxSize="18px" />
          Lancer 1d20 {formatBonus(bonus)}
        </Roll>
      </div>
      <div>
        <Total
          aria-label="Mon total"
          placeholder="Ou ton total, déjà lancé"
          inputMode="numeric"
          value={total}
          onChange={(ev) =>
            setTotal(ev.target.value.replace(/[^\d-]/g, "").slice(0, 3))
          }
        />
        <Send type="submit" disabled={isSending || Number.isNaN(typed)}>
          Valider
        </Send>
      </div>
    </Form>
  );
};

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-bottom: 1px solid ${ds.colors.border};

  > h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  > div {
    display: flex;
    gap: 8px;
  }

  @media (max-height: 500px) and (orientation: landscape) {
    padding: 10px;
    gap: 8px;

    > h2 {
      font-size: 14px;
    }

    > div {
      flex-wrap: wrap;
    }
  }
`;

const Roll = styled.button`
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 44px;
  padding: 0 12px;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.accent};
  color: ${ds.colors.onAccent};
  font-family: ${ds.font.sans};
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
  }
`;

const Total = styled.input`
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 12px;
  border: 1px solid ${ds.colors.borderStrong};
  border-radius: ${ds.radii.md};
  background: transparent;
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  /* en dessous, iOS zoome sur la page */
  font-size: 16px;

  &::placeholder {
    color: ${ds.colors.textSecondary};
    font-size: 14px;
  }

  &:focus {
    border-color: ${ds.colors.accentBorder};
    outline: none;
  }
`;

const Send = styled.button`
  height: 44px;
  padding: 0 16px;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.selected};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }
`;
