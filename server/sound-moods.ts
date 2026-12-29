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
  /** Volume de chaque son, quand ce n'est pas le volume habituel. */
  volumes?: Record<string, number>;
};

/** Volume d'une ambiance que le MJ n'a pas réglée : il reste de quoi monter. */
export const AMBIENCE_VOLUME = 0.7;

export const MAX_MOODS = 24;
export const MAX_MOOD_NAME_LENGTH = 40;

/** De quoi commencer : le MJ les renomme, les change ou les retire. */
const STARTERS: ReadonlyArray<Omit<SoundMood, "musicId">> = [
  {
    id: "travel",
    name: "Voyage",
    ambiences: ["forest", "wind"],
    volumes: { wind: 0.4 },
  },
  {
    id: "tavern",
    name: "Taverne",
    ambiences: ["crowd", "fire"],
    volumes: { fire: 0.55 },
  },
  { id: "town", name: "Ville", ambiences: ["market"] },
  { id: "bivouac", name: "Bivouac", ambiences: ["camp"] },
  {
    id: "dungeon",
    name: "Donjon",
    ambiences: ["cave", "footsteps"],
    volumes: { footsteps: 0.4 },
  },
  { id: "battle", name: "Combat", ambiences: ["war-drums"] },
  {
    id: "anguish",
    name: "Angoisse",
    ambiences: ["heartbeat", "whispers", "rising-strings"],
    volumes: { whispers: 0.55, "rising-strings": 0.45 },
  },
  {
    id: "voyage-at-sea",
    name: "En mer",
    ambiences: ["ship", "wind"],
    volumes: { wind: 0.45 },
  },
  {
    id: "sanctuary",
    name: "Sanctuaire",
    ambiences: ["temple", "prayer"],
    volumes: { prayer: 0.5 },
  },
  {
    id: "jail",
    name: "Cachot",
    ambiences: ["chains", "cave"],
    volumes: { cave: 0.5 },
  },
  {
    id: "haunted",
    name: "Maison hantée",
    ambiences: ["creaks", "clock", "whispers"],
    volumes: { whispers: 0.4 },
  },
  {
    id: "tempest",
    name: "Tempête",
    ambiences: ["storm", "wind"],
    volumes: { wind: 0.5 },
  },
];
export const DEFAULT_MOODS: ReadonlyArray<SoundMood> = STARTERS.map((mood) => ({
  ...mood,
  musicId: null,
}));

/** Sons retirés de Navis, et celui qui les remplace dans ce que le MJ a gardé. */
const RETIRED_SOUNDS: ReadonlyMap<string, string> = new Map([
  ["next-room", "conversation"],
  ["racing-heart", "heartbeat"],
  ["rumble", "dread"],
]);
const renew = (sound: string) => RETIRED_SOUNDS.get(sound) ?? sound;

/** Sans doublon : un son et son remplaçant pouvaient jouer ensemble. */
export const renewSounds = (sounds: ReadonlyArray<string>): Array<string> =>
  Array.from(new Set(sounds.map(renew)));

/** Le volume que le MJ avait déjà donné au remplaçant reste le bon. */
export const renewVolumes = (
  volumes: Record<string, number>
): Record<string, number> => ({
  ...Object.fromEntries(
    Object.entries(volumes).map(([sound, volume]) => [renew(sound), volume])
  ),
  ...Object.fromEntries(
    Object.entries(volumes).filter(([sound]) => !RETIRED_SOUNDS.has(sound))
  ),
});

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
