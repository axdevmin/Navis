/** En dessous, en pixels de l'image, ce n'est plus une grille mais un voile. */
export const MIN_CELL_SIZE = 2;

/**
 * Où passent les traits d'une grille, entre 0 et `length`. Aucun si la case
 * n'a pas de taille : les compter ne finirait jamais.
 */
export const getGridLines = (
  offset: number,
  cellSize: number,
  length: number,
  /** Au-delà, les dessiner figerait l'écran. */
  maxLines = 5000
): Array<number> => {
  if (!Number.isFinite(offset) || !(cellSize > 0)) return [];
  const first = ((offset % cellSize) + cellSize) % cellSize;
  const count = Math.floor((length - first) / cellSize) + 1;
  if (!(count > 0) || count > maxLines) return [];
  return Array.from({ length: count }, (_, index) => first + index * cellSize);
};
