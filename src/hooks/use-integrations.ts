import graphql from "babel-plugin-relay/macro";
import { useLiveQuery } from "./use-live-query";
import { useIntegrations_Query } from "./__generated__/useIntegrations_Query.graphql";

const Query = graphql`
  query useIntegrations_Query @live {
    tableIntegrations {
      hasWiki
      hasCloud
    }
  }
`;

const NONE = { hasWiki: false, hasCloud: false };

/**
 * Les services reliés à cette table. Ce qui dépend d'un service absent ne
 * s'affiche pas, et apparaît dès qu'on le relie dans les réglages.
 */
export const useIntegrations = (): { hasWiki: boolean; hasCloud: boolean } =>
  useLiveQuery<useIntegrations_Query>(Query).data?.tableIntegrations ?? NONE;
