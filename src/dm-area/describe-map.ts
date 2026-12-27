const MEDIA_LABELS: Record<string, string> = {
  gif: "GIF animé",
  video: "Vidéo",
  video_url: "YouTube",
};

/** La seconde ligne d'une carte dans la liste ; vide si rien à signaler. */
export const describeMap = (map: {
  readonly tokenCount: number;
  readonly hasFog: boolean;
  readonly mediaType: string;
  /** Absent : on est déjà dans son dossier. */
  readonly folder?: string | null;
}): string =>
  [
    map.folder,
    MEDIA_LABELS[map.mediaType],
    map.tokenCount > 0
      ? `${map.tokenCount} token${map.tokenCount > 1 ? "s" : ""}`
      : null,
    map.hasFog ? "Brouillard" : null,
  ]
    .filter(Boolean)
    .join(" · ");
