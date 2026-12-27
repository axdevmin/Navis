import { describeMap } from "./describe-map";

const map = { tokenCount: 0, hasFog: false, mediaType: "image" };

test("ne dit que ce qui distingue la carte", () => {
  expect(describeMap(map)).toBe("");
  expect(describeMap({ ...map, tokenCount: 1 })).toBe("1 token");
  expect(
    describeMap({
      tokenCount: 4,
      hasFog: true,
      mediaType: "video",
      folder: "Donjon",
    })
  ).toBe("Donjon · Vidéo · 4 tokens · Brouillard");
});
