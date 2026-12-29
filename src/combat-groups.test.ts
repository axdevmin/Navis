import { getTurnName, groupTurns, moveTurn } from "./combat-groups";

const p = (id: string, groupId: string | null = null, isDown = false) => ({
  id,
  name: id,
  faction: "enemy",
  isDown,
  initiative: 10,
  groupId,
});
const order = [p("Élya"), p("Loup 1", "l"), p("Loup 2", "l", true), p("Ogre")];

test("un groupe compte pour un tour et annonce ceux qui restent", () => {
  expect(groupTurns(order).map(getTurnName)).toEqual([
    "Élya",
    "Loup ×1",
    "Ogre",
  ]);
});

test("déplacer un membre déplace tout son groupe", () => {
  expect(moveTurn(order, "Loup 2", "Ogre")).toEqual([
    "Élya",
    "Ogre",
    "Loup 1",
    "Loup 2",
  ]);
  expect(moveTurn(order, "Ogre", "Loup 2")).toEqual([
    "Élya",
    "Ogre",
    "Loup 1",
    "Loup 2",
  ]);
  expect(moveTurn(order, "Loup 1", "Loup 2")).toBeNull();
});
