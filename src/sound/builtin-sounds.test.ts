import { DEFAULT_MOODS } from "../../server/sound-moods";
import * as fs from "fs";
import * as path from "path";
import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "./builtin-sounds";

const files = fs
  .readdirSync(path.join(__dirname, "../../public/sounds"))
  .filter((name) => name.endsWith(".m4a"))
  .map((name) => name.replace(".m4a", ""));

/** Aucun micro ne le capte : Navis le fabrique. */
const MADE = "heartbeat";

test("chaque son enregistré a son fichier, et chaque fichier sert", () => {
  const ambiences = BUILTIN_AMBIENCES.map(({ id }) => id);
  const recorded = ambiences.filter((id) => id !== MADE);
  const takes = BUILTIN_EFFECTS.flatMap((effect) => effect.takes);
  // la météo a en plus sa pluie battante
  expect([...files].sort()).toEqual(
    [...recorded, ...takes, "rain-heavy"].sort()
  );
  expect(ambiences).toContain(MADE);
});

test("le serveur accepte le nom de chaque son, et aucun ne se répète", () => {
  const ids = [...BUILTIN_AMBIENCES, ...BUILTIN_EFFECTS].map(({ id }) => id);
  ids.forEach((id) => expect(id).toMatch(/^[a-z-]{2,30}$/));
  expect(new Set(ids).size).toBe(ids.length);
});

test("les ambiances fournies n'utilisent que des sons qui existent", () => {
  const known = BUILTIN_AMBIENCES.map(({ id }) => id);
  DEFAULT_MOODS.forEach(({ ambiences, volumes }) => {
    ambiences.forEach((sound) => expect(known).toContain(sound));
    // un volume pour un son absent ne servirait à rien
    Object.keys(volumes ?? {}).forEach((sound) =>
      expect(ambiences).toContain(sound)
    );
  });
});
