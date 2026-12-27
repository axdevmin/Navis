import { getBaseName, isSameTurn } from "../server/combat-turns";

type Member = {
  readonly id: string;
  readonly name: string;
  readonly faction: string;
  readonly isDown: boolean;
  readonly initiative: number;
  readonly groupId: string | null;
};

/** L'ordre du tour, un groupe comptant pour un seul tour. */
export const groupTurns = <T extends Member>(
  participants: ReadonlyArray<T>
): Array<Array<T>> => {
  const turns: Array<Array<T>> = [];
  for (const participant of participants) {
    const turn = turns.find(([first]) => isSameTurn(first, participant));
    if (turn) turn.push(participant);
    else turns.push([participant]);
  }
  return turns;
};

/** Ceux qui se battent encore ; tous, s'il n'en reste aucun. */
export const getStanding = <T extends Member>(
  members: ReadonlyArray<T>
): ReadonlyArray<T> => {
  const standing = members.filter((member) => !member.isDown);
  return standing.length > 0 ? standing : members;
};

/** « Gobelin ×4 » : le nom commun, et combien se battent encore. */
export const getTurnName = (members: ReadonlyArray<Member>): string =>
  members.length === 1
    ? members[0].name
    : `${getBaseName(members[0].name)} ×${getStanding(members).length}`;

/**
 * Le nouvel ordre quand on lâche un participant sur un autre : il prend sa
 * place, avec tout son groupe. null : rien ne bouge.
 */
export const moveTurn = (
  participants: ReadonlyArray<Member>,
  draggedId: string,
  targetId: string
): Array<string> | null => {
  const turns = groupTurns(participants);
  const indexOf = (id: string) =>
    turns.findIndex((turn) => turn.some((member) => member.id === id));
  const from = indexOf(draggedId);
  const to = indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return null;
  const [moved] = turns.splice(from, 1);
  // après sa cible en descendant, avant en montant
  turns.splice(to, 0, moved);
  return turns.flat().map((member) => member.id);
};
