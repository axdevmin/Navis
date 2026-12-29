/**
 * Une ambiance prête : plusieurs sons lancés d'un seul clic. Sans musique,
 * elle laisse jouer celle en cours.
 */
export type SoundMood = {
  id: string;
  name: string;
  musicId: string | null;
  /** Sons fournis (« fire ») ou ajoutés (identifiant du son). */
  ambiences: Array<string>;
};

export const MAX_MOODS = 24;
export const MAX_MOOD_NAME_LENGTH = 40;

/** De quoi commencer : le MJ les renomme, les change ou les retire. */
export const DEFAULT_MOODS: ReadonlyArray<SoundMood> = [
  { id: "travel", name: "Voyage", ambiences: ["forest", "wind"] },
  { id: "tavern", name: "Taverne", ambiences: ["crowd", "fire"] },
  { id: "town", name: "Ville", ambiences: ["market"] },
  { id: "bivouac", name: "Bivouac", ambiences: ["camp"] },
  { id: "dungeon", name: "Donjon", ambiences: ["cave", "footsteps"] },
  { id: "battle", name: "Combat", ambiences: ["war-drums"] },
  {
    id: "anguish",
    name: "Angoisse",
    ambiences: ["heartbeat", "whispers", "rising-strings"],
  },
  { id: "voyage-at-sea", name: "En mer", ambiences: ["ship", "wind"] },
].map((mood) => ({ ...mood, musicId: null }));

type Heard = { musicId: string | null; ambiences: ReadonlyArray<string> };

/** Cette ambiance est celle qu'on entend, sans rien de plus ni de moins. */
export const isMoodPlaying = (
  mood: Pick<SoundMood, "musicId"> & { ambiences: ReadonlyArray<string> },
  heard: Heard
): boolean =>
  (mood.musicId === null || mood.musicId === heard.musicId) &&
  mood.ambiences.length === heard.ambiences.length &&
  mood.ambiences.every((sound) => heard.ambiences.includes(sound)) &&
  (mood.musicId !== null || mood.ambiences.length > 0);
