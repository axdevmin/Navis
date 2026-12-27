import { usePersistedState } from "../hooks/use-persisted-state";

/**
 * Ce que fait cet appareil côté joueurs. « board » : il montre le plateau,
 * projeté sur la table avec de vrais pions posés dessus. « player » : quelqu'un
 * joue depuis cet appareil. Retenu, pour ne poser la question qu'une fois.
 */
export type ViewMode = "board" | "player";

export const useViewMode = () =>
  usePersistedState<ViewMode | null>("navis.viewMode", {
    encode: (value) => value ?? "",
    decode: (value) => (value === "board" || value === "player" ? value : null),
  });
