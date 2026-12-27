import { getTurnMessage, isSameCharacter } from "./character";

const p = (id: string, faction = "hero", isDown = false) => ({
  id,
  name: id.toUpperCase(),
  faction,
  isDown,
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
