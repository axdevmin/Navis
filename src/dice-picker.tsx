import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import styled from "@emotion/styled/macro";
import { ds } from "./design-system";
import { dicePicker_RollDiceMutation } from "./__generated__/dicePicker_RollDiceMutation.graphql";

const RollDiceMutation = graphql`
  mutation dicePicker_RollDiceMutation($input: RollDiceInput!) {
    rollDice(input: $input)
  }
`;

export const DICE_TYPES = [
  "d4",
  "d6",
  "d8",
  "d10",
  "d12",
  "d20",
  "d100",
] as const;

/** Lance un dé en 3D, que tous les écrans de la carte voient. */
export const useRollDice = (mapId: string) => {
  const [mutate] = useMutation<dicePicker_RollDiceMutation>(RollDiceMutation);
  return React.useCallback(
    (diceType: string) => {
      mutate({ variables: { input: { mapId, diceType } } });
    },
    [mutate, mapId]
  );
};

const DiceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 8px;
`;

const Die = styled.button`
  min-width: 52px;
  height: 44px;
  border: none;
  border-radius: ${ds.radii.md};
  background: ${ds.colors.hover};
  color: ${ds.colors.textPrimary};
  font-family: ${ds.font.sans};
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${ds.colors.selected};
  }
`;

export const DicePicker = (props: {
  mapId: string;
  onRoll?: () => void;
}): React.ReactElement => {
  const rollDice = useRollDice(props.mapId);
  return (
    <DiceGrid>
      {DICE_TYPES.map((diceType) => (
        <Die
          key={diceType}
          type="button"
          onClick={() => {
            rollDice(diceType);
            props.onRoll?.();
          }}
        >
          {diceType}
        </Die>
      ))}
    </DiceGrid>
  );
};
