import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useThree } from "react-three-fiber";
import { useSubscription } from "relay-hooks";
import { DiceRollEventData, DiceRollItem } from "./dice/dice-roll-item";
import type { diceRollRenderer_DiceRollSubscription } from "./__generated__/diceRollRenderer_DiceRollSubscription.graphql";

const DiceRollSubscription = graphql`
  subscription diceRollRenderer_DiceRollSubscription($mapId: ID!) {
    diceRoll(mapId: $mapId) {
      id
      diceType
      result
    }
  }
`;

type Roll = DiceRollEventData & { place: number; slot: [number, number] };

/** Première place libre, pour que deux lancers ne se superposent pas. */
const getFreePlace = (rolls: Roll[]) => {
  let place = 0;
  while (rolls.some((roll) => roll.place === place)) place++;
  return place;
};

const SLOT_STEP = 2.1;
const ORDER = [0, 1, -1];

/**
 * Le premier lancer au centre, les suivants autour : côte à côte sur un écran
 * large, les uns au-dessus des autres sur un téléphone tenu droit.
 */
const getSlot = (place: number, isPortrait: boolean): [number, number] =>
  isPortrait
    ? [0, ORDER[place % 3] * SLOT_STEP]
    : [ORDER[place % 3] * 2.3, ORDER[Math.floor(place / 3) % 3] * SLOT_STEP];

export const DiceRollRenderer = ({
  mapId,
}: {
  mapId: string;
}): React.ReactElement => {
  const [rolls, setRolls] = React.useState<Roll[]>([]);
  const { size } = useThree();
  const sizeRef = React.useRef(size);
  sizeRef.current = size;

  useSubscription<diceRollRenderer_DiceRollSubscription>(
    React.useMemo(
      () => ({
        subscription: DiceRollSubscription,
        variables: { mapId },
        onNext: (data) => {
          const roll = data?.diceRoll;
          if (roll) {
            setRolls((rolls) => {
              const place = getFreePlace(rolls);
              const { width, height } = sizeRef.current;
              const slot = getSlot(place, width < height);
              return [...rolls, { ...roll, place, slot }];
            });
          }
        },
      }),
      [mapId]
    )
  );

  return (
    <>
      {rolls.map((roll) => (
        <DiceRollItem
          key={roll.id}
          event={roll}
          slot={roll.slot}
          onRemove={() =>
            setRolls((rolls) => rolls.filter((other) => other.id !== roll.id))
          }
        />
      ))}
    </>
  );
};
