import type { PersistedStateModel } from "../hooks/use-persisted-state";

/**
 * Comment le brouillard arrive chez les joueurs :
 *  - "direct" : chaque modification est envoyée aussitôt (si la carte est
 *    projetée) ;
 *  - "manual" : rien ne part tant que le MJ n'a pas cliqué sur « Envoyer ».
 * Tokens visibles, météo, combat et dés sont toujours en direct.
 */
export type SyncMode = "direct" | "manual";

export const SYNC_MODE_KEY = "dmSyncMode";
export const syncModeModel: PersistedStateModel<SyncMode> = {
  encode: (value) => value,
  decode: (value) => (value === "direct" ? "direct" : "manual"),
};

/** Les joueurs voient : cette carte, une autre, ou aucune. */
export type ShownMap = "this" | "other" | "none";

export type PlayersStatus = {
  /** Quelques mots, pour la barre du haut. */
  label: string;
  /** La même chose en une phrase. */
  sentence: string;
  tone: "live" | "shared" | "warning" | "off";
  /** Ce qu'il y a à faire : projeter la carte, ou envoyer le brouillard. */
  action: "project" | "send" | null;
};

/** « plateau et 2 joueurs » ; vide si personne n'est connecté. */
export const describeAudience = (boards: number, players: number): string =>
  [
    boards === 0 ? null : boards === 1 ? "plateau" : `${boards} plateaux`,
    players === 0 ? null : players === 1 ? "1 joueur" : `${players} joueurs`,
  ]
    .filter(Boolean)
    .join(" et ");

/** Ce que voient les joueurs, et ce que le MJ a encore à leur envoyer. */
export const getPlayersStatus = (props: {
  shown: ShownMap;
  hasUnsentFog: boolean;
  /** Titre de ce qui est montré par-dessus la carte. */
  sharedTitle: string | null;
  /** null : pas encore chargé. */
  audience: string | null;
}): PlayersStatus => {
  const status: PlayersStatus =
    props.shown === "none"
      ? {
          label: "Aucune carte affichée",
          sentence: "Les joueurs ne voient aucune carte.",
          tone: "off",
          action: "project",
        }
      : props.shown === "other"
      ? {
          label: "Autre carte affichée",
          sentence: "Les joueurs voient une autre carte.",
          tone: "warning",
          action: "project",
        }
      : props.hasUnsentFog
      ? {
          label: "Brouillard pas envoyé",
          sentence: "Brouillard modifié, pas encore envoyé.",
          tone: "warning",
          action: "send",
        }
      : {
          label:
            props.audience === ""
              ? "Aucun joueur connecté"
              : ["À jour", props.audience].filter(Boolean).join(", "),
          sentence: "Les joueurs voient la même chose que vous.",
          tone: props.audience === "" ? "off" : "live",
          action: null,
        };
  if (props.sharedTitle === null) return status;
  return {
    ...status,
    label: `Montré : ${props.sharedTitle}`,
    // « ils voient cette carte » serait faux : elle est recouverte
    sentence:
      status.action === null
        ? `« ${props.sharedTitle} » recouvre la carte des joueurs.`
        : status.sentence,
    tone: "shared",
  };
};
