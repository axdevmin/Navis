import path from "path";
import { getDefaultDataDirectory } from "./util";
import * as VERSION from "./version";

export const getEnv = (env: NodeJS.ProcessEnv) => {
  const PUBLIC_PATH = path.resolve(__dirname, "..", "build");
  const PUBLIC_URL = env.PUBLIC_URL ?? "";
  const PORT = parseInt(env.PORT ?? "3000", 10);
  const HOST = env.HOST ?? "0.0.0.0";
  const PC_PASSWORD = env.PC_PASSWORD ?? null;
  const DM_PASSWORD = env.DM_PASSWORD ?? null;
  // Page /admin, où se gèrent toutes les tables ; fermée sans mot de passe.
  const ADMIN_PASSWORD = env.ADMIN_PASSWORD || null;
  // Derrière un proxy, l'adresse d'un visiteur vient d'un en-tête que chacun
  // peut écrire : on ne le croit que s'il vient d'ici. Des adresses, ou
  // « uniquelocal » pour tout réseau privé.
  const PROXY_DE_CONFIANCE = (env.PROXY_DE_CONFIANCE ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter((address) => address !== "");
  const DATA_DIRECTORY = env.DATA_DIRECTORY ?? getDefaultDataDirectory();

  // Publication des séances enregistrées. Mêmes noms que le service audio-prep
  // de c3po-stack ; sans mot de passe, la publication est désactivée.
  const NEXTCLOUD =
    env.NEXTCLOUD_URL && env.NEXTCLOUD_UTILISATEUR && env.NEXTCLOUD_MOT_DE_PASSE
      ? {
          url: env.NEXTCLOUD_URL,
          user: env.NEXTCLOUD_UTILISATEUR,
          password: env.NEXTCLOUD_MOT_DE_PASSE,
        }
      : null;

  // Wiki de la campagne. L'adresse seule donne les liens vers Outline ; la
  // recherche du MJ demande aussi une clé.
  const OUTLINE = env.OUTLINE_URL
    ? { url: env.OUTLINE_URL, token: env.OUTLINE_CLE_API || null }
    : null;

  // Copie des données de jeu dans Outline, et sauvegarde chaque nuit. À
  // n'activer que sur le vrai serveur : en local, elles copieraient des essais.
  const isEnabled = (value: string | undefined) =>
    /^(oui|true|1)$/i.test(value ?? "");
  const OUTLINE_MIROIR = isEnabled(env.OUTLINE_MIROIR);
  const SAUVEGARDE_AUTO = isEnabled(env.SAUVEGARDE_AUTO);

  return {
    DATA_DIRECTORY,
    PUBLIC_PATH,
    PUBLIC_URL,
    PORT,
    HOST,
    PC_PASSWORD,
    DM_PASSWORD,
    ADMIN_PASSWORD,
    PROXY_DE_CONFIANCE,
    NEXTCLOUD,
    OUTLINE,
    OUTLINE_MIROIR,
    SAUVEGARDE_AUTO,
    VERSION,
  };
};
