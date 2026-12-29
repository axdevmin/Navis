type Scene = {
  mediaType: string;
  hasFog: boolean;
  grid: unknown | null;
  rooms: ReadonlyArray<unknown>;
  tokens: ReadonlyArray<{
    label: string;
    tokenType: string;
    isVisibleForPlayers: boolean;
  }>;
};

const countByLabel = (tokens: Scene["tokens"]) => {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    const label = token.label || "Une créature";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return counts;
};

/** Ce qu'il vaut mieux vérifier avant de projeter une carte. */
export const getChecklist = (
  scene: Scene
): Array<{ label: string; isDone: boolean }> => {
  // pas de brouillard ni de pièces sur une vidéo YouTube
  const hasFog = scene.mediaType !== "video_url";
  const enemies = scene.tokens.filter(
    (token) => token.tokenType === "creature" || token.tokenType === "hazard"
  );
  const visibleEnemies = enemies.filter((token) => token.isVisibleForPlayers);

  return [
    {
      isDone: scene.grid !== null,
      label: scene.grid !== null ? "Grille réglée" : "Grille à régler",
    },
    ...(hasFog
      ? [
          {
            isDone: scene.hasFog,
            label: scene.hasFog
              ? "Brouillard posé"
              : "Pas de brouillard : toute la carte sera visible",
          },
          {
            isDone: scene.rooms.length > 0,
            label:
              scene.rooms.length > 0 ? "Pièces tracées" : "Pièces à tracer",
          },
        ]
      : []),
    ...Array.from(countByLabel(visibleEnemies), ([label, count]) => ({
      isDone: false,
      label: `${label}${
        count > 1 ? ` (${count})` : ""
      } déjà visible par les joueurs`,
    })),
    ...(enemies.length > 0 && visibleEnemies.length === 0
      ? [{ isDone: true, label: "Ennemis cachés aux joueurs" }]
      : []),
  ];
};
