import {
  findTurn,
  gatherGroups,
  numberNames,
  sortByInitiative,
  tickTimers,
} from "./combat-turns";
import { rollForCombat } from "./combat-lib";

const fighter = (id: string, extra = {}) => ({
  id,
  name: id,
  faction: "enemy",
  isDown: false,
  initiative: 10,
  ...extra,
});

test("un groupe joue en une fois, par son premier membre debout", () => {
  const order = [
    fighter("héros", { faction: "hero" }),
    fighter("g1", { groupId: "g", isDown: true }),
    fighter("g2", { groupId: "g" }),
    fighter("g3", { groupId: "g" }),
    fighter("ogre"),
  ];
  expect(findTurn(order, 0, 1)).toEqual({ index: 2, wraps: false });
  expect(findTurn(order, 2, 1)).toEqual({ index: 4, wraps: false });
  expect(findTurn(order, 4, -1)).toEqual({ index: 2, wraps: false });
  expect(findTurn(order, 4, 1)).toEqual({ index: 0, wraps: true });
});

test("un groupe seul recommence à la manche suivante", () => {
  const order = [
    fighter("g1", { groupId: "g" }),
    fighter("g2", { groupId: "g" }),
  ];
  expect(findTurn(order, 0, 1)).toEqual({ index: 0, wraps: true });
});

test("tout le monde à terre : le tour avance quand même", () => {
  const order = [
    fighter("a", { isDown: true }),
    fighter("b", { isDown: true }),
  ];
  expect(findTurn(order, 0, 1)).toEqual({ index: 1, wraps: false });
});

test("les membres d'un groupe restent côte à côte", () => {
  const order = [
    fighter("g1", { groupId: "g" }),
    fighter("ogre"),
    fighter("g2", { groupId: "g" }),
  ];
  expect(gatherGroups(order).map((p) => p.id)).toEqual(["g1", "g2", "ogre"]);
});

test("ceux dont on attend le jet passent à la fin", () => {
  const order = sortByInitiative([
    fighter("héros", { initiative: 0, isInitiativePending: true }),
    fighter("lent", { initiative: -2 }),
    fighter("vif", { initiative: 18 }),
  ]);
  expect(order.map((p) => p.id)).toEqual(["vif", "lent", "héros"]);
});

test("une durée baisse d'un tour, puis l'état tombe", () => {
  expect(
    tickTimers([
      { conditionId: "poisoned", remaining: 2 },
      { conditionId: "burning", remaining: 1 },
    ])
  ).toEqual({
    timers: [{ conditionId: "poisoned", remaining: 1 }],
    expired: ["burning"],
  });
});

test("la numérotation continue celle qui existe", () => {
  expect(numberNames("Gobelin", 2, ["Ogre 9", "gobelin 3"])).toEqual([
    "Gobelin 4",
    "Gobelin 5",
  ]);
  expect(numberNames("Gobelin", 1, ["Gobelin 1"])).toEqual(["Gobelin"]);
});

test("un groupe partage son jet, les héros attendent les joueurs", () => {
  const rolled = rollForCombat(
    [
      { name: "Élya", faction: "hero" },
      { name: "Gobelin 1", faction: "enemy", group: "gobelin" },
      { name: "Gobelin 2", faction: "enemy", group: "gobelin" },
      { name: "Ogre", faction: "enemy", group: "ogre" },
    ],
    { waitForHeroes: true, createId: () => "groupe" }
  );
  const find = (name: string) => rolled.find((p) => p.name === name)!;
  expect(find("Élya").isInitiativePending).toBe(true);
  expect(find("Gobelin 1").initiative).toBe(find("Gobelin 2").initiative);
  expect(find("Gobelin 1").groupId).toBe("groupe");
  expect(find("Ogre").groupId).toBeNull();
});
