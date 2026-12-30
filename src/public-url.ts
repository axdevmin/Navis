import once from "lodash/once";

export const getPublicUrl = once((): string => {
  const publicUrl = document
    .querySelector("base")
    ?.getAttribute("href")
    ?.replace(/\/$/, "");
  if (!publicUrl || publicUrl === "__PUBLIC_URL_PLACEHOLDER__") return "";
  return publicUrl;
});

export const getUrlPrefix = once((): string => {
  const publicUrl = getPublicUrl();
  if (publicUrl === "") return "";
  const pathname = new URL(publicUrl).pathname;
  return pathname === "/" ? "" : pathname;
});

/** Le chemin de la page dans Navis, sans « / » final : « /table-givre/mj ». */
export const getPagePath = (): string => {
  const { pathname } = window.location;
  const prefix = getUrlPrefix();
  return (
    pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname
  ).replace(/\/+$/, "");
};

/** La table dont on regarde la page ; `null` sur l'accueil. */
export const getTableSlug = (): string | null =>
  /^\/table-([a-z0-9-]+)(?:\/|$)/i.exec(getPagePath())?.[1].toLowerCase() ??
  null;

/** Ce qui est commun à tout Navis : pages, images et sons de l'interface. */
export const buildUrl = (path: string) => `${getUrlPrefix()}${path}`;

/** Une page de table : « /table-givre », « /table-givre/mj ». */
export const buildTableUrl = (path = "", slug = getTableSlug()) =>
  buildUrl(slug === null ? path || "/" : `/table-${slug}${path}`);

/** L'administration, ouverte sur cette table. */
export const buildAdminUrl = (tableId: string) => buildUrl(`/admin#${tableId}`);

/** L'API de la table affichée, ou celle de l'accueil et de l'administration. */
export const buildApiUrl = (path: string, slug = getTableSlug()) =>
  buildTableUrl(`/api${path}`, slug);

/** Une seule adresse pour toutes : la table est donnée en s'identifiant. */
export const getSocketPath = () => buildUrl("/api/socket.io");

export const getPublicHost = (): string => {
  return `${window.location.protocol}//${window.location.host}`;
};
