import * as React from "react";

/**
 * Aperçu d'une carte « comme un joueur », à partir des données du MJ : ce que
 * le serveur retirerait aux joueurs est à cacher ici.
 */
export const PlayerPreviewContext = React.createContext<{
  hiddenTokenIds: ReadonlySet<string>;
  /** Un token « lumière » caché éclaire quand même la carte des joueurs. */
  hiddenLightIds: ReadonlySet<string>;
} | null>(null);
