import { getAngleTo, getShortestTurn } from "./needle-angle";

const center = { x: 100, y: 100 };

test("l'aiguille va vers ce qu'on montre, pas à l'opposé", () => {
  expect(getAngleTo(center, { x: 100, y: 0 })).toBe(0);
  expect(getAngleTo(center, { x: 200, y: 100 })).toBe(90);
  expect(getAngleTo(center, { x: 0, y: 100 })).toBe(-90);
  // la liste est à gauche de la boussole : plus haut, plus bas
  expect(getAngleTo(center, { x: 0, y: 0 })).toBe(-45);
  expect(getAngleTo(center, { x: 0, y: 200 })).toBe(-135);
});

test("elle prend le chemin le plus court", () => {
  expect(getShortestTurn(-170, 170)).toBe(-20);
  expect(getShortestTurn(170, -170)).toBe(20);
  expect(getShortestTurn(330, 0)).toBe(30);
  expect(getShortestTurn(-90, -45)).toBe(45);
});
