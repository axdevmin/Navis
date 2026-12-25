import * as React from "react";
import { buildApiUrl } from "../public-url";
import { useAccessToken } from "./use-access-token";

/** Appelle une route `/api` de Navis et rend `data`, ou lève son message. */
export const useApiRequest = () => {
  const token = useAccessToken();
  return React.useCallback(
    async <T>(path: string, init?: RequestInit): Promise<T> => {
      const response = await fetch(buildApiUrl(path), {
        ...init,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }).catch((err) => {
        if (init?.signal?.aborted) throw err;
        throw new Error("Navis ne répond pas.");
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body === null) {
        throw new Error(body?.error?.message ?? "Une erreur est survenue.");
      }
      return body.data;
    },
    [token]
  );
};
