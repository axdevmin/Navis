import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import type { useShareTextAction_shareTextMutation } from "./__generated__/useShareTextAction_shareTextMutation.graphql";

const ShareTextMutation = graphql`
  mutation useShareTextAction_shareTextMutation($input: ShareTextInput) {
    shareText(input: $input)
  }
`;

/** Projette un texte aux joueurs, ou le retire avec `null`. */
export const useShareTextAction = () => {
  const [mutate] =
    useMutation<useShareTextAction_shareTextMutation>(ShareTextMutation);

  return (input: { title: string; content: string } | null) =>
    mutate({ variables: { input } });
};
