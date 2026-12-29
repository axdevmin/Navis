import type { CombatFaction, TokenType } from "../../map-typings";

export const LIBRARY_CHARACTER_DRAG_TYPE =
  "application/navis-library-character";

export type LibraryCharacterDragPayload = {
  label: string;
  faction: CombatFaction;
  color: string;
  imageUrl: string | null;
  /** Autant d'exemplaires numérotés. */
  copies?: number;
};

/** Un ennemi n'est pas un héros : ses points de vie restent secrets. */
export const getLibraryTokenType = (faction: string): TokenType =>
  faction === "enemy" ? "creature" : "character";
