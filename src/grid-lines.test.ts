import { getGridLines } from "./grid-lines";

test("les traits partent du décalage, des deux côtés", () => {
  expect(getGridLines(0, 25, 100)).toEqual([0, 25, 50, 75, 100]);
  expect(getGridLines(60, 25, 100)).toEqual([10, 35, 60, 85]);
  expect(getGridLines(-15, 25, 100)).toEqual([10, 35, 60, 85]);
});

test("une case sans taille ne dessine rien, au lieu de ne jamais finir", () => {
  for (const cellSize of [0, -50, NaN, undefined as any]) {
    expect(getGridLines(0, cellSize, 4000)).toEqual([]);
  }
  expect(getGridLines(undefined as any, 50, 4000)).toEqual([]);
});

test("trop de traits : rien plutôt qu'un écran figé", () => {
  expect(getGridLines(0, 0.001, 4000)).toEqual([]);
  expect(getGridLines(0, 7, 4000, 500)).toEqual([]);
  expect(getGridLines(0, 10, 4000, 500)).toHaveLength(401);
});
