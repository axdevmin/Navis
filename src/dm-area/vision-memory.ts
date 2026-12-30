import { roomVertices } from "../room-geometry";

type VisionToken = {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly visionRadius: number;
  readonly visionMemory: boolean;
};

export type VisionMap = {
  readonly grid: { readonly columnWidth: number } | null;
  readonly tokens: ReadonlyArray<VisionToken>;
  readonly rooms: ReadonlyArray<{
    readonly points: ReadonlyArray<number>;
    readonly blocksVision: boolean;
  }>;
};

type Position = { x: number; y: number; radius: number };
export type VisionPositions = ReadonlyMap<string, Position>;

export type VisionMove = {
  from: { x: number; y: number };
  to: Position;
  label: string;
};

/**
 * Où sont ceux dont la vision reste acquise. Les visions sans mémoire sont
 * rendues à l'affichage, pas écrites.
 */
export const getVisionPositions = (
  tokens: VisionMap["tokens"]
): VisionPositions =>
  new Map(
    tokens
      .filter((token) => token.visionRadius > 0 && token.visionMemory)
      .map(({ id, x, y, visionRadius }) => [id, { x, y, radius: visionRadius }])
  );

export const findVisionMoves = (
  previous: VisionPositions,
  tokens: VisionMap["tokens"]
): Array<VisionMove> => {
  const positions = getVisionPositions(tokens);
  return tokens.flatMap(({ id, label }) => {
    const to = positions.get(id);
    if (!to) return [];
    const before = previous.get(id);
    if (
      before &&
      before.x === to.x &&
      before.y === to.y &&
      before.radius === to.radius
    ) {
      return [];
    }
    // vision qui vient d'être activée : on révèle sur place
    return [{ from: before ?? to, to, label }];
  });
};

/**
 * Efface le brouillard tout le long de ces trajets.
 * `ratio` : pixels du brouillard pour un pixel de la carte.
 */
export const revealVisionMoves = (
  fog: HTMLCanvasElement,
  map: VisionMap,
  moves: ReadonlyArray<VisionMove>,
  ratio: number
) => {
  const context = fog.getContext("2d")!;
  const cellSize = map.grid?.columnWidth ?? 50;
  context.save();
  // les pièces fermées sont exclues, une par une : la vision n'y entre pas
  for (const room of map.rooms) {
    if (!room.blocksVision) continue;
    context.beginPath();
    context.rect(0, 0, fog.width, fog.height);
    roomVertices(room.points).forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x * ratio, y * ratio);
      else context.lineTo(x * ratio, y * ratio);
    });
    context.closePath();
    context.clip("evenodd");
  }
  context.globalCompositeOperation = "destination-out";
  context.fillStyle = "black";
  for (const { from, to } of moves) {
    const radius = to.radius * cellSize * ratio;
    const [fromX, fromY] = [from.x * ratio, from.y * ratio];
    const [toX, toY] = [to.x * ratio, to.y * ratio];
    // des cercles tous les demi-rayons : le trajet est révélé sans trou
    const distance = Math.hypot(toX - fromX, toY - fromY);
    const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius / 2)));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      context.beginPath();
      context.arc(
        fromX + (toX - fromX) * t,
        fromY + (toY - fromY) * t,
        radius,
        0,
        Math.PI * 2
      );
      context.fill();
    }
  }
  context.restore();
};
