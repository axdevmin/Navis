type Point = readonly [number, number];

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/**
 * Les quatre coins d'une pièce tracée d'un coin à l'autre, dans n'importe quel
 * sens, sans déborder de l'image.
 */
export const getRectangleCorners = (
  from: Point,
  to: Point,
  image: Point
): Array<[number, number]> => {
  const [x1, x2] = [clamp(from[0], image[0]), clamp(to[0], image[0])];
  const [y1, y2] = [clamp(from[1], image[1]), clamp(to[1], image[1])];
  const [left, right] = [Math.min(x1, x2), Math.max(x1, x2)];
  const [top, bottom] = [Math.min(y1, y2), Math.max(y1, y2)];
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
};
