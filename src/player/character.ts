/** Même règle que le serveur : « Élya » et « elya » sont un seul personnage. */
export const normalizeCharacterName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

export const isSameCharacter = (
  a: string | null | undefined,
  b: string | null | undefined
): boolean =>
  !!a && !!b && normalizeCharacterName(a) === normalizeCharacterName(b);

type Participant = {
  readonly id: string;
  readonly name: string;
  readonly faction: string;
  readonly isDown: boolean;
};

/**
 * Ce qui sépare un joueur de son tour. Les ennemis à terre ne jouent plus, un
 * héros à terre si : même règle que le serveur.
 */
export const getTurnMessage = (
  participants: ReadonlyArray<Participant>,
  currentId: string | null,
  myId: string
): string | null => {
  const order = participants.filter((p) => !p.isDown || p.faction === "hero");
  const mine = order.findIndex((p) => p.id === myId);
  if (mine === -1) return null;
  // un participant caché joue : on ne sait pas où l'on en est
  if (currentId === null) return "Le MJ joue";
  const current = order.findIndex((p) => p.id === currentId);
  if (current === -1) return null;
  const distance = (mine - current + order.length) % order.length;
  if (distance === 0) return null;
  if (distance === 1) return `Tu joues juste après ${order[current].name}`;
  return `Au tour de ${order[current].name}. Tu joues dans ${distance} tours`;
};
