import { pickLoopStart, pickTake } from "./recordings";

test("deux coups de suite diffèrent, et chaque écran joue la même prise", () => {
  const takes = ["sword-1", "sword-2", "sword-3"];
  const played = [7, 8, 9, 10].map((number) => pickTake(takes, number));
  expect(new Set(played.slice(0, 3)).size).toBe(3);
  expect(played[3]).toBe(played[0]);
  // le tirage ne dépend que du numéro, commun à toute la table
  expect(pickTake(takes, 8)).toBe(played[1]);
  expect(pickTake(["bell"], 8)).toBe("bell");
});

test("une boucle commence là où l'on entend quelque chose", () => {
  // dix secondes, dont seules la cinquième et la sixième ont du son
  const sampleRate = 1000;
  const samples = new Float32Array(11 * sampleRate);
  samples.fill(0.5, 5 * sampleRate, 7 * sampleRate);
  const buffer = { sampleRate, getChannelData: () => samples };
  const draws = [0.1, 0.9, 0.5, 0.2];
  expect(pickLoopStart(buffer, 10, () => draws.shift()!)).toBeCloseTo(5.5);
  // un son égal se prend n'importe où, du premier coup
  samples.fill(0.5);
  expect(pickLoopStart(buffer, 10, () => 0.9)).toBeCloseTo(9.5);
});
