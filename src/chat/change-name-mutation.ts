import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import { changeNameMutation } from "./__generated__/changeNameMutation.graphql";
import { changeNameMutation_CharacterMutation } from "./__generated__/changeNameMutation_CharacterMutation.graphql";
import * as userSession from "./user-session";

const ChangeNameMutationDocument = graphql`
  mutation changeNameMutation($input: ChangeNameInput!) {
    changeName(input: $input) {
      me {
        id
        name
        characterName
      }
    }
  }
`;

const ChangeCharacterMutationDocument = graphql`
  mutation changeNameMutation_CharacterMutation($characterName: String) {
    changeCharacter(characterName: $characterName) {
      me {
        id
        name
        characterName
      }
    }
  }
`;

export const useChangeCharacterMutation = () => {
  const [mutate] = useMutation<changeNameMutation_CharacterMutation>(
    ChangeCharacterMutationDocument
  );

  return React.useCallback(
    (characterName: string | null) => {
      mutate({ variables: { characterName } });
    },
    [mutate]
  );
};

export const useChangeNameMutation = () => {
  const [mutate] = useMutation<changeNameMutation>(ChangeNameMutationDocument);

  const changeName = React.useCallback(
    ({ name }: { name: string }) => {
      mutate({
        variables: {
          input: { name },
        },
        onCompleted: (result) => {
          userSession.saveUser(result.changeName.me);
        },
      });
    },
    [mutate]
  );

  return changeName;
};
