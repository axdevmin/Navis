/** Les portraits envoyés portent leur empreinte pour nom. */
const TOKEN_IMAGE = /\/files\/token-image\/([0-9a-f]{64}\.[a-z0-9]{1,10})$/i;

/**
 * Adresse d'image telle qu'elle est enregistrée avec un token : sans la table,
 * dont l'adresse peut changer.
 */
export const toStoredImageUrl = (url: string): string => {
  const match = TOKEN_IMAGE.exec(url);
  return match ? `/files/token-image/${match[1]}` : url;
};

/** La même, telle qu'un écran de cette table peut la lire. */
export const toPublicImageUrl = (url: string, publicUrl: string): string => {
  const stored = toStoredImageUrl(url);
  return stored.startsWith("/files/") ? `${publicUrl}${stored}` : url;
};
