import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import { getServerMessage } from "../../server-message";
import { useErrorToast } from "../../hooks/use-error-toast";
import {
  SoundChangeInput,
  useSoundChange_Mutation,
} from "./__generated__/useSoundChange_Mutation.graphql";

const Mutation = graphql`
  mutation useSoundChange_Mutation($input: SoundChangeInput!) {
    soundChange(input: $input)
  }
`;

/** Agir sur ce qui se joue à la table. */
export const useSoundChange = () => {
  const [mutate] = useMutation<useSoundChange_Mutation>(Mutation);
  const showError = useErrorToast();
  return React.useCallback(
    (input: SoundChangeInput): Promise<unknown> =>
      mutate({ variables: { input } }).catch((error) =>
        showError(getServerMessage(error, "Le son n'a pas pu être changé."))(
          error
        )
      ),
    [mutate, showError]
  );
};
