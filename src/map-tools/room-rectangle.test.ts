import { getRectangleCorners } from "./room-rectangle";

const image = [100, 80] as const;
const corners = [
  [10, 20],
  [50, 20],
  [50, 60],
  [10, 60],
];

test("donne les mêmes coins quel que soit le sens du geste", () => {
  expect(getRectangleCorners([10, 20], [50, 60], image)).toEqual(corners);
  expect(getRectangleCorners([50, 60], [10, 20], image)).toEqual(corners);
  expect(getRectangleCorners([50, 20], [10, 60], image)).toEqual(corners);
});

test("s'arrête au bord de l'image", () => {
  expect(getRectangleCorners([90, 70], [400, -30], image)).toEqual([
    [90, 0],
    [100, 0],
    [100, 70],
    [90, 70],
  ]);
});
