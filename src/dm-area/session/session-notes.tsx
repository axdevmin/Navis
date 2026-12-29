import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useMutation } from "relay-hooks";
import { useLiveQuery } from "../../hooks/use-live-query";
import { NotesEditor } from "../map-notes";
import { sessionNotes_SessionQuery } from "./__generated__/sessionNotes_SessionQuery.graphql";
import { sessionNotes_UpdateMutation } from "./__generated__/sessionNotes_UpdateMutation.graphql";

const SessionQuery = graphql`
  query sessionNotes_SessionQuery @live {
    currentSession {
      id
      title
      notes
      playedMapIds
    }
  }
`;

const UpdateMutation = graphql`
  mutation sessionNotes_UpdateMutation($input: SessionUpdateInput!) {
    sessionUpdate(input: $input) {
      id
      title
      notes
    }
  }
`;

/** La séance en cours, et de quoi en changer le titre ou les notes. */
export const useCurrentSession = () => {
  const { data } = useLiveQuery<sessionNotes_SessionQuery>(SessionQuery);
  const [mutate] = useMutation<sessionNotes_UpdateMutation>(UpdateMutation);
  const update = React.useCallback(
    (input: { title?: string; notes?: string }) =>
      mutate({ variables: { input } }),
    [mutate]
  );
  return { session: data?.currentSession ?? null, update };
};

/** Notes de la séance : les mêmes quelle que soit la carte ouverte. */
export const SessionNotes = (props: {
  autoFocus?: boolean;
}): React.ReactElement | null => {
  const { session, update } = useCurrentSession();
  if (!session) return null;
  return (
    <NotesEditor
      // la séance suivante commence avec une page blanche
      key={session.id}
      text={session.notes}
      save={(notes) => update({ notes })}
      autoFocus={props.autoFocus}
      placeholder="Ce qui vaut pour toute la séance : fils de l'intrigue, noms à retenir, ce que les joueurs ont décidé…"
    />
  );
};
