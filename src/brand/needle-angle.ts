type Point = { x: number; y: number };

/** Angle d'une aiguille posée en `from` qui montre `to` ; 0 = vers le haut. */
export const getAngleTo = (from: Point, to: Point): number =>
  (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;

/** De combien tourner pour y aller par le plus court, entre -180 et 180. */
export const getShortestTurn = (from: number, to: number): number =>
  ((((to - from + 180) % 360) + 360) % 360) - 180;
