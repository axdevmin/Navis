import { createSharedValue } from "./shared-value";

/** Ce que chaque appareil règle pour lui-même, par-dessus les choix du MJ. */
export type LocalSound = {
  volume: number;
  isMuted: boolean;
  /** Sortie audio choisie ; vide : celle de l'ordinateur. */
  deviceId: string;
  /** Son nom, pour le dire quand elle n'est plus branchée. */
  deviceLabel: string;
};

const KEY = "navis.sound.local";

const read = (): LocalSound => {
  const initial: LocalSound = {
    volume: 1,
    isMuted: false,
    deviceId: "",
    deviceLabel: "",
  };
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    return {
      volume:
        typeof saved.volume === "number"
          ? Math.min(1, Math.max(0, saved.volume))
          : initial.volume,
      isMuted: saved.isMuted === true,
      deviceId: typeof saved.deviceId === "string" ? saved.deviceId : "",
      deviceLabel:
        typeof saved.deviceLabel === "string" ? saved.deviceLabel : "",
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

/** Le temps qu'il fait sur la carte en jeu ne fait aucun bruit. */
export const isWeatherQuiet = createSharedValue<boolean>(false);

/** Ce qui empêche la vidéo du MJ de se lire ; null : tout va bien. */
export const videoError = createSharedValue<string | null>(null);

/** Durée de la vidéo que lit le MJ, quand son lecteur l'a dite. */
export const videoDuration = createSharedValue<{
  videoId: string;
  seconds: number;
} | null>(null);
