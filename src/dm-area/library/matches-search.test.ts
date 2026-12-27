import { matchesSearch } from "./matches-search";

test("ignore accents, majuscules et espaces autour", () => {
  expect(matchesSearch("Élise la Rôdeuse", " rodeuse ")).toBe(true);
  expect(matchesSearch("Gobelin", "")).toBe(true);
  expect(matchesSearch("Gobelin", "dragon")).toBe(false);
});
