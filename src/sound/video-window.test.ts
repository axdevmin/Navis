/** @jest-environment jsdom */
import { keepOnScreen, readPlace } from "./video-window";

const SCREEN = { width: 1000, height: 700 };

test.each([
  [
    { left: 300, top: 200 },
    { left: 300, top: 200 },
  ],
  [
    { left: -50, top: -50 },
    { left: 8, top: 8 },
  ],
  // posée sur un écran plus grand
  [
    { left: 1900, top: 1000 },
    { left: 752, top: 456 },
  ],
])("%j reste dans l'écran", (place, expected) => {
  expect(keepOnScreen(place, 236, SCREEN)).toEqual(expected);
});

test("une place illisible n'empêche pas d'ouvrir la vidéo", () => {
  expect(readPlace(null)).toBeNull();
  expect(readPlace("{oups")).toBeNull();
  expect(readPlace('{"left":"a","top":1}')).toBeNull();
  expect(readPlace('{"left":3,"top":1}')).toEqual({ left: 3, top: 1 });
});
