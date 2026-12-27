import { createSharedValue } from "./shared-value";

/** Ce que chaque appareil règle pour lui-même, par-dessus les choix du MJ. */
export type LocalSound = {
  volume: number;
  isMuted: boolean;
  /** Sortie audio choisie ; vide : celle de l'ordinateur. */
  deviceId: string;
};

const KEY = "navis.sound.local";

const read = (): LocalSound => {
  const initial: LocalSound = { volume: 1, isMuted: false, deviceId: "" };
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    return {
      volume:
        typeof saved.volume === "number"
          ? Math.min(1, Math.max(0, saved.volume))
          : initial.volume,
      isMuted: saved.isMuted === true,
      deviceId: typeof saved.deviceId === "string" ? saved.deviceId : "",
    };
  } catch {
    return initial;
  }
};

export const localSound = createSharedValue<LocalSound>(read(), (value) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(value));
  } catch (error) {
    console.error(error);
  }
});

export const updateLocalSound = (patch: Partial<LocalSound>) =>
  localSound.set({ ...localSound.get(), ...patch });

/** Ce que joue le lecteur YouTube de cette page. */
export const youTubeStatus = createSharedValue<{
  title: string;
  error: string | null;
}>({ title: "", error: null });

/** Où loger la vidéo quand le panneau Son est ouvert. */
export const videoSlot = createSharedValue<HTMLElement | null>(null);
