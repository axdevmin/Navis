import * as React from "react";

/** Laissé au serveur pour renvoyer ce qu'il a finalement gardé. */
const SETTLE_MS = 2000;

/**
 * La dernière valeur demandée tient lieu de valeur enregistrée tant que le
 * serveur ne l'a pas renvoyée. Sans cela, sur un réseau lent, une seconde
 * modification repartirait de l'ancienne valeur et effacerait la première.
 *
 * `scope` : ce que la valeur décrit (une carte…) ; en changer l'oublie.
 */
export const useOptimisticValue = <T>(
  saved: T,
  toKey: (value: T) => string,
  scope: string
): [T, (value: T, request: Promise<unknown>) => Promise<void>] => {
  const [pending, setPending] = React.useState<{
    value: T;
    scope: string;
  } | null>(null);
  const isPending = pending !== null && pending.scope === scope;

  const savedKey = toKey(saved);
  const pendingKey = isPending ? toKey(pending!.value) : null;
  React.useEffect(() => {
    if (pendingKey === savedKey) setPending(null);
  }, [pendingKey, savedKey]);

  const save = React.useCallback(
    async (value: T, request: Promise<unknown>) => {
      const own = { value, scope };
      const forget = () =>
        setPending((current) => (current === own ? null : current));
      setPending(own);
      try {
        await request;
        // le serveur a pu garder autre chose : il a alors le dernier mot
        window.setTimeout(forget, SETTLE_MS);
      } catch (error) {
        forget();
        throw error;
      }
    },
    [scope]
  );

  return [isPending ? pending!.value : saved, save];
};
