import { getChecklist } from "./scene-checklist";

const scene = {
  mediaType: "image",
  hasFog: true,
  grid: {},
  rooms: [{}],
  tokens: [
    { label: "Zoé", tokenType: "character", isVisibleForPlayers: true },
    { label: "Dragon", tokenType: "creature", isVisibleForPlayers: false },
  ],
};

it("ne signale rien quand la scène est prête", () => {
  expect(getChecklist(scene).every((item) => item.isDone)).toEqual(true);
});

it("signale les ennemis déjà visibles, pas les héros", () => {
  const items = getChecklist({
    ...scene,
    tokens: scene.tokens.map((token) => ({
      ...token,
      isVisibleForPlayers: true,
    })),
  });
  expect(
    items.filter((item) => !item.isDone).map((item) => item.label)
  ).toEqual(["Dragon déjà visible par les joueurs"]);
});

it("ne parle ni de brouillard ni de pièces pour une carte YouTube", () => {
  const items = getChecklist({
    ...scene,
    mediaType: "video_url",
    hasFog: false,
    rooms: [],
    tokens: [],
  });
  expect(items.map((item) => item.label)).toEqual(["Grille réglée"]);
});

it("regroupe les ennemis du même nom", () => {
  const dragon = {
    label: "Dragon",
    tokenType: "creature",
    isVisibleForPlayers: true,
  };
  const labels = getChecklist({ ...scene, tokens: [dragon, dragon] }).map(
    (item) => item.label
  );
  expect(labels).toContain("Dragon (2) déjà visible par les joueurs");
});
