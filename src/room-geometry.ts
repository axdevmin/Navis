export type Point = [number, number];

/** [x1, y1, x2, y2] → [[x1, y1], [x2, y2]] */
export const roomVertices = (points: ReadonlyArray<number>): Array<Point> => {
  const vertices: Array<Point> = [];
  for (let index = 0; index + 1 < points.length; index += 2) {
    vertices.push([points[index], points[index + 1]]);
  }
  return vertices;
};

/** Test « le point est-il dans le polygone » (lancer de rayon). */
export const isPointInRoom = (
  point: Point,
  points: ReadonlyArray<number>
): boolean => {
  const vertices = roomVertices(points);
  let isInside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [xi, yi] = vertices[i];
    const [xj, yj] = vertices[j];
    const crosses =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (crosses) isInside = !isInside;
  }
  return isInside;
};

/** Dessine le polygone d'une pièce dans un contexte 2D (chemin fermé). */
export const traceRoomPath = (
  context: CanvasRenderingContext2D,
  points: ReadonlyArray<number>
): void => {
  const vertices = roomVertices(points);
  context.beginPath();
  vertices.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.closePath();
};
