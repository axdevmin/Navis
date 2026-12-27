import { useQuery } from "relay-hooks";
import type { GraphQLTaggedNode, OperationType } from "relay-runtime";

/**
 * Pour les requêtes `@live`. Par défaut, relay-hooks se contente du résultat
 * encore en mémoire quand un écran se rouvre : il resterait figé, sans plus
 * rien recevoir du serveur.
 */
export const useLiveQuery = <T extends OperationType>(
  query: GraphQLTaggedNode,
  variables?: T["variables"]
) => useQuery<T>(query, variables, { fetchPolicy: "network-only" });
