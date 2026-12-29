type Item = {
  readonly id: string;
  readonly usage: string;
  readonly isFavorite: boolean;
  readonly isCombat: boolean;
  readonly mapIds: ReadonlyArray<string>;
};

/** La musique à proposer maintenant ; null : ne pas déranger le MJ. */
export const pickSuggestion = <T extends Item>(
  items: ReadonlyArray<T>,
  moment: {
    mapId: string | null;
    isCombat: boolean;
    playingId: string | null;
  }
): T | null => {
  const candidates = items.filter(
    (item) => item.usage === "music" && item.isCombat === moment.isCombat
  );
  const linked = candidates.filter(
    (item) => moment.mapId !== null && item.mapIds.includes(moment.mapId)
  );
  // une musique de combat sert partout ; les autres, sur leurs cartes
  const choices =
    linked.length > 0
      ? linked
      : moment.isCombat
      ? candidates.filter((item) => item.mapIds.length === 0)
      : [];
  if (choices.some((item) => item.id === moment.playingId)) return null;
  return choices.find((item) => item.isFavorite) ?? choices[0] ?? null;
};
