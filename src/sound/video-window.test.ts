/** @jest-environment jsdom */
import { placeAbove } from "./video-window";

const SCREEN = { width: 1000, height: 700 };

test.each([
  ["centrée sur le bouton", 500, { left: 358, bottom: 60 }],
  ["sans sortir à gauche", 20, { left: 8, bottom: 60 }],
  ["sans sortir à droite", 960, { left: 672, bottom: 60 }],
])("la vidéo s'ouvre au-dessus du bouton, %s", (_, left, expected) => {
  expect(placeAbove({ left, width: 36, top: 652 }, SCREEN)).toEqual(expected);
});
