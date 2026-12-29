export const MAP_EFFECT_TYPES = [
  "fire",
  "explosion",
  "lightning",
  "water",
  "seal",
] as const;
export type MapEffectType = typeof MAP_EFFECT_TYPES[number];

/** Effet animé posé par le MJ sur la carte ; il y reste jusqu'à son retrait. */
export type MapEffect = {
  id: string;
  type: MapEffectType;
  /** Centre et rayon, en pixels de l'image. */
  x: number;
  y: number;
  radius: number;
  /** De 0,1 à 1. */
  intensity: number;
  /** Couleur du sceau, « #rrggbb » ; les autres effets ont la leur. */
  color: string;
  isVisibleForPlayers: boolean;
};

/** Chaque effet est redessiné en continu : au-delà, une tablette peinerait. */
export const MAX_MAP_EFFECTS = 40;
export const DEFAULT_SEAL_COLOR = "#a970ff";

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Ne garde que des effets que tous les écrans sauront dessiner. */
export const prepareEffects = (raw: unknown): Array<MapEffect> =>
  !Array.isArray(raw)
    ? []
    : raw
        .filter(
          (it) =>
            typeof it?.id === "string" &&
            MAP_EFFECT_TYPES.includes(it.type) &&
            isNumber(it.x) &&
            isNumber(it.y) &&
            isNumber(it.radius) &&
            it.radius > 0
        )
        .slice(0, MAX_MAP_EFFECTS)
        .map((it) => ({
          id: it.id,
          type: it.type,
          x: it.x,
          y: it.y,
          radius: it.radius,
          intensity: isNumber(it.intensity)
            ? Math.min(1, Math.max(0.1, it.intensity))
            : 0.7,
          color: /^#[0-9a-f]{6}$/i.test(it.color)
            ? it.color
            : DEFAULT_SEAL_COLOR,
          isVisibleForPlayers: it.isVisibleForPlayers !== false,
        }));
