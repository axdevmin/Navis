import type { NextcloudConfig } from "../nextcloud";
import type { OutlineConfig } from "../outline";
import type { Secrets } from "./secrets";
import type { TableRecord } from "./registry";

/** Réglages du wiki, clé déchiffrée. Ne quitte jamais le serveur. */
export const getOutlineConfig = (
  { outline }: Pick<TableRecord, "outline">,
  secrets: Secrets
): OutlineConfig | null =>
  outline && {
    url: outline.url,
    token: outline.token && secrets.decrypt(outline.token),
    charactersCollection: outline.charactersCollection,
    heroesFolder: outline.heroesFolder,
    isPublicOnly: !outline.isTrusted,
  };

export const getNextcloudConfig = (
  { nextcloud }: Pick<TableRecord, "nextcloud">,
  secrets: Secrets
): NextcloudConfig | null => {
  const password = nextcloud && secrets.decrypt(nextcloud.password);
  if (!nextcloud || !password) return null;
  return {
    url: nextcloud.url,
    user: nextcloud.user,
    password,
    isPublicOnly: !nextcloud.isTrusted,
  };
};
