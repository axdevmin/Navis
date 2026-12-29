import { pickTake } from "./recordings";

test("deux coups de suite diffèrent, et chaque écran joue la même prise", () => {
  const takes = ["sword-1", "sword-2", "sword-3"];
  const played = [7, 8, 9, 10].map((number) => pickTake(takes, number));
  expect(new Set(played.slice(0, 3)).size).toBe(3);
  expect(played[3]).toBe(played[0]);
  // le tirage ne dépend que du numéro, commun à toute la table
  expect(pickTake(takes, 8)).toBe(played[1]);
  expect(pickTake(["bell"], 8)).toBe("bell");
});
