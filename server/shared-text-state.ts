import { randomUUID } from "crypto";

/** Texte projeté aux joueurs. Il change d'id à chaque projection. */
export type SharedText = { id: string; title: string; content: string };

export const createSharedTextState = () => {
  let current: SharedText | null = null;

  return {
    get: () => current,
    set: (text: { title: string; content: string } | null) => {
      current = text === null ? null : { id: randomUUID(), ...text };
    },
  };
};

export type SharedTextState = ReturnType<typeof createSharedTextState>;
