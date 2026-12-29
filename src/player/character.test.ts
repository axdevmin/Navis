import { getTurnMessage, isSameCharacter } from "./character";

const p = (
  id: string,
  faction = "hero",
  isDown = false,
  groupId: string | null = null
) => ({
  id,
  name: id.toUpperCase(),
  faction,
  isDown,
  initiative: 0,
  groupId,
});

test("un groupe ne compte que pour un tour", () => {
  const order = [
    p("a"),
    p("orc 1", "enemy", false, "g"),
    p("orc 2", "enemy", false, "g"),
    p("b"),
  ];
  expect(getTurnMessage(order, "orc 2", "b")).toBe(
    "Tu joues juste après ORC ×2"
  );
  expect(getTurnMessage(order, "a", "b")).toBe(
    "Au tour de A. Tu joues dans 2 tours"
  );
});

test("un personnage se reconnaît sans accents ni majuscules", () => {
  expect(isSameCharacter("Élya ", "elya")).toBe(true);
  expect(isSameCharacter("", "")).toBe(false);
  expect(isSameCharacter(null, "elya")).toBe(false);
});

test("annonce le tour qui vient", () => {
  const order = [p("a"), p("orc", "enemy"), p("b"), p("c")];
  expect(getTurnMessage(order, "b", "b")).toBeNull();
  expect(getTurnMessage(order, "orc", "b")).toBe("Tu joues juste après ORC");
  expect(getTurnMessage(order, "c", "b")).toBe(
    "Au tour de C. Tu joues dans 3 tours"
  );
  expect(getTurnMessage(order, null, "b")).toBe("Le MJ joue");
});

test("un ennemi à terre ne compte pas, un héros à terre si", () => {
  expect(
    getTurnMessage([p("a"), p("orc", "enemy", true), p("b")], "a", "b")
  ).toBe("Tu joues juste après A");
  expect(getTurnMessage([p("a"), p("c", "hero", true), p("b")], "a", "b")).toBe(
    "Au tour de A. Tu joues dans 2 tours"
  );
});
