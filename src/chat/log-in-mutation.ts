import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import { logInMutation } from "./__generated__/logInMutation.graphql";
import { useGetIsMounted } from "../hooks/use-get-is-mounted";
import { nameGameMaster } from "../game-master";
import { getCurrentTable } from "../table";
import * as userSession from "./user-session";

const LogInMutationDocument = graphql`
  mutation logInMutation($input: LogInInput) {
    logIn(input: $input) {
      user {
        id
        name
        characterName
      }
    }
  }
`;

/**
 * This mutation is used for logging in into the chat
 * In The future we can use a password/secret instead of the id/login for authentication.
 * The session is stored in the local storage.
 */
export const useLogInMutation = (
  isGameMaster: boolean
): [boolean, () => Promise<void>] => {
  const [mutation] = useMutation<logInMutation>(LogInMutationDocument);
  const [isLoggedIn, setIsLoggedIn] = React.useState(false);
  const getIsMounted = useGetIsMounted();

  const logIn = React.useCallback(() => {
    const saved = userSession.getUser() ?? {
      id: userSession.createUserId(),
      name: "MJ",
    };
    // le MJ prend le nom que donnent les réglages de sa table
    const input =
      isGameMaster && getCurrentTable()?.gameMaster
        ? { ...saved, name: nameGameMaster() }
        : saved;

    return new Promise<void>((resolve, reject) => {
      mutation({
        variables: {
          input,
        },
        onError: () => reject(),
        onCompleted: (result) => {
          userSession.saveUser(result.logIn.user);
          if (getIsMounted()) {
            setIsLoggedIn(true);
          }
          resolve();
        },
      });
    });
  }, [mutation, isGameMaster]);

  return [isLoggedIn, logIn];
};
