import { createSharedValue } from "./shared-value";

export type Place = { left: number; top: number };

export const VIDEO_WIDTH = 240;
export const VIDEO_BAR_HEIGHT = 36;
/** YouTube demande au moins 200 px de côté. */
export const VIDEO_HEIGHT = 200;
const MARGIN = 8;

/** Ramène la fenêtre dans l'écran, qui a pu rétrécir depuis. */
export const keepOnScreen = (
  place: Place,
  height: number,
  screen: { width: number; height: number }
): Place => {
  const clamp = (value: number, room: number) =>
    Math.max(MARGIN, Math.min(value, room - MARGIN));
  return {
    left: clamp(place.left, screen.width - VIDEO_WIDTH),
    top: clamp(place.top, screen.height - height),
  };
};

const KEY = "navis.sound.video";

export const readPlace = (raw: string | null): Place | null => {
  try {
    const { left, top } = JSON.parse(raw ?? "null") ?? {};
    return Number.isFinite(left) && Number.isFinite(top) ? { left, top } : null;
  } catch {
    return null;
  }
};

const load = () => {
  try {
    return readPlace(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
};

/** Là où le MJ a posé la vidéo ; null tant qu'il ne l'a pas déplacée. */
export const videoPlace = createSharedValue<Place | null>(load(), (value) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch (error) {
    console.error(error);
  }
});

/** Le MJ regarde la vidéo. Cachée sinon, même quand elle donne le son. */
export const isVideoOpen = createSharedValue<boolean>(false);
