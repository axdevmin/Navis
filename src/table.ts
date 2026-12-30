/** Ce que tout visiteur peut savoir d'une table. */
export type TableInfo = {
  id: string;
  slug: string;
  name: string;
  gameMaster: string;
  description: string;
  /** La table d'avant les tables : elle reprend ce que l'appareil a retenu. */
  isDefault: boolean;
  isPlaying: boolean;
  lastPlayedAt: number | null;
};

let current: TableInfo | null = null;

export const setCurrentTable = (table: TableInfo) => {
  current = table;
};
export const getCurrentTable = () => current;

const getKey = (table: TableInfo, name: string) => `table.${table.id}.${name}`;

/** L'accès de MJ que cet appareil a gardé pour cette table ; vide sinon. */
export const getGameMasterToken = (table: TableInfo) =>
  window.localStorage.getItem(getKey(table, "dmToken")) ?? "";
export const setGameMasterToken = (table: TableInfo, token: string) =>
  window.localStorage.setItem(getKey(table, "dmToken"), token);

/**
 * Nom sous lequel l'appareil retient ce qui n'a de sens qu'à cette table : son
 * accès, le personnage joué, la dernière carte ouverte. Les réglages de
 * l'appareil (volumes, micro, graphismes) gardent un nom commun.
 */
export const getTableKey = (name: string) =>
  current === null ? name : getKey(current, name);

const LEGACY_KEYS = [
  "loadedMapId",
  "user",
  "user.dm",
  "chat.history",
  "peristedDiceNotes",
  "dmRecentCommands",
  "playerInitiativeBonus",
  "navis.viewMode",
];

/** La première fois, la table d'origine reprend ce qui était retenu sans nom. */
export const adoptLegacyStorage = (table: TableInfo) => {
  if (!table.isDefault) return;
  const { localStorage } = window;
  const flag = getKey(table, "isAdopted");
  if (localStorage.getItem(flag) !== null) return;
  for (const name of LEGACY_KEYS) {
    const value = localStorage.getItem(name);
    const key = getKey(table, name);
    if (value !== null && localStorage.getItem(key) === null) {
      localStorage.setItem(key, value);
    }
  }
  localStorage.setItem(flag, "1");
};

const LAST_TABLE_KEY = "navis.lastTable";

/** L'accueil propose de reprendre la dernière table visitée. */
export const rememberLastTable = (table: TableInfo) =>
  window.localStorage.setItem(LAST_TABLE_KEY, table.id);
export const getLastTableId = () => window.localStorage.getItem(LAST_TABLE_KEY);
