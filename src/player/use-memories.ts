import * as React from "react";
import { buildApiUrl } from "../public-url";

type Memory = {
  src: string;
  /** La scène du récit que l'image illustre. */
  title: string;
  /** Jour de la séance, « 2026-11-14 ». */
  date: string;
};

/** `key` change à chaque passage : la même image peut revenir. */
export type Scene = Memory & { key: number };

const SCENE_MS = 12000;

const sleep = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

/** Rend `false` pour une image illisible, supprimée du wiki par exemple. */
const loadPicture = (src: string): Promise<boolean> => {
  const image = new Image();
  image.src = src;
  return image.decode().then(
    () => true,
    () => false
  );
};

const shuffle = <T>(items: T[]): T[] => {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

/**
 * Des scènes tirées au hasard dans les récits illustrés du wiki, l'une après
 * l'autre. Rend la scène montrée en dernier, précédée de celle qui s'efface ;
 * rien tant qu'aucune image n'est arrivée. Seule la suivante se télécharge.
 */
export const useMemories = (fetch: typeof window.fetch): Scene[] => {
  const [scenes, setScenes] = React.useState<Scene[]>([]);

  React.useEffect(() => {
    let isCurrent = true;
    const play = async () => {
      const response = await fetch("/outline/memories");
      const { data } = (await response.json()) as { data: Memory[] | null };
      const memories = shuffle(data ?? []);
      let nextAt = 0;
      let failures = 0;
      for (let key = 0; failures < memories.length; key++) {
        const memory = memories[key % memories.length];
        const src = buildApiUrl(memory.src);
        const isLoaded = await loadPicture(src);
        if (!isLoaded) {
          failures++;
          continue;
        }
        failures = 0;
        await sleep(Math.max(0, nextAt - Date.now()));
        if (!isCurrent) return;
        setScenes((shown) => [...shown.slice(-1), { ...memory, src, key }]);
        if (memories.length === 1) return;
        nextAt = Date.now() + SCENE_MS;
      }
    };
    // sans wiki, l'attente se passe devant la rose des vents
    play().catch(console.error);
    return () => {
      isCurrent = false;
    };
  }, [fetch]);

  return scenes;
};

/** « 14 novembre », avec l'année si ce n'est pas la nôtre. */
export const formatSessionDate = (
  date: string,
  today: Date = new Date()
): string => {
  const [year, month, day] = date.split("-").map(Number);
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    ...(year === today.getFullYear() ? {} : { year: "numeric" }),
  }).format(new Date(year, month - 1, day));
  return formatted.replace(/^1 /, "1er ");
};
