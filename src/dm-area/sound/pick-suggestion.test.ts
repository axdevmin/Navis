import { pickSuggestion } from "./pick-suggestion";

const item = (id: string, patch = {}) => ({
  id,
  usage: "music",
  isFavorite: false,
  isCombat: false,
  mapIds: [] as Array<string>,
  ...patch,
});
const moment = (patch = {}) => ({
  mapId: "m1",
  isCombat: false,
  playingId: null,
  ...patch,
});

test("propose la musique liée à la carte, le favori d'abord", () => {
  const items = [
    item("libre"),
    item("a", { mapIds: ["m1"] }),
    item("b", { mapIds: ["m1"], isFavorite: true }),
  ];
  expect(pickSuggestion(items, moment())?.id).toBe("b");
  expect(pickSuggestion(items, moment({ mapId: "m2" }))).toBeNull();
});

test("ne propose rien si l'une d'elles joue déjà", () => {
  const items = [
    item("a", { mapIds: ["m1"] }),
    item("b", { mapIds: ["m1"], isFavorite: true }),
  ];
  expect(pickSuggestion(items, moment({ playingId: "a" }))).toBeNull();
});

test("en combat, celle de la carte, sinon une qui sert partout", () => {
  const partout = item("partout", { isCombat: true });
  const ailleurs = item("ailleurs", { isCombat: true, mapIds: ["m2"] });
  const ici = item("ici", { isCombat: true, mapIds: ["m1"] });
  const calme = item("calme", { mapIds: ["m1"] });
  const combat = moment({ isCombat: true });
  expect(pickSuggestion([calme, partout, ici], combat)?.id).toBe("ici");
  expect(pickSuggestion([calme, ailleurs, partout], combat)?.id).toBe(
    "partout"
  );
  expect(pickSuggestion([calme, ailleurs], combat)).toBeNull();
});
