import * as React from "react";
import { useApiRequest } from "../../hooks/use-api-request";

export type Loadable<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; data: T };

/** Appelle une route du wiki sur le serveur Navis. */
export const useWikiRequest = () => {
  const request = useApiRequest();
  return React.useCallback(
    <T>(path: string, init?: RequestInit) =>
      request<T>(`/outline${path}`, init),
    [request]
  );
};

/** Un serveur plus ancien ou un proxy peut répondre tout autre chose. */
const UNEXPECTED_ANSWER = "Le wiki a envoyé une réponse inattendue.";

export const isWikiSearch = (data: unknown): boolean =>
  Array.isArray((data as { results?: unknown } | null)?.results);

/**
 * Charge `path` (`null` : rien à charger), en ignorant la réponse si on a demandé autre chose depuis.
 * Changer `revision` recharge sans repasser par l'état « loading ».
 */
export const useWiki = <T>(
  path: string | null,
  {
    delay = 0,
    revision = 0,
    isValid,
  }: {
    delay?: number;
    revision?: number;
    /** À définir hors du composant : en changer recharge. */
    isValid?: (data: unknown) => boolean;
  } = {}
): Loadable<T> => {
  const request = useWikiRequest();
  const [state, setState] = React.useState<Loadable<T>>({ status: "loading" });
  const loadedPathRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    if (loadedPathRef.current !== path) setState({ status: "loading" });
    loadedPathRef.current = path;
    if (path === null) return;
    const timer = setTimeout(() => {
      request<T>(path, { signal: controller.signal }).then(
        (data) => {
          if (controller.signal.aborted) return;
          setState(
            isValid && !isValid(data)
              ? { status: "error", message: UNEXPECTED_ANSWER }
              : { status: "done", data }
          );
        },
        (err: Error) => {
          if (!controller.signal.aborted) {
            setState({ status: "error", message: err.message });
          }
        }
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, delay, revision, isValid, request]);

  return state;
};
