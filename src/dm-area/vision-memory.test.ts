import {
  findVisionMoves,
  getVisionPositions,
  revealVisionMoves,
} from "./vision-memory";

const token = (id: string, x: number, extra = {}) => ({
  id,
  label: id.toUpperCase(),
  x,
  y: 0,
  visionRadius: 2,
  visionMemory: true,
  ...extra,
});

test("seuls ceux qui bougent et gardent la mémoire révèlent", () => {
  const before = getVisionPositions([
    token("a", 0),
    token("b", 0),
    token("aveugle", 0, { visionRadius: 0 }),
    token("sans-memoire", 0, { visionMemory: false }),
  ]);
  const moves = findVisionMoves(before, [
    token("a", 10),
    token("b", 0),
    token("aveugle", 10, { visionRadius: 0 }),
    token("sans-memoire", 10, { visionMemory: false }),
  ]);
  expect(moves).toEqual([
    {
      from: { x: 0, y: 0, radius: 2 },
      to: { x: 10, y: 0, radius: 2 },
      label: "A",
    },
  ]);
});

test("une vision activée ou agrandie révèle sur place", () => {
  const before = getVisionPositions([
    token("a", 5, { visionRadius: 0 }),
    token("b", 5),
  ]);
  const moves = findVisionMoves(before, [
    token("a", 5),
    token("b", 5, { visionRadius: 4 }),
  ]);
  expect(moves.map(({ from, to }) => [from.x, to.x, to.radius])).toEqual([
    [5, 5, 2],
    [5, 5, 4],
  ]);
});

/** Un contexte 2D qui note ce qu'on lui demande. */
const createFog = () => {
  const calls: Array<[string, ...unknown[]]> = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : (...args: unknown[]) => calls.push([name, ...args]),
  });
  const canvas = { width: 100, height: 50, getContext: () => context } as any;
  return { canvas, calls };
};

test("chaque pièce fermée est retirée de tout le brouillard", () => {
  const { canvas, calls } = createFog();
  const square = (x: number) => [x, 0, x + 10, 0, x + 10, 10, x, 10];
  revealVisionMoves(
    canvas,
    {
      grid: { columnWidth: 10 },
      tokens: [],
      rooms: [
        { points: square(0), blocksVision: true },
        { points: square(20), blocksVision: true },
        { points: square(40), blocksVision: false },
      ],
    },
    [{ from: { x: 0, y: 0 }, to: { x: 0, y: 0, radius: 2 }, label: "A" }],
    0.5
  );
  const names = calls.map(([name]) => name);
  const clip = names.indexOf("clip");
  // le tour du brouillard et celui de la pièce, dans le même tracé
  expect(names.slice(0, clip).lastIndexOf("beginPath")).toBeLessThan(
    names.indexOf("rect")
  );
  expect(names.filter((name) => name === "clip")).toHaveLength(2);
  expect(calls).toContainEqual(["rect", 0, 0, 100, 50]);
  // rayon : 2 cases de 10 pixels, à la moitié de la taille
  expect(calls.find(([name]) => name === "arc")!.slice(1, 4)).toEqual([
    0, 0, 10,
  ]);
});
