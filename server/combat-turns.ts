/**
 * Règles de tour : groupes qui jouent ensemble, durée des états, initiative
 * attendue des joueurs. Des fonctions pures, sans accès aux cartes.
 */

export type ConditionTimer = {
  conditionId: string;
  /** Tours de ce participant qu'il reste à finir, celui en cours compris. */
  remaining: number;
};

export type Expiration = {
  participantId: string;
  name: string;
  conditionId: string;
};

type Fighter = {
  id: string;
  name: string;
  faction: string;
  isDown: boolean;
  initiative: number;
  /** Ceux du même groupe jouent au même tour. */
  groupId?: string | null;
  isInitiativePending?: boolean;
};

export const MAX_CONDITION_TURNS = 99;
export const MAX_COPIES = 20;

/**
 * Un ennemi à terre ne joue plus ; un héros à terre garde son tour (jets de
 * sauvegarde contre la mort).
 */
const isSkipped = (fighter: Fighter) =>
  fighter.isDown && fighter.faction !== "hero";

type TurnMember = Pick<Fighter, "id" | "groupId">;

export const isSameTurn = (a: TurnMember, b: TurnMember) =>
  a.id === b.id || (a.groupId != null && a.groupId === b.groupId);

/** Le participant suivant (ou précédent) qui peut jouer. */
export const findTurn = (
  participants: ReadonlyArray<Fighter>,
  currentIndex: number,
  direction: 1 | -1
): { index: number; wraps: boolean } => {
  const count = participants.length;
  // tout le monde est à terre : on avance quand même d'un cran
  const canSkip = participants.some((participant) => !isSkipped(participant));
  const canPlay = (participant: Fighter) => !canSkip || !isSkipped(participant);
  /** Un groupe joue par son premier membre encore debout. */
  const leadOf = (index: number) =>
    participants.findIndex(
      (other) => isSameTurn(other, participants[index]) && canPlay(other)
    );

  const current = participants[currentIndex];
  let index = currentIndex;
  let wraps = false;
  for (let step = 0; step < count; step++) {
    index += direction;
    if (index >= count || index < 0) {
      index = (index + count) % count;
      wraps = true;
    }
    const isLeaving = !current || !isSameTurn(participants[index], current);
    if (isLeaving && canPlay(participants[index])) {
      return { index: leadOf(index), wraps };
    }
  }
  // personne d'autre ne peut jouer : le même recommence, une manche plus loin
  return { index: Math.max(0, leadOf(index)), wraps: true };
};

/** Rapproche les membres d'un groupe, à la place du premier d'entre eux. */
export const gatherGroups = <T extends Fighter>(
  participants: ReadonlyArray<T>
): Array<T> => {
  const gathered: Array<T> = [];
  for (const participant of participants) {
    if (gathered.includes(participant)) continue;
    gathered.push(
      ...participants.filter((other) => isSameTurn(other, participant))
    );
  }
  return gathered;
};

/** Du plus rapide au plus lent ; ceux dont on attend le jet, à la fin. */
export const sortByInitiative = <T extends Fighter>(
  participants: ReadonlyArray<T>
): Array<T> =>
  gatherGroups(
    [...participants].sort(
      (a, b) =>
        Number(a.isInitiativePending === true) -
          Number(b.isInitiativePending === true) || b.initiative - a.initiative
    )
  );

/**
 * Replace celui dont l'initiative vient de changer, avec son groupe. Les autres
 * gardent leur ordre, que le MJ a pu choisir à la main.
 */
export const placeByInitiative = <T extends Fighter>(
  participants: ReadonlyArray<T>,
  id: string
): Array<T> => {
  const moved = participants.find((participant) => participant.id === id);
  if (!moved) return [...participants];
  const isMoving = (participant: T) => isSameTurn(participant, moved);
  const others = participants.filter((participant) => !isMoving(participant));
  // juste après le dernier qui passe avant lui
  let index = others.length;
  while (
    index > 0 &&
    (others[index - 1].isInitiativePending === true ||
      others[index - 1].initiative < moved.initiative)
  ) {
    index--;
  }
  return gatherGroups([
    ...others.slice(0, index),
    ...participants.filter(isMoving),
    ...others.slice(index),
  ]);
};

/** Un tour vient de finir : une unité de moins sur chaque durée. */
export const tickTimers = (timers: ReadonlyArray<ConditionTimer>) => ({
  timers: timers
    .filter((timer) => timer.remaining > 1)
    .map((timer) => ({ ...timer, remaining: timer.remaining - 1 })),
  expired: timers
    .filter((timer) => timer.remaining <= 1)
    .map((timer) => timer.conditionId),
});

const NUMBERED = /^(.*?)\s+(\d+)$/;

/** « Gobelin 3 » et « Gobelin » sont de la même bande. */
export const getBaseName = (name: string) =>
  (NUMBERED.exec(name.trim())?.[1] ?? name).trim();

/** « Gobelin 4, Gobelin 5… » : la suite de ceux qui existent déjà. */
export const numberNames = (
  name: string,
  count: number,
  existing: ReadonlyArray<string>
): Array<string> => {
  if (count <= 1) return [name];
  const base = getBaseName(name);
  const last = existing.reduce((highest, other) => {
    const match = NUMBERED.exec(other.trim());
    return match && match[1].trim().toLowerCase() === base.toLowerCase()
      ? Math.max(highest, Number(match[2]))
      : highest;
  }, 0);
  return Array.from({ length: count }, (_, i) => `${base} ${last + i + 1}`);
};
