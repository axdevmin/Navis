import { formatLastPlayed } from "./format-last-played";

const at = (day: number, hour: number, month = 11, year = 2026) =>
  new Date(year, month, day, hour).getTime();
const now = at(30, 9);

test.each([
  [null, "Pas encore jouée"],
  [at(30, 1), "Dernière partie aujourd'hui"],
  // la veille au soir, moins de 24 h avant
  [at(29, 23), "Dernière partie hier"],
  [at(20, 21), "Dernière partie il y a 10 jours"],
  [at(3, 21, 9), "Dernière partie le 3 octobre"],
  [at(3, 21, 9, 2025), "Dernière partie le 3 octobre 2025"],
])("%s", (time, text) => {
  expect(formatLastPlayed(time, now)).toBe(text);
});
