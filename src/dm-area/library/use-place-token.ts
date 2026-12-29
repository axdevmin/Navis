import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import type { TokenType } from "../../map-typings";
import type {
  usePlaceToken_AddToMapMutation,
  usePlaceToken_AddToMapMutationVariables,
} from "./__generated__/usePlaceToken_AddToMapMutation.graphql";

const AddToMapMutation = graphql`
  mutation usePlaceToken_AddToMapMutation($input: MapTokenAddManyInput!) {
    mapTokenAddMany(input: $input)
  }
`;

type NewToken =
  usePlaceToken_AddToMapMutationVariables["input"]["tokens"][number];

/** Ce qui change d'un token à l'autre ; il arrive caché aux joueurs. */
type PlacedToken = {
  label: string;
  color: string;
  imageUrl: string | null;
  tokenType: TokenType;
  copies?: number;
  lightType?: string | null;
  lightRadius?: number | null;
};

/** Pose un token au milieu de ce que le MJ voit de la carte. */
export const usePlaceToken = (props: {
  mapId: string;
  /** Où le poser (coordonnées image). */
  getDropPoint: () => [number, number];
}): ((token: PlacedToken) => Promise<unknown>) => {
  const [addToMap] =
    useMutation<usePlaceToken_AddToMapMutation>(AddToMapMutation);
  const propsRef = React.useRef(props);
  React.useEffect(() => {
    propsRef.current = props;
  });
  return React.useCallback(
    (placed: PlacedToken) => {
      const { mapId, getDropPoint } = propsRef.current;
      const [x, y] = getDropPoint();
      const token: NewToken = {
        ...placed,
        x,
        y,
        rotation: 0,
        isVisibleForPlayers: false,
        isMovableByPlayers: false,
        isLocked: false,
        isAlive: true,
      };
      return addToMap({ variables: { input: { mapId, tokens: [token] } } });
    },
    [addToMap]
  );
};
