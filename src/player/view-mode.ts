import { usePersistedState } from "../hooks/use-persisted-state";
import { getTableKey } from "../table";

/**
 * Ce que fait cet appareil côté joueurs. « board » : il montre le plateau,
 * projeté sur la table avec de vrais pions posés dessus. « player » : quelqu'un
 * joue depuis cet appareil. Retenu, pour ne poser la question qu'une fois.
 */
export type ViewMode = "board" | "player";

/** Vrai plein écran, si le navigateur le permet. À appeler depuis un geste. */
export const enterFullscreen = () => {
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  document.documentElement.requestFullscreen().catch(console.error);
};

export const useViewMode = () =>
  usePersistedState<ViewMode | null>(getTableKey("navis.viewMode"), {
    encode: (value) => value ?? "",
    decode: (value) => (value === "board" || value === "player" ? value : null),
  });
