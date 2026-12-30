import { MapEffect, prepareEffects } from "./map-effects";
import { TokenBubbles } from "./token-bubbles";
import path from "path";
import fs from "fs-extra";
import junk from "junk";
import { randomUUID } from "crypto";
import {
  ConditionTimer,
  Expiration,
  MAX_CONDITION_TURNS,
  MAX_COPIES,
  findTurn,
  gatherGroups,
  isSameTurn,
  numberNames,
  placeByInitiative,
  sortByInitiative,
  tickTimers,
} from "./combat-turns";
import { MediaType, getMediaTypeFromExtension } from "./media-types";
import { toStoredImageUrl } from "./stored-image-url";
import { replaceFile, toJson, writeFileSafely } from "./write-file";

const isDirectory = (source: string) => fs.lstatSync(source).isDirectory();

const isObject = (value: unknown): value is { [key: string]: unknown } =>
  typeof value === "object" && value !== null;

/** Au-delà, ce n'est plus un endroit de la carte. */
const MAX_COORDINATE = 1e6;

/** Une position qui n'est pas un nombre rend la carte illisible pour tous. */
const sanitizeCoordinate = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_COORDINATE, Math.max(-MAX_COORDINATE, value))
    : undefined;

const sanitizeNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const prepareToken = (token: { [key: string]: unknown }) => {
  if (typeof token.type !== "string") {
    token.type = "entity";
  }
  if (typeof token.title !== "string") {
    token.title = "";
  }
  if (typeof token.description !== "string") {
    token.description = "";
  }
  if (token.isLocked === undefined) {
    token.isLocked = false;
  }
  if (token.isMovableByPlayers === undefined) {
    token.isMovableByPlayers = true;
  }
  token.x = sanitizeCoordinate(token.x) ?? 0;
  token.y = sanitizeCoordinate(token.y) ?? 0;
  token.radius = sanitizeNumber(token.radius) ?? 25;
  token.rotation = sanitizeNumber(token.rotation) ?? 0;
  if (token.reference === undefined) {
    token.reference = null;
  }
  if ("tokenImageId" in token === false) {
    token.tokenImageId = null;
  }
  if (typeof token.tokenType !== "string") {
    token.tokenType = "marker";
  }
  if (token.isAlive === undefined) {
    token.isAlive = true;
  }
  if ("imageUrl" in token === false) {
    token.imageUrl = null;
  }
  token.conditions = sanitizeConditions(token.conditions) ?? [];
  token.lightType = sanitizeLightType(token.lightType);
  token.lightRadius = sanitizeLightRadius(token.lightRadius) ?? 4;
  token.visionRadius = sanitizeVisionRadius(token.visionRadius) ?? 0;
  if (typeof token.visionMemory !== "boolean") {
    token.visionMemory = true;
  }
  const { hp, hpMax } = applyHitPoints(NO_HIT_POINTS, {
    hp: token.hp,
    hpMax: token.hpMax,
  });
  token.hp = hp;
  token.hpMax = hpMax;
  token.isHpShown = readHitPointsChoice(token);
  delete token.showHpToPlayers;

  return token;
};

/**
 * Le MJ montre-t-il les points de vie aux joueurs ? `null` tant qu'il n'a rien
 * choisi : ceux des héros se voient, ceux des autres non.
 */
type HitPointsChoice = { isHpShown: boolean | null };

const areHitPointsShown = (
  isHero: boolean,
  { isHpShown }: HitPointsChoice
): boolean => isHpShown ?? isHero;

/** Le réglage habituel ne se retient pas : il suivrait un changement de camp. */
const toHitPointsChoice = (
  isHero: boolean,
  isShown: boolean
): HitPointsChoice => ({ isHpShown: isShown === isHero ? null : isShown });

/** Avant, `showHpToPlayers` ne savait dire que « montrer », pas « cacher ». */
const readHitPointsChoice = (stored: { [key: string]: unknown }) =>
  typeof stored.isHpShown === "boolean"
    ? stored.isHpShown
    : stored.showHpToPlayers === true
    ? true
    : null;

/** Points de vie ; les deux à null quand on ne les suit pas. */
export type HitPoints = { hp: number | null; hpMax: number | null };

export const NO_HIT_POINTS: HitPoints = { hp: null, hpMax: null };

const MAX_HIT_POINTS = 9999;

const sanitizeHitPoints = (value: unknown, min: number): number | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_HIT_POINTS, Math.max(min, Math.round(value)))
    : undefined;

/**
 * Applique un changement de points de vie. Fixer un maximum sur un token qui
 * n'en avait pas le met en pleine forme ; retirer le maximum (ou le mettre à
 * zéro) arrête le suivi.
 */
export const applyHitPoints = (
  current: HitPoints,
  patch: { hp?: unknown; hpMax?: unknown }
): HitPoints => {
  if (patch.hpMax === null || patch.hpMax === 0) return NO_HIT_POINTS;
  const hpMax = sanitizeHitPoints(patch.hpMax, 1) ?? current.hpMax;
  if (hpMax === null) return NO_HIT_POINTS;
  const hp = sanitizeHitPoints(patch.hp, 0) ?? current.hp ?? hpMax;
  return { hp: Math.min(hp, hpMax), hpMax };
};

/**
 * Passer à zéro met à terre, en remonter relève. Hors de ces deux moments
 * l'état choisi par le MJ n'est pas touché.
 */
export const getDownFromHitPoints = (
  before: HitPoints,
  after: HitPoints
): boolean | undefined => {
  if (after.hp === null) return undefined;
  if (after.hp === 0) return before.hp === 0 ? undefined : true;
  return before.hp === 0 ? false : undefined;
};

/**
 * États d'un token (empoisonné, en feu…) : de simples identifiants dont le
 * catalogue vit côté interface. On n'accepte que des identifiants courts.
 */
const MAX_TOKEN_CONDITIONS = 16;
export const sanitizeConditions = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const ids = value.filter(
    (id): id is string =>
      typeof id === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(id)
  );
  return Array.from(new Set(ids)).slice(0, MAX_TOKEN_CONDITIONS);
};

export type MapGridEntity = {
  color: string;
  offsetX: number;
  offsetY: number;
  columnWidth: number;
  columnHeight: number;
};

export type TokenType =
  | "character"
  | "creature"
  | "object"
  | "hazard"
  | "marker"
  /** Source de lumière seule (cheminée, feu…) : invisible des joueurs. */
  | "light";

/** Sources de lumière connues ; le rendu (couleur, vacillement) est côté interface. */
export const LIGHT_TYPES = [
  "torch",
  "candle",
  "campfire",
  "fireplace",
  "lantern",
  "magic",
] as const;
export type LightType = typeof LIGHT_TYPES[number];

export const sanitizeLightType = (value: unknown): LightType | null =>
  typeof value === "string" &&
  (LIGHT_TYPES as readonly string[]).includes(value)
    ? (value as LightType)
    : null;

/** Portée de vision (révèle le brouillard en avançant), en cases ; 0 : aucune. */
export const sanitizeVisionRadius = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(30, Math.max(0, value))
    : undefined;

/** Portée d'une lumière, en cases de grille. */
export const sanitizeLightRadius = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(30, Math.max(0.5, value))
    : undefined;

export type MapTokenEntity = {
  id: string;
  radius: number;
  rotation: number;
  color: string;
  label: string;
  x: number;
  y: number;
  isVisibleForPlayers: boolean;
  isMovableByPlayers: boolean;
  isLocked: boolean;
  isAlive: boolean;
  tokenType: TokenType;
  imageUrl: string | null;
  conditions: string[];
  /** Lumière portée par le token (null : aucune). */
  lightType: LightType | null;
  /** Portée de la lumière, en cases. */
  lightRadius: number;
  /** Vision : le brouillard s'efface autour du token quand il avance (cases, 0 : aucune). */
  visionRadius: number;
  /**
   * true : ce que voit le token reste révélé. false : seul le cercle autour
   * de lui est visible, le brouillard se referme derrière.
   */
  visionMemory: boolean;
  reference: null | {
    type: "note";
    id: string;
  };
  tokenImageId: string | null;
} & HitPoints &
  HitPointsChoice;

/** En dessous, en pixels, la dessiner figerait l'écran de toute la table. */
const MIN_CELL_SIZE = 2;

/** null : pas de grille, ou une grille impossible à dessiner. */
export const prepareGrid = (
  grid: null | undefined | { [key: string]: unknown },
  gridColor?: string | null
): MapGridEntity | null => {
  if (!grid) {
    return null;
  }

  const _gridColor = grid?.color ?? gridColor;
  const _offsetX = grid?.offsetX ?? grid?.x;
  const _offsetY = grid?.offsetY ?? grid?.y;
  const _columnWidth = grid?.columnWidth ?? grid?.sideLength;
  const _columnHeight = grid?.columnHeight ?? grid?.sideLength;
  const columnWidth = sanitizeNumber(_columnWidth) ?? 10;
  const columnHeight = sanitizeNumber(_columnHeight) ?? 10;
  if (columnWidth < MIN_CELL_SIZE || columnHeight < MIN_CELL_SIZE) return null;

  return {
    color: typeof _gridColor === "string" ? _gridColor : "red",
    offsetX: sanitizeCoordinate(_offsetX) ?? 0,
    offsetY: sanitizeCoordinate(_offsetY) ?? 0,
    columnWidth,
    columnHeight,
  };
};

type LegacyMapEntity = {
  id: string;
  title: string;
  fogProgressPath: string;
  fogLivePath: string;
  mapPath: string;
  showGrid?: boolean;
  showGridToPlayers?: boolean;
  gridColor?: string;
  grid?: {
    x: number;
    y: number;
    sideLength: number;
  };
  mediaType?: MediaType;
};

export type WeatherType =
  | "none"
  | "rain"
  | "storm"
  | "snow"
  | "sun"
  | "moon"
  | "wind"
  | "cloudy"
  | "fog"
  | "bloodRain";

/** "indoor" : donjon, grotte, bâtiment — obscurité neutre, sans ciel. */
export type TimeOfDay = "morning" | "day" | "night" | "indoor";

export type WeatherSettings = {
  /**
   * Précipitations et ciel. "sun" et "moon" sont d'anciennes valeurs, devenues
   * des moments de la journée (voir normalizeWeatherSettings).
   */
  type: WeatherType;
  intensity: number;
  windAngle: number;
  /** Les tokens passent par-dessus la météo au lieu d'être voilés par elle. */
  tokensAboveWeather?: boolean;
  /** Moment de la journée, indépendant de la météo (nuit + pluie…). */
  timeOfDay?: TimeOfDay;
  /** Force de l'effet du moment : lumière du matin, soleil, obscurité. */
  timeIntensity?: number;
  /** Direction de la lumière, de −60° (gauche) à 60° (droite). */
  lightAngle?: number;
  /** Lucioles la nuit, de 0 à 1. */
  fireflies?: number;
};

const clampNumber = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

/**
 * Réglages complets et cohérents. Les anciennes météos « Soleil » et « Nuit »
 * deviennent le moment de la journée correspondant, avec les mêmes réglages.
 */
export const normalizeWeatherSettings = (
  raw: Partial<WeatherSettings> | null | undefined
): WeatherSettings => {
  const base = { ...DEFAULT_WEATHER, ...(raw ?? {}) };
  const settings: WeatherSettings = {
    type: base.type,
    intensity: clampNumber(base.intensity, 0, 1, DEFAULT_WEATHER.intensity),
    windAngle: clampNumber(base.windAngle, -60, 60, 0),
    tokensAboveWeather: base.tokensAboveWeather === true,
    timeOfDay:
      base.timeOfDay === "morning" ||
      base.timeOfDay === "night" ||
      base.timeOfDay === "indoor"
        ? base.timeOfDay
        : "day",
    timeIntensity: clampNumber(base.timeIntensity, 0, 1, 0),
    lightAngle: clampNumber(base.lightAngle, -60, 60, -30),
    fireflies: clampNumber(base.fireflies, 0, 1, 0.5),
  };
  if (base.type === "sun") {
    settings.type = "none";
    settings.timeOfDay = "day";
    settings.timeIntensity = settings.intensity;
    settings.lightAngle = clampNumber(base.windAngle, -60, 60, -30);
    settings.windAngle = 0;
  } else if (base.type === "moon") {
    settings.type = "none";
    settings.timeOfDay = "night";
    settings.timeIntensity = settings.intensity;
    // l'ancien second curseur de la nuit réglait les effets (0 à 1)
    settings.fireflies = clampNumber(base.windAngle, 0, 1, 0.5);
    settings.windAngle = 0;
  }
  return settings;
};

/**
 * Pièce (ou zone) tracée par le MJ sur la carte : un polygone qu'il peut
 * révéler d'un clic et qui peut être abritée de la météo.
 */
export type MapRoom = {
  id: string;
  name: string;
  /** Sommets du polygone, à plat : [x1, y1, x2, y2, …] en pixels de l'image. */
  points: Array<number>;
  /** false : la météo ne s'affiche pas dans cette pièce (intérieur). */
  hasWeather: boolean;
  /** true : la pièce est éclairée de l'intérieur (visible la nuit). */
  hasLight?: boolean;
  /**
   * true : porte fermée, la vision des tokens n'entre pas dans la pièce tant
   * que le MJ ne l'ouvre pas.
   */
  blocksVision?: boolean;
};

const prepareRooms = (rawRooms: unknown): Array<MapRoom> =>
  Array.isArray(rawRooms)
    ? rawRooms.filter(
        (room): room is MapRoom =>
          typeof room === "object" &&
          room !== null &&
          typeof room.id === "string" &&
          Array.isArray(room.points) &&
          room.points.length >= 6
      )
    : [];

export const DEFAULT_WEATHER: WeatherSettings = {
  type: "none",
  intensity: 0.5,
  windAngle: 0,
};

export type CombatFaction = "hero" | "enemy" | "neutral";

export type CombatParticipantEntity = {
  id: string;
  name: string;
  faction: CombatFaction;
  initiative: number;
  color: string;
  imageUrl: string | null;
  tokenId: string | null;
  isVisibleForPlayers: boolean;
  isDown: boolean;
  /**
   * États propres au participant, pour ceux qui n'ont pas de token sur la
   * carte. Un participant lié à un token utilise les états du token.
   */
  conditions: string[];
  /** Ceux du même groupe jouent au même tour. */
  groupId: string | null;
  /** On attend le jet du joueur : le combat ne commence pas encore. */
  isInitiativePending: boolean;
  /** États à durée limitée ; les autres durent jusqu'à ce qu'on les retire. */
  conditionTimers: Array<ConditionTimer>;
  /**
   * Points de vie d'un participant sans token. Lié à un token, il utilise
   * ceux du token (voir getCombatWithHitPoints).
   */
} & HitPoints &
  HitPointsChoice;

export type CombatState = {
  isActive: boolean;
  round: number;
  currentParticipantId: string | null;
  participants: Array<CombatParticipantEntity>;
  /** États arrivés à terme au dernier changement de tour (pour le MJ). */
  expirations: Array<Expiration>;
};

export const DEFAULT_COMBAT: CombatState = {
  isActive: false,
  round: 1,
  currentParticipantId: null,
  participants: [],
  expirations: [],
};

const prepareCombat = (
  combat: null | undefined | { [key: string]: unknown }
): CombatState => {
  if (!combat || typeof combat !== "object") {
    return { ...DEFAULT_COMBAT, participants: [] };
  }
  const participants = Array.isArray(combat.participants)
    ? (combat.participants as Array<{ [key: string]: unknown }>).map(
        (participant): CombatParticipantEntity => ({
          id:
            typeof participant.id === "string" ? participant.id : randomUUID(),
          name: typeof participant.name === "string" ? participant.name : "",
          faction:
            participant.faction === "hero" ||
            participant.faction === "enemy" ||
            participant.faction === "neutral"
              ? participant.faction
              : "neutral",
          initiative:
            typeof participant.initiative === "number"
              ? participant.initiative
              : 0,
          color:
            typeof participant.color === "string"
              ? participant.color
              : "#888888",
          imageUrl:
            typeof participant.imageUrl === "string"
              ? participant.imageUrl
              : null,
          tokenId:
            typeof participant.tokenId === "string"
              ? participant.tokenId
              : null,
          isVisibleForPlayers:
            typeof participant.isVisibleForPlayers === "boolean"
              ? participant.isVisibleForPlayers
              : true,
          isDown:
            typeof participant.isDown === "boolean"
              ? participant.isDown
              : false,
          conditions: sanitizeConditions(participant.conditions) ?? [],
          ...applyHitPoints(NO_HIT_POINTS, {
            hp: participant.hp,
            hpMax: participant.hpMax,
          }),
          isHpShown: readHitPointsChoice(participant),
          groupId:
            typeof participant.groupId === "string"
              ? participant.groupId
              : null,
          isInitiativePending: participant.isInitiativePending === true,
          conditionTimers: Array.isArray(participant.conditionTimers)
            ? participant.conditionTimers
            : [],
        })
      )
    : [];

  return {
    isActive: typeof combat.isActive === "boolean" ? combat.isActive : false,
    round: typeof combat.round === "number" ? combat.round : 1,
    currentParticipantId:
      typeof combat.currentParticipantId === "string"
        ? combat.currentParticipantId
        : null,
    participants,
    expirations: Array.isArray(combat.expirations) ? combat.expirations : [],
  };
};

/** Le combat, avec les points de vie et états des tokens liés. */
export const getCombatWithHitPoints = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): CombatState => ({
  ...map.combat,
  participants: map.combat.participants.map((participant) => {
    const token = participant.tokenId
      ? (map.tokens ?? []).find((token) => token.id === participant.tokenId)
      : undefined;
    return token
      ? {
          ...participant,
          hp: token.hp ?? null,
          hpMax: token.hpMax ?? null,
          isHpShown: token.isHpShown ?? null,
          conditions: token.conditions ?? [],
        }
      : participant;
  }),
});

export const areParticipantHitPointsShown = (
  participant: CombatParticipantEntity
): boolean => areHitPointsShown(participant.faction === "hero", participant);

/** Les points de vie que le MJ cache ne sont pas envoyés aux joueurs. */
const hideParticipantHitPoints = (
  participant: CombatParticipantEntity
): CombatParticipantEntity =>
  areParticipantHitPointsShown(participant)
    ? participant
    : { ...participant, ...NO_HIT_POINTS };

/** En combat, c'est le camp qui dit s'il est un héros. */
const isHeroToken = (
  map: { combat: CombatState },
  token: { id: string; tokenType: TokenType }
): boolean => {
  const participant = map.combat.participants.find(
    (participant) => participant.tokenId === token.id
  );
  return participant
    ? participant.faction === "hero"
    : token.tokenType === "character";
};

/** Les tokens, avec ce que les joueurs voient de leurs points de vie. */
export const getTokens = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): Array<any> =>
  map.tokens.map((token) => ({
    ...token,
    showHpToPlayers: areHitPointsShown(isHeroToken(map, token), token),
  }));

/** Les tokens tels que les joueurs les reçoivent. */
export const getPlayerTokens = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): Array<any> =>
  getTokens(map)
    .filter((token) => token.isVisibleForPlayers)
    .map((token) =>
      token.showHpToPlayers ? token : { ...token, ...NO_HIT_POINTS }
    );

/** On attend encore des jets d'initiative : personne ne joue. */
export const isWaitingInitiative = (combat: CombatState): boolean =>
  combat.isActive &&
  combat.participants.some((participant) => participant.isInitiativePending);

/** Le combat tel que les joueurs le reçoivent. */
export const getPlayerCombat = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): CombatState & { isWaitingInitiative: boolean } => {
  const combat = getCombatWithHitPoints(map);
  const participants = combat.participants
    .filter((participant) => participant.isVisibleForPlayers)
    .map(hideParticipantHitPoints)
    .map((participant) => ({ ...participant, conditionTimers: [] }));
  const current = combat.participants.find(
    (participant) => participant.id === combat.currentParticipantId
  );
  // le tour d'un participant caché : les joueurs savent seulement que ce
  // n'est pas le leur. D'un groupe, ils voient jouer ceux qu'ils connaissent.
  const shown =
    current &&
    (participants.find((participant) => participant.id === current.id) ??
      participants.find((participant) => isSameTurn(participant, current)));
  return {
    ...combat,
    participants,
    expirations: [],
    currentParticipantId: shown?.id ?? null,
    isWaitingInitiative: isWaitingInitiative(combat),
  };
};

const isTokenDown = (map: { tokens: Array<any> }, tokenId: string | null) =>
  tokenId !== null &&
  (map.tokens ?? []).some(
    (token) => token.id === tokenId && token.isAlive === false
  );

/** « Élya » et « elya » désignent le même personnage d'une carte à l'autre. */
export const normalizeCharacterName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Ce participant est-il le personnage que joue cette personne ? */
export const isPlayedBy = (
  map: { tokens: Array<any> },
  participant: CombatParticipantEntity,
  characterName: string
): boolean => {
  if (participant.faction !== "hero") return false;
  const wanted = normalizeCharacterName(characterName);
  if (wanted === "") return false;
  const token = participant.tokenId
    ? (map.tokens ?? []).find((token) => token.id === participant.tokenId)
    : undefined;
  return (
    normalizeCharacterName(participant.name) === wanted ||
    (typeof token?.label === "string" &&
      normalizeCharacterName(token.label) === wanted)
  );
};

export type MapEntity = {
  id: string;
  title: string;
  description: string;
  fogProgressPath: string | null;
  fogLivePath: string | null;
  mapPath: string;
  showGrid: boolean;
  showGridToPlayers: boolean;
  grid: null | MapGridEntity;
  tokens: Array<any>;
  fogLiveRevision: string;
  fogProgressRevision: string;
  /** Les joueurs ont le brouillard tel que le MJ l'a enregistré. */
  isFogSent: boolean;
  mediaType: MediaType;
  weatherSettings: WeatherSettings;
  combat: CombatState;
  rooms: Array<MapRoom>;
  effects: Array<MapEffect>;
  /** Dossier où le MJ l'a rangée ; null : aucun. */
  folder: string | null;
  /** Quand la préparation a été mise de côté ; null : aucune. */
  preparedAt: number | null;
  /** Change à chaque remise à zéro : les écrans ouverts rechargent tout. */
  resetRevision: number;
};

/** Ce qu'une remise à zéro rétablit. La grille, elle, garde ses corrections. */
type Preparation = Pick<
  MapEntity,
  "description" | "tokens" | "rooms" | "effects" | "weatherSettings"
> & { hasFog: boolean };

/** Les cartes d'avant ne le notaient pas : les deux images le disent. */
const isSameFog = (
  folder: string,
  progress: string | null,
  live: string | null
): boolean => {
  if (progress === null || live === null) return progress === live;
  try {
    return fs
      .readFileSync(path.join(folder, progress))
      .equals(fs.readFileSync(path.join(folder, live)));
  } catch (err) {
    // dans le doute, mieux vaut proposer de l'envoyer une fois de trop
    return false;
  }
};

const PREPARATION_FILE = "prepared.json";
const PREPARATION_FOG = "prepared.fog.png";

/** Ce qui suit un héros d'une carte à l'autre. */
type HeroVitals = HitPoints & {
  conditions: Array<string>;
  isAlive: boolean;
};

const HEROES_FILE = "heroes.json";

const isSameVitals = (a: HeroVitals, b: HeroVitals) =>
  a.hp === b.hp &&
  a.hpMax === b.hpMax &&
  a.isAlive === b.isAlive &&
  a.conditions.length === b.conditions.length &&
  a.conditions.every((id) => b.conditions.includes(id));

/** Héros d'une carte, par nom. Un nom porté deux fois ne désigne personne. */
const getHeroes = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): Map<string, HeroVitals> => {
  const heroes = new Map<string, HeroVitals>();
  const ambiguous = new Set<string>();
  const add = (rawName: string, vitals: HeroVitals) => {
    const name = normalizeCharacterName(rawName);
    if (name === "") return;
    if (heroes.has(name)) ambiguous.add(name);
    heroes.set(name, vitals);
  };
  for (const token of map.tokens ?? []) {
    if (!isHeroToken(map, token)) continue;
    add(token.label ?? "", {
      hp: token.hp ?? null,
      hpMax: token.hpMax ?? null,
      conditions: token.conditions ?? [],
      isAlive: token.isAlive !== false,
    });
  }
  for (const participant of map.combat.participants) {
    if (participant.tokenId !== null || participant.faction !== "hero") {
      continue;
    }
    add(participant.name, {
      hp: participant.hp,
      hpMax: participant.hpMax,
      conditions: participant.conditions,
      isAlive: !participant.isDown,
    });
  }
  ambiguous.forEach((name) => heroes.delete(name));
  return heroes;
};

/** La carte avec d'autres points de vie et états pour ces héros. */
const withHeroVitals = (
  map: { tokens: Array<any>; combat: CombatState },
  vitalsByName: ReadonlyMap<string, HeroVitals>
): Pick<MapEntity, "tokens" | "combat"> => {
  const heroes = getHeroes(map);
  const find = (rawName: string) => {
    const name = normalizeCharacterName(rawName);
    return heroes.has(name) ? vitalsByName.get(name) : undefined;
  };
  const downByTokenId = new Map<string, boolean>();
  const tokens = (map.tokens ?? []).map((token) => {
    const vitals = isHeroToken(map, token) ? find(token.label ?? "") : null;
    if (!vitals) return token;
    downByTokenId.set(token.id, !vitals.isAlive);
    return { ...token, ...vitals, conditions: [...vitals.conditions] };
  });
  const participants = map.combat.participants.map((participant) => {
    if (participant.tokenId !== null) {
      const isDown = downByTokenId.get(participant.tokenId);
      return isDown === undefined ? participant : { ...participant, isDown };
    }
    const vitals =
      participant.faction === "hero" ? find(participant.name) : undefined;
    return vitals
      ? {
          ...participant,
          hp: vitals.hp,
          hpMax: vitals.hpMax,
          conditions: [...vitals.conditions],
          isDown: !vitals.isAlive,
        }
      : participant;
  });
  return {
    tokens,
    combat: pruneTimers({ tokens, combat: { ...map.combat, participants } }),
  };
};

const getConditionsOf = (
  map: { tokens: Array<any> },
  participant: CombatParticipantEntity
): Array<string> =>
  (participant.tokenId !== null
    ? (map.tokens ?? []).find((token) => token.id === participant.tokenId)
        ?.conditions
    : undefined) ?? participant.conditions;

/** Ceux dont personne d'autre, dans cette liste, ne porte le nom. */
const byUniqueName = <T>(
  items: ReadonlyArray<T>,
  getName: (item: T) => string
): Map<string, T> => {
  const names = items.map((item) => normalizeCharacterName(getName(item)));
  return new Map(
    items.flatMap((item, index) => {
      const name = names[index];
      const isAlone = names.indexOf(name) === names.lastIndexOf(name);
      return name !== "" && isAlone ? [[name, item] as const] : [];
    })
  );
};

/**
 * Un participant sans token et un token libre du même nom sont le même
 * personnage, dans quelque ordre qu'ils soient arrivés : reliés, ils n'ont
 * qu'une jauge et qu'une liste d'états. Un nom porté deux fois ne relie
 * personne.
 */
const linkByName = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): Pick<MapEntity, "tokens" | "combat"> => {
  const { participants } = map.combat;
  const taken = new Set(participants.map(({ tokenId }) => tokenId));
  const freeTokens = byUniqueName(
    (map.tokens ?? []).filter((token) => !taken.has(token.id)),
    (token) => token.label ?? ""
  );
  const waiting = byUniqueName(
    participants.filter(({ tokenId }) => tokenId === null),
    ({ name }) => name
  );
  const participantByTokenId = new Map<string, CombatParticipantEntity>();
  const tokenByParticipantId = new Map<string, any>();
  waiting.forEach((participant, name) => {
    const token = freeTokens.get(name);
    if (!token) return;
    participantByTokenId.set(token.id, participant);
    tokenByParticipantId.set(participant.id, token);
  });
  if (tokenByParticipantId.size === 0) return map;
  return {
    tokens: map.tokens.map((token) => {
      const participant = participantByTokenId.get(token.id);
      if (!participant) return token;
      const { hp, hpMax, isHpShown, conditions, isDown } = participant;
      return {
        ...token,
        // ceux du combat, s'il en a : ce sont les plus récents
        ...(hpMax !== null ? { hp, hpMax } : {}),
        isHpShown: isHpShown ?? token.isHpShown ?? null,
        conditions: Array.from(
          new Set([...(token.conditions ?? []), ...conditions])
        ),
        isAlive: token.isAlive !== false && !isDown,
      };
    }),
    combat: {
      ...map.combat,
      participants: participants.map((participant) => {
        const token = tokenByParticipantId.get(participant.id);
        return token
          ? {
              ...participant,
              tokenId: token.id,
              isDown: participant.isDown || token.isAlive === false,
            }
          : participant;
      }),
    },
  };
};

/** Un état retiré à la main n'a plus de durée. */
const pruneTimers = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): CombatState => ({
  ...map.combat,
  participants: map.combat.participants.map((participant) =>
    participant.conditionTimers.length === 0
      ? participant
      : {
          ...participant,
          conditionTimers: participant.conditionTimers.filter((timer) =>
            getConditionsOf(map, participant).includes(timer.conditionId)
          ),
        }
  ),
});

/** Change les états de participants, là où ils sont enregistrés. */
const withConditions = (
  map: { tokens: Array<any>; combat: CombatState },
  change: (
    participant: CombatParticipantEntity,
    conditions: Array<string>
  ) => Array<string>
): Pick<MapEntity, "tokens" | "combat"> => {
  const byTokenId = new Map<string, Array<string>>();
  const participants = map.combat.participants.map((participant) => {
    const before = getConditionsOf(map, participant);
    const after = change(participant, before);
    if (after === before) return participant;
    if (
      participant.tokenId !== null &&
      (map.tokens ?? []).some((token) => token.id === participant.tokenId)
    ) {
      byTokenId.set(participant.tokenId, after);
      return participant;
    }
    return { ...participant, conditions: after };
  });
  return {
    combat: { ...map.combat, participants },
    tokens: (map.tokens ?? []).map((token) =>
      byTokenId.has(token.id)
        ? { ...token, conditions: byTokenId.get(token.id) }
        : token
    ),
  };
};

/** Le combat commence dès que plus aucun jet n'est attendu. */
const startIfReady = (combat: CombatState): CombatState => {
  if (
    combat.currentParticipantId !== null ||
    combat.participants.length === 0 ||
    isWaitingInitiative(combat)
  ) {
    return combat;
  }
  const { index } = findTurn(combat.participants, -1, 1);
  return {
    ...combat,
    currentParticipantId: combat.participants[index].id,
  };
};

type NewParticipant = {
  name: string;
  faction: CombatFaction;
  initiative: number;
  color: string;
  imageUrl: string | null;
  tokenId: string | null;
  isVisibleForPlayers: boolean;
  hp?: number | null;
  hpMax?: number | null;
  groupId?: string | null;
  isInitiativePending?: boolean;
};

const createParticipant = (
  map: { tokens: Array<any> },
  participant: NewParticipant
): CombatParticipantEntity => ({
  id: randomUUID(),
  name: participant.name,
  faction: participant.faction,
  initiative: participant.initiative,
  color: participant.color,
  imageUrl: participant.imageUrl && toStoredImageUrl(participant.imageUrl),
  tokenId: participant.tokenId,
  isVisibleForPlayers: participant.isVisibleForPlayers,
  isDown: isTokenDown(map, participant.tokenId),
  conditions: [],
  ...applyHitPoints(NO_HIT_POINTS, participant),
  isHpShown: null,
  groupId: participant.groupId ?? null,
  isInitiativePending: participant.isInitiativePending === true,
  conditionTimers: [],
});

/** Une carte déjà jouée avant que Navis ne garde les préparations n'en a pas. */
export const hasBeenProjected = (
  map: Pick<MapEntity, "preparedAt" | "fogLivePath">
) => map.preparedAt !== null || map.fogLivePath !== null;

export class Maps {
  private _maps: Array<MapEntity>;
  private _mapsDirectoryPath: string;
  private _heroes: Map<string, HeroVitals>;
  readonly bubbles = new TokenBubbles();
  /** Une carte a changé parce qu'un héros a changé sur une autre. */
  onHeroesSynced: (mapId: string) => void = () => undefined;
  private _processTask: <TReturnType = unknown>(
    operationIdentifier: string,
    process: () => unknown
  ) => Promise<TReturnType>;

  constructor({
    processTask,
    dataDirectory,
  }: {
    processTask: <TReturnType = unknown>(
      operationIdentifier: string,
      process: () => unknown
    ) => Promise<TReturnType>;
    dataDirectory: string;
  }) {
    this._mapsDirectoryPath = path.join(dataDirectory, "maps");
    fs.mkdirpSync(this._mapsDirectoryPath);
    this._processTask = processTask;
    this._maps = this._loadMaps();
    this._heroes = this._loadHeroes();
  }

  _loadHeroes(): Map<string, HeroVitals> {
    const file = path.join(this._mapsDirectoryPath, HEROES_FILE);
    if (!fs.pathExistsSync(file)) return new Map();
    try {
      return new Map(Object.entries(fs.readJsonSync(file)));
    } catch (err) {
      console.error(`[maps] Fiche des héros illisible :`, err);
      return new Map();
    }
  }

  /**
   * Retient les héros de cette carte, tels qu'ils viennent d'y changer.
   * `onlyNew` : ne rien changer à ceux que l'on suit déjà.
   */
  private _rememberHeroes(
    map: MapEntity,
    isConcerned: (name: string) => boolean = () => true,
    onlyNew = false
  ): Array<string> {
    const changed: Array<string> = [];
    getHeroes(map).forEach((vitals, name) => {
      const known = this._heroes.get(name);
      if (!isConcerned(name) || (known && onlyNew)) return;
      if (known && isSameVitals(known, vitals)) return;
      this._heroes.set(name, vitals);
      changed.push(name);
    });
    return changed;
  }

  /**
   * Donne aux autres cartes les points de vie et états de ces héros. Hors de
   * toute tâche en cours : chaque carte a la sienne.
   */
  private async _syncHeroes(names: ReadonlyArray<string>) {
    if (names.length === 0) return;
    await this._processTask("heroes", () =>
      writeFileSafely(
        path.join(this._mapsDirectoryPath, HEROES_FILE),
        toJson(Object.fromEntries(this._heroes))
      )
    );
    for (const map of [...this._maps]) {
      const isStale = () => {
        const heroes = getHeroes(map);
        return names.some((name) => {
          const vitals = heroes.get(name);
          const known = this._heroes.get(name);
          return vitals && known && !isSameVitals(vitals, known);
        });
      };
      if (!isStale()) continue;
      await this._processTask(`map:${map.id}`, async () => {
        if (this.get(map.id) !== map || !isStale()) return;
        await this._updateMapSettings(map, withHeroVitals(map, this._heroes));
      });
      this.onHeroesSynced(map.id);
    }
  }

  /** Avant de projeter une carte : les héros y arrivent comme ils étaient. */
  async bringHeroes(fromMapId: string | null, toMapId: string) {
    if (fromMapId === toMapId) return;
    const from = fromMapId === null ? null : this.get(fromMapId);
    const to = this.get(toMapId);
    if (!to) return;
    const names = [
      ...(from ? this._rememberHeroes(from, undefined, true) : []),
      ...this._rememberHeroes(to, undefined, true),
    ];
    await this._syncHeroes(names);
  }

  /** Repos : les héros de cette carte retrouvent leurs forces, partout. */
  async restHeroes(mapId: string) {
    let names: Array<string> = [];
    const map = await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const rested = new Map<string, HeroVitals>();
      getHeroes(map).forEach(({ hpMax }, name) =>
        rested.set(name, { hp: hpMax, hpMax, conditions: [], isAlive: true })
      );
      await this._updateMapSettings(map, withHeroVitals(map, rested));
      names = this._rememberHeroes(map);
      return map;
    });
    await this._syncHeroes(names);
    return map;
  }

  private async _writePreparation(map: MapEntity) {
    const folder = this._buildMapFolderPath(map.id);
    const fogPath = path.join(folder, PREPARATION_FOG);
    const preparation: Preparation = {
      description: map.description,
      tokens: map.tokens,
      rooms: map.rooms,
      effects: map.effects,
      weatherSettings: map.weatherSettings,
      hasFog: map.fogProgressPath !== null,
    };
    if (map.fogProgressPath) {
      await fs.copy(path.join(folder, map.fogProgressPath), fogPath);
    } else {
      await fs.remove(fogPath);
    }
    await writeFileSafely(
      path.join(folder, PREPARATION_FILE),
      toJson(preparation)
    );
    return { preparedAt: Date.now() };
  }

  /** Fait de l'état actuel le point de départ de la carte. */
  async savePreparation(id: string) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this.get(id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      return await this._updateMapSettings(
        map,
        await this._writePreparation(map)
      );
    });
  }

  /** Remet la carte comme elle était avant d'être jouée. */
  async resetToPreparation(id: string, isLive: boolean) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this.get(id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      if (map.preparedAt === null) {
        throw new Error("Cette carte n'a pas de préparation enregistrée.");
      }
      const folder = this._buildMapFolderPath(id);
      const { hasFog, ...preparation }: Preparation = await fs.readJson(
        path.join(folder, PREPARATION_FILE)
      );
      const restoreFog = async (fileName: string) => {
        const target = path.join(folder, fileName);
        if (!hasFog) {
          await fs.remove(target);
          return null;
        }
        await fs.copy(path.join(folder, PREPARATION_FOG), target);
        return fileName;
      };
      const fogProgressPath = await restoreFog("fog.progress.png");
      const fogLivePath = await restoreFog("fog.live.png");
      return await this._updateMapSettings(map, {
        ...preparation,
        // absents des préparations plus anciennes
        effects: prepareEffects(preparation.effects),
        // les héros, eux, gardent leurs blessures
        ...withHeroVitals(
          {
            tokens: preparation.tokens.map(prepareToken),
            combat: { ...DEFAULT_COMBAT, participants: [] },
          },
          this._heroes
        ),
        fogProgressPath,
        fogProgressRevision: randomUUID(),
        fogLivePath: isLive ? fogLivePath : null,
        fogLiveRevision: randomUUID(),
        isFogSent: isLive || !hasFog,
        // hors de chez les joueurs, la suite de la préparation comptera aussi
        preparedAt: isLive ? map.preparedAt : null,
        resetRevision: map.resetRevision + 1,
      });
    });
  }

  /** Première projection : la préparation est mise de côté. */
  private async _keepPreparation(map: MapEntity, isFirstTime: boolean) {
    return isFirstTime
      ? await this._updateMapSettings(map, await this._writePreparation(map))
      : map;
  }

  _buildMapFolderPath(mapId: string) {
    return path.join(this._mapsDirectoryPath, mapId);
  }

  private async _copyFile(from: string, to: string) {
    await fs.copy(from, `${to}.tmp`);
    await fs.rename(`${to}.tmp`, to);
  }

  private _getSettingsPath(mapId: string) {
    return path.join(this._buildMapFolderPath(mapId), "settings.json");
  }

  _loadMaps() {
    const mapDirectories = fs
      .readdirSync(this._mapsDirectoryPath)
      .filter(junk.not)
      .map((id) => this._buildMapFolderPath(id))
      .filter(isDirectory);

    const maps: Array<MapEntity> = [];

    for (const directory of mapDirectories) {
      try {
        maps.push(this._loadMap(directory));
      } catch (err) {
        // une carte abîmée ne doit pas empêcher Navis de démarrer ; son
        // dossier reste en place
        console.error(
          `[maps] Carte illisible, laissée de côté : ${directory}`,
          err
        );
      }
    }

    return maps;
  }

  private _loadMap(directory: string): MapEntity {
    const rawMap: LegacyMapEntity | MapEntity = JSON.parse(
      fs.readFileSync(path.join(directory, "settings.json"), "utf-8")
    );
    if (typeof rawMap?.id !== "string" || typeof rawMap.mapPath !== "string") {
      throw new Error("Ce ne sont pas les réglages d'une carte.");
    }
    return {
      id: rawMap.id,
      title: rawMap.title,
      description:
        "description" in rawMap ? (rawMap.description as string) ?? "" : "",
      mapPath: rawMap.mapPath,
      fogProgressPath: rawMap.fogProgressPath ?? null,
      fogLivePath: rawMap.fogLivePath ?? null,
      showGrid: rawMap.showGrid ?? false,
      showGridToPlayers: rawMap.showGridToPlayers ?? false,
      grid: prepareGrid(
        rawMap.grid,
        "gridColor" in rawMap ? rawMap.gridColor : null
      ),
      tokens:
        "tokens" in rawMap && Array.isArray(rawMap.tokens)
          ? rawMap.tokens.filter(isObject).map(prepareToken)
          : [],
      fogProgressRevision:
        "fogProgressRevision" in rawMap
          ? rawMap.fogProgressRevision
          : randomUUID(),
      fogLiveRevision:
        "fogLiveRevision" in rawMap ? rawMap.fogLiveRevision : randomUUID(),
      isFogSent:
        "isFogSent" in rawMap && typeof rawMap.isFogSent === "boolean"
          ? rawMap.isFogSent
          : isSameFog(
              directory,
              rawMap.fogProgressPath ?? null,
              rawMap.fogLivePath ?? null
            ),
      mediaType:
        "mediaType" in rawMap && rawMap.mediaType ? rawMap.mediaType : "image",
      weatherSettings:
        "weatherSettings" in rawMap && rawMap.weatherSettings
          ? normalizeWeatherSettings(
              rawMap.weatherSettings as Partial<WeatherSettings>
            )
          : normalizeWeatherSettings(null),
      rooms: prepareRooms("rooms" in rawMap ? rawMap.rooms : null),
      effects: prepareEffects("effects" in rawMap ? rawMap.effects : null),
      folder:
        "folder" in rawMap && typeof rawMap.folder === "string"
          ? rawMap.folder
          : null,
      combat: prepareCombat(
        "combat" in rawMap
          ? (rawMap.combat as { [key: string]: unknown })
          : null
      ),
      preparedAt:
        "preparedAt" in rawMap && typeof rawMap.preparedAt === "number"
          ? rawMap.preparedAt
          : null,
      resetRevision:
        "resetRevision" in rawMap && typeof rawMap.resetRevision === "number"
          ? rawMap.resetRevision
          : 0,
    };
  }

  getBasePath(map: { id: string }) {
    return path.join(this._mapsDirectoryPath, map.id);
  }

  getAll() {
    return this._maps;
  }

  get(id: string) {
    return this._maps.find((map) => map.id === id) ?? null;
  }

  async createMap({
    title,
    filePath,
    fileExtension,
    mediaType = "image",
    folder = null,
  }: {
    title: string;
    folder?: string | null;
    filePath: string;
    fileExtension: string | null;
    mediaType?: MediaType;
  }) {
    const id = randomUUID();
    return this._processTask<MapEntity>(`map:${id}`, async () => {
      await fs.mkdirp(this._buildMapFolderPath(id));
      const mapPath = `map${fileExtension ? `.${fileExtension}` : ``}`;
      const map: MapEntity = {
        id,
        title,
        description: "",
        // automatically saved after interaction
        fogProgressPath: null,
        // progress becomes live when DM publishes map
        fogLivePath: null,
        mapPath,
        grid: null,
        showGrid: false,
        showGridToPlayers: false,
        tokens: [],
        fogProgressRevision: randomUUID(),
        fogLiveRevision: randomUUID(),
        isFogSent: true,
        mediaType,
        weatherSettings: { ...DEFAULT_WEATHER },
        combat: { ...DEFAULT_COMBAT, participants: [] },
        rooms: [],
        effects: [],
        folder,
        preparedAt: null,
        resetRevision: 0,
      };

      await fs.move(filePath, path.join(this._buildMapFolderPath(id), mapPath));
      await writeFileSafely(this._getSettingsPath(id), toJson(map));

      this._maps.push(map);

      return map;
    });
  }

  async createMapFromUrl({
    title,
    videoUrl,
    folder = null,
  }: {
    title: string;
    folder?: string | null;
    videoUrl: string;
  }) {
    const id = randomUUID();
    return this._processTask<MapEntity>(`map:${id}`, async () => {
      await fs.mkdirp(this._buildMapFolderPath(id));
      const map: MapEntity = {
        id,
        title,
        description: "",
        fogProgressPath: null,
        fogLivePath: null,
        mapPath: videoUrl,
        grid: null,
        showGrid: false,
        showGridToPlayers: false,
        tokens: [],
        fogProgressRevision: randomUUID(),
        fogLiveRevision: randomUUID(),
        isFogSent: true,
        mediaType: "video-url",
        weatherSettings: { ...DEFAULT_WEATHER },
        combat: { ...DEFAULT_COMBAT, participants: [] },
        rooms: [],
        effects: [],
        folder,
        preparedAt: null,
        resetRevision: 0,
      };

      await writeFileSafely(this._getSettingsPath(id), toJson(map));

      this._maps.push(map);
      return map;
    });
  }

  async _updateMapSettings(map: MapEntity, data: Partial<MapEntity>) {
    Object.assign(map, data);

    await writeFileSafely(this._getSettingsPath(map.id), toJson(map));

    return map;
  }

  async updateMapSettings(id: string, data: Partial<MapEntity>) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      return await this._updateMapSettings(map, data);
    });
  }

  async updateFogProgressImage(id: string, filePath: string) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }

      const fogProgressPath = "fog.progress.png";
      await replaceFile(
        filePath,
        path.join(this._buildMapFolderPath(map.id), fogProgressPath)
      );
      return await this._updateMapSettings(map, {
        fogProgressPath,
        fogProgressRevision: randomUUID(),
        isFogSent: false,
      });
    });
  }

  /** Montre aux joueurs le brouillard tel que le MJ l'a enregistré. */
  async publishSavedFog(id: string) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      const folder = this._buildMapFolderPath(map.id);
      const livePath = path.join(folder, "fog.live.png");
      const isFirstTime = !hasBeenProjected(map);
      if (!map.fogProgressPath) {
        await fs.remove(livePath);
        await this._updateMapSettings(map, {
          fogLivePath: null,
          fogLiveRevision: randomUUID(),
          isFogSent: true,
        });
        return await this._keepPreparation(map, isFirstTime);
      }
      await this._copyFile(path.join(folder, map.fogProgressPath), livePath);
      await this._updateMapSettings(map, {
        fogLivePath: "fog.live.png",
        fogLiveRevision: randomUUID(),
        isFogSent: true,
      });
      return await this._keepPreparation(map, isFirstTime);
    });
  }

  async updateFogLiveImage(id: string, filePath: string) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }

      const isFirstTime = !hasBeenProjected(map);
      const newMapData = {
        fogLivePath: "fog.live.png",
        fogProgressPath: "fog.progress.png",
        fogLiveRevision: randomUUID(),
        isFogSent: true,
      };

      const folder = this._buildMapFolderPath(map.id);
      const progressPath = path.join(folder, newMapData.fogProgressPath);
      await replaceFile(filePath, progressPath);
      await this._copyFile(
        progressPath,
        path.join(folder, newMapData.fogLivePath)
      );
      await this._updateMapSettings(map, newMapData);

      return await this._keepPreparation(map, isFirstTime);
    });
  }

  async updateMapImage(
    id: string,
    {
      filePath,
      fileExtension,
    }: { filePath: string; fileExtension: string | null }
  ) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      const folder = this._buildMapFolderPath(map.id);
      // une carte YouTube n'a pas de fichier : `mapPath` est son adresse
      const previous = map.mediaType === "video-url" ? null : map.mapPath;

      const fileName = `map${fileExtension ? `.${fileExtension}` : ``}`;
      await replaceFile(filePath, path.join(folder, fileName));

      const mediaType = fileExtension
        ? getMediaTypeFromExtension(fileExtension) ?? "image"
        : "image";

      const result = await this._updateMapSettings(map, {
        mapPath: fileName,
        mediaType,
      });
      if (previous && previous !== fileName) {
        await fs.remove(path.join(folder, previous));
      }
      return result;
    });
  }

  async addTokens(
    mapId: string,
    tokens: Array<{
      x?: number | null;
      y?: number | null;
      radius?: null | number;
      color?: string | null;
      label?: string | null;
      isLocked?: boolean | null;
      isVisibleForPlayers?: boolean | null;
      isMovableByPlayers?: boolean | null;
      type?: "entity" | null;
      tokenImageId?: null | string;
      rotation?: number | null;
      tokenType?: TokenType | null;
      isAlive?: boolean | null;
      imageUrl?: string | null;
      lightType?: string | null;
      lightRadius?: number | null;
      visionRadius?: number | null;
      visionMemory?: boolean | null;
      conditions?: ReadonlyArray<string> | null;
      hp?: number | null;
      hpMax?: number | null;
      showHpToPlayers?: boolean | null;
      /** Autant d'exemplaires numérotés, posés côte à côte. */
      copies?: number | null;
    }>
  ) {
    return await this._processTask<{ tokens: Array<any> }>(
      `map:${mapId}`,
      async () => {
        const map = this.get(mapId);
        if (!map) {
          throw new Error(`Map with id "${mapId}" not found.`);
        }
        const newTokens = [];

        const labels = map.tokens.map((token): string => token.label ?? "");
        const expanded = tokens.flatMap(({ copies, ...props }) => {
          const count = Math.min(MAX_COPIES, Math.max(1, copies ?? 1));
          if (count === 1) return [props];
          const radius = props.radius ?? (map.grid?.columnWidth ?? 50) / 2;
          const columns = Math.ceil(Math.sqrt(count));
          const rows = Math.ceil(count / columns);
          const spacing = radius * 2.2;
          return numberNames(props.label ?? "A", count, labels).map(
            (label, index) => ({
              ...props,
              label,
              x:
                (props.x ?? 0) +
                ((index % columns) - (columns - 1) / 2) * spacing,
              y:
                (props.y ?? 0) +
                (Math.floor(index / columns) - (rows - 1) / 2) * spacing,
            })
          );
        });

        for (const props of expanded) {
          const token = {
            id: randomUUID(),
            x: props.x ?? 0,
            y: props.y ?? 0,
            radius: props.radius ?? (map.grid?.columnWidth ?? 50) / 2,
            color: props.color ?? "red",
            label: props.label ?? "A",
            isVisibleForPlayers: props.isVisibleForPlayers ?? false,
            isMovableByPlayers: props.isMovableByPlayers ?? false,
            isLocked: props.isLocked ?? false,
            type: props.type ?? "entity",
            tokenImageId: props.tokenImageId ?? null,
            rotation: props.rotation ?? 0,
            tokenType: props.tokenType ?? "marker",
            isAlive: props.isAlive ?? true,
            imageUrl: props.imageUrl ? toStoredImageUrl(props.imageUrl) : null,
            conditions: sanitizeConditions(props.conditions) ?? [],
            lightType: sanitizeLightType(props.lightType),
            lightRadius: sanitizeLightRadius(props.lightRadius) ?? 4,
            visionRadius: sanitizeVisionRadius(props.visionRadius) ?? 0,
            visionMemory: props.visionMemory ?? true,
            ...applyHitPoints(NO_HIT_POINTS, props),
            ...(typeof props.showHpToPlayers === "boolean"
              ? toHitPointsChoice(
                  props.tokenType === "character",
                  props.showHpToPlayers
                )
              : { isHpShown: null }),
          };

          newTokens.push(token);
        }

        // déjà dans le combat, il y retrouve sa place
        const linked = linkByName({
          tokens: [...map.tokens, ...newTokens],
          combat: map.combat,
        });
        // un héros posé arrive dans l'état où il est sur les autres cartes
        const arrivals = new Set<string>(newTokens.map((token) => token.id));
        const synced = withHeroVitals(linked, this._heroes);
        const allTokens = linked.tokens.map((token, index) =>
          arrivals.has(token.id) ? synced.tokens[index] : token
        );
        await this._updateMapSettings(map, {
          tokens: allTokens,
          combat: {
            ...linked.combat,
            participants: linked.combat.participants.map((participant) =>
              participant.tokenId !== null && arrivals.has(participant.tokenId)
                ? {
                    ...participant,
                    isDown: isTokenDown(
                      { tokens: allTokens },
                      participant.tokenId
                    ),
                  }
                : participant
            ),
          },
        });

        return {
          map,
          tokens: map.tokens.filter((token) => arrivals.has(token.id)),
        };
      }
    );
  }

  async updateToken(
    mapId: string,
    tokenId: string,
    {
      type,
      x,
      y,
      radius,
      color,
      label,
      isVisibleForPlayers,
      isLocked,
      isMovableByPlayers,
      title,
      description,
      reference,
      tokenImageId,
      rotation,
      tokenType,
      isAlive,
      imageUrl,
      conditions,
      lightType,
      lightRadius,
      visionRadius,
      visionMemory,
      hp,
      hpMax,
      showHpToPlayers,
    }: {
      type?: string;
      x?: number;
      y?: number;
      radius?: number;
      color?: number;
      label?: string;
      isVisibleForPlayers?: boolean;
      isLocked?: boolean;
      isMovableByPlayers?: boolean;
      title?: string;
      description?: string;
      reference?:
        | null
        | undefined
        | {
            type: string;
            id: string;
          };
      tokenImageId?: null | string;
      rotation?: number;
      tokenType?: TokenType;
      isAlive?: boolean;
      imageUrl?: string | null;
      conditions?: unknown;
      lightType?: unknown;
      lightRadius?: unknown;
      visionRadius?: unknown;
      visionMemory?: unknown;
      hp?: unknown;
      hpMax?: unknown;
      showHpToPlayers?: unknown;
    }
  ) {
    let changedHeroes: Array<string> = [];
    const result = await this._processTask<{ map: MapEntity; token: unknown }>(
      `map:${mapId}`,
      async () => {
        const map = this.get(mapId);
        if (!map) {
          throw new Error(`Map with id "${mapId}" not found.`);
        }
        const token = (map.tokens || []).find((token) => token.id === tokenId);

        if (!token) {
          throw new Error(
            `Token with id "${tokenId}" does not exist on map with id "${mapId}".`
          );
        }

        if (type !== undefined) {
          token.type = type;
        }
        if (isLocked !== undefined) {
          token.isLocked = isLocked;
        }
        if (title !== undefined) {
          token.title = title;
        }
        if (description !== undefined) {
          token.description = description;
        }
        token.x = sanitizeCoordinate(x) ?? token.x;
        token.y = sanitizeCoordinate(y) ?? token.y;
        token.radius = sanitizeNumber(radius) ?? token.radius;
        if (color !== undefined) {
          token.color = color;
        }
        if (label !== undefined) {
          token.label = label;
        }
        if (isVisibleForPlayers !== undefined) {
          token.isVisibleForPlayers = isVisibleForPlayers;
        }
        if (isMovableByPlayers !== undefined) {
          token.isMovableByPlayers = isMovableByPlayers;
        }
        if (reference !== undefined) {
          if (reference === null) {
            token.reference = null;
          } else {
            token.reference = reference = {
              type: reference.type,
              id: reference.id,
            };
          }
        }
        if (tokenImageId !== undefined) {
          token.tokenImageId = tokenImageId;
        }
        token.rotation = sanitizeNumber(rotation) ?? token.rotation;
        if (tokenType !== undefined) {
          token.tokenType = tokenType;
        }
        const previousHitPoints: HitPoints = {
          hp: token.hp ?? null,
          hpMax: token.hpMax ?? null,
        };
        const hitPoints = applyHitPoints(previousHitPoints, { hp, hpMax });
        token.hp = hitPoints.hp;
        token.hpMax = hitPoints.hpMax;
        if (typeof showHpToPlayers === "boolean") {
          Object.assign(
            token,
            toHitPointsChoice(isHeroToken(map, token), showHpToPlayers)
          );
        }
        if (isAlive === undefined) {
          const isDown = getDownFromHitPoints(previousHitPoints, hitPoints);
          if (isDown !== undefined) isAlive = !isDown;
        }
        if (isAlive !== undefined) {
          token.isAlive = isAlive;
        }
        if (imageUrl !== undefined) {
          token.imageUrl = imageUrl && toStoredImageUrl(imageUrl);
        }
        const nextConditions = sanitizeConditions(conditions);
        if (nextConditions !== undefined) {
          token.conditions = nextConditions;
        }
        if (lightType !== undefined) {
          token.lightType = sanitizeLightType(lightType);
        }
        const nextLightRadius = sanitizeLightRadius(lightRadius);
        if (nextLightRadius !== undefined) {
          token.lightRadius = nextLightRadius;
        }
        const nextVisionRadius = sanitizeVisionRadius(visionRadius);
        if (nextVisionRadius !== undefined) {
          token.visionRadius = nextVisionRadius;
        }
        if (typeof visionMemory === "boolean") {
          token.visionMemory = visionMemory;
        }

        // Keep the linked combat participant in sync: visibility and
        // alive/down state are mirrored between a token and its participant.
        let combat = map.combat;
        if (
          (isVisibleForPlayers !== undefined || isAlive !== undefined) &&
          combat?.participants?.some(
            (participant) => participant.tokenId === tokenId
          )
        ) {
          combat = {
            ...combat,
            participants: combat.participants.map((participant) =>
              participant.tokenId === tokenId
                ? {
                    ...participant,
                    ...(isVisibleForPlayers !== undefined
                      ? { isVisibleForPlayers }
                      : {}),
                    ...(isAlive !== undefined ? { isDown: !isAlive } : {}),
                  }
                : participant
            ),
          };
        }

        const isRenamed = label !== undefined || tokenType !== undefined;
        const hasNewVitals =
          hp !== undefined ||
          hpMax !== undefined ||
          conditions !== undefined ||
          isAlive !== undefined;
        const updatedMap = await this._updateMapSettings(map, {
          tokens: map.tokens,
          combat: pruneTimers({ tokens: map.tokens, combat }),
        });
        const name = normalizeCharacterName(token.label ?? "");
        const known = this._heroes.get(name);
        if (hasNewVitals) {
          changedHeroes = this._rememberHeroes(map, (other) => other === name);
        } else if (isRenamed && known) {
          // il vient de prendre le nom d'un héros que l'on suit
          await this._updateMapSettings(
            map,
            withHeroVitals(map, new Map([[name, known]]))
          );
        }

        return {
          map: updatedMap,
          token: map.tokens.find((token) => token.id === tokenId),
        };
      }
    );
    await this._syncHeroes(changedHeroes);
    return result;
  }

  async updateManyTokens(
    mapId: string,
    tokenIds: Set<string>,
    props: {
      color: string | undefined;
      isVisibleForPlayers: boolean | undefined;
      isMovableByPlayers: boolean | undefined;
      tokenImageId: string | null | undefined;
      rotation: number | undefined;
      tokenType: TokenType | undefined;
      isAlive: boolean | undefined;
      imageUrl: string | null | undefined;
    }
  ) {
    let changedHeroes: Array<string> = [];
    await this._processTask(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        return;
      }

      const affectedTokens: Array<any> = [];

      (map.tokens || []).forEach((token) => {
        if (tokenIds.has(token.id)) {
          affectedTokens.push(token);
        }
      });

      if (affectedTokens.length === 0) {
        return;
      }

      for (const token of affectedTokens) {
        if (props.color != null) {
          token.color = props.color;
        }
        if (props.isVisibleForPlayers != null) {
          token.isVisibleForPlayers = props.isVisibleForPlayers;
        }
        if (props.isMovableByPlayers != null) {
          token.isMovableByPlayers = props.isMovableByPlayers;
        }
        if (props.tokenImageId !== undefined) {
          token.tokenImageId = props.tokenImageId;
        }
        if (props.rotation !== undefined) {
          token.rotation = props.rotation;
        }
        if (props.tokenType !== undefined) {
          token.tokenType = props.tokenType;
        }
        if (props.isAlive !== undefined) {
          token.isAlive = props.isAlive;
        }
        if (props.imageUrl !== undefined) {
          token.imageUrl = props.imageUrl && toStoredImageUrl(props.imageUrl);
        }
      }

      // Keep the linked combat participants in sync: visibility and
      // alive/down state are mirrored between tokens and participants.
      let combat = map.combat;
      if (
        (props.isVisibleForPlayers != null || props.isAlive !== undefined) &&
        combat?.participants?.some(
          (participant) =>
            participant.tokenId !== null && tokenIds.has(participant.tokenId)
        )
      ) {
        combat = {
          ...combat,
          participants: combat.participants.map((participant) =>
            participant.tokenId !== null && tokenIds.has(participant.tokenId)
              ? {
                  ...participant,
                  ...(props.isVisibleForPlayers != null
                    ? { isVisibleForPlayers: props.isVisibleForPlayers }
                    : {}),
                  ...(props.isAlive !== undefined
                    ? { isDown: !props.isAlive }
                    : {}),
                }
              : participant
          ),
        };
      }

      await this._updateMapSettings(map, {
        tokens: map.tokens,
        combat,
      });
      if (props.isAlive !== undefined) {
        const names = affectedTokens.map((token) =>
          normalizeCharacterName(token.label ?? "")
        );
        changedHeroes = this._rememberHeroes(map, (name) =>
          names.includes(name)
        );
      }
    });
    await this._syncHeroes(changedHeroes);
  }

  async removeTokensById(mapId: string, tokenIds: Set<string>) {
    return await this._processTask<Set<string>>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const tokens = (map.tokens || []).filter(
        (token) => tokenIds.has(token.id) === false
      );
      // sans son token, un participant garde ses points de vie et ses états
      const combat: CombatState = {
        ...map.combat,
        participants: getCombatWithHitPoints(map).participants.map(
          (participant) =>
            participant.tokenId !== null && tokenIds.has(participant.tokenId)
              ? { ...participant, tokenId: null }
              : participant
        ),
      };
      await this._updateMapSettings(map, { tokens, combat });
      return tokenIds;
    });
  }

  async combatStart(mapId: string, participants: Array<NewParticipant>) {
    let changedHeroes: Array<string> = [];
    const result = await this._processTask<MapEntity>(
      `map:${mapId}`,
      async () => {
        const map = this.get(mapId);
        if (!map) {
          throw new Error(`Map with id "${mapId}" not found.`);
        }

        const { participants: newParticipants } = linkByName({
          tokens: map.tokens,
          combat: {
            ...DEFAULT_COMBAT,
            participants: participants.map((participant) =>
              createParticipant(map, participant)
            ),
          },
        }).combat;
        // les points de vie saisis au lancement vont sur les tokens
        const hitPointsByTokenId = new Map(
          newParticipants
            .filter((participant) => participant.hpMax !== null)
            .map(({ tokenId, hp, hpMax }) => [tokenId, { hp, hpMax }] as const)
        );
        const tokens = map.tokens.map((token) => ({
          ...token,
          ...hitPointsByTokenId.get(token.id),
        }));
        const combat = startIfReady({
          isActive: true,
          round: 1,
          currentParticipantId: null,
          participants: sortByInitiative(newParticipants),
          expirations: [],
        });
        const withHitPoints = { tokens, combat };
        await this._updateMapSettings(map, withHitPoints);
        // un héros sans token retrouve ses points de vie, s'il n'en a pas reçu
        const missing = new Map(
          Array.from(this._heroes).filter(
            ([name]) => getHeroes(map).get(name)?.hpMax === null
          )
        );
        if (missing.size > 0) {
          await this._updateMapSettings(map, withHeroVitals(map, missing));
        }
        changedHeroes = this._rememberHeroes(
          map,
          (name) => getHeroes(map).get(name)?.hpMax != null
        );
        return map;
      }
    );
    await this._syncHeroes(changedHeroes);
    return result;
  }

  async combatAddParticipant(
    mapId: string,
    participant: NewParticipant,
    copies = 1
  ) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const count = Math.min(MAX_COPIES, Math.max(1, Math.round(copies)));
      const groupId = count > 1 ? randomUUID() : null;
      const arrivals = numberNames(
        participant.name,
        count,
        map.combat.participants.map((existing) => existing.name)
      ).map((name) =>
        createParticipant(map, { ...participant, name, groupId })
      );

      const participants = [...map.combat.participants];
      const insertIndex = participants.findIndex(
        (existing) =>
          existing.isInitiativePending ||
          existing.initiative < participant.initiative
      );
      participants.splice(
        insertIndex === -1 ? participants.length : insertIndex,
        0,
        ...arrivals
      );

      const { tokens, combat } = linkByName({
        tokens: map.tokens,
        combat: startIfReady({
          ...map.combat,
          participants: gatherGroups(participants),
        }),
      });
      const known = new Map(
        arrivals.flatMap(({ name, hpMax }) => {
          const key = normalizeCharacterName(name);
          const vitals = this._heroes.get(key);
          return vitals && hpMax === null ? [[key, vitals] as const] : [];
        })
      );
      return await this._updateMapSettings(
        map,
        known.size > 0
          ? withHeroVitals({ tokens, combat }, known)
          : { tokens, combat }
      );
    });
  }

  /** Le jet d'un joueur, attendu avant le premier tour. */
  async combatSetInitiative(
    mapId: string,
    participantId: string,
    initiative: number
  ) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      return await this._updateMapSettings(map, {
        combat: startIfReady({
          ...map.combat,
          participants: placeByInitiative(
            map.combat.participants.map((participant) =>
              participant.id === participantId &&
              participant.isInitiativePending
                ? { ...participant, initiative, isInitiativePending: false }
                : participant
            ),
            participantId
          ),
        }),
      });
    });
  }

  /** Lance les dés pour ceux qui n'ont pas répondu, et commence. */
  async combatFinishInitiative(mapId: string, roll: () => number) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      return await this._updateMapSettings(map, {
        combat: startIfReady({
          ...map.combat,
          participants: sortByInitiative(
            map.combat.participants.map((participant) =>
              participant.isInitiativePending
                ? {
                    ...participant,
                    initiative: roll(),
                    isInitiativePending: false,
                  }
                : participant
            )
          ),
        }),
      });
    });
  }

  /** `turns` : fins de tour avant que l'état ne tombe ; null, sans limite. */
  async combatSetConditionTimer(
    mapId: string,
    participantId: string,
    conditionId: string,
    turns: number | null
  ) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const participants = map.combat.participants.map((participant) =>
        participant.id === participantId &&
        getConditionsOf(map, participant).includes(conditionId)
          ? {
              ...participant,
              conditionTimers: [
                ...participant.conditionTimers.filter(
                  (timer) => timer.conditionId !== conditionId
                ),
                ...(turns === null
                  ? []
                  : [
                      {
                        conditionId,
                        remaining: Math.min(
                          MAX_CONDITION_TURNS,
                          Math.max(1, Math.round(turns))
                        ),
                      },
                    ]),
              ],
            }
          : participant
      );
      return await this._updateMapSettings(map, {
        combat: { ...map.combat, participants },
      });
    });
  }

  async combatRemoveParticipant(mapId: string, participantId: string) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const removedIndex = map.combat.participants.findIndex(
        (participant) => participant.id === participantId
      );
      if (removedIndex === -1) {
        return map;
      }

      const participants = map.combat.participants.filter(
        (participant) => participant.id !== participantId
      );

      const removed = map.combat.participants[removedIndex];
      let currentParticipantId = map.combat.currentParticipantId;
      if (currentParticipantId === participantId) {
        // le reste de son groupe finit le tour
        currentParticipantId =
          (
            participants.find((other) => isSameTurn(other, removed)) ??
            participants[removedIndex % participants.length]
          )?.id ?? null;
      }

      const combat = startIfReady({
        ...map.combat,
        currentParticipantId,
        participants,
      });

      return await this._updateMapSettings(map, { combat });
    });
  }

  async combatReorderParticipants(mapId: string, orderedIds: Array<string>) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const byId = new Map(
        map.combat.participants.map((participant) => [
          participant.id,
          participant,
        ])
      );
      const reordered = orderedIds
        .map((id) => byId.get(id))
        .filter((participant): participant is CombatParticipantEntity =>
          Boolean(participant)
        );

      const combat: CombatState = {
        ...map.combat,
        // un participant oublié dans la liste ne doit pas disparaître
        participants: gatherGroups([
          ...reordered,
          ...map.combat.participants.filter(
            (participant) => !orderedIds.includes(participant.id)
          ),
        ]),
      };

      return await this._updateMapSettings(map, { combat });
    });
  }

  /**
   * `expectedParticipantId` : ne rien faire si ce n'est plus son tour (le MJ
   * et le joueur ont pu appuyer en même temps).
   */
  async combatNextTurn(mapId: string, expectedParticipantId?: string) {
    return await this._changeTurn(mapId, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const { participants } = map.combat;
      if (
        participants.length === 0 ||
        isWaitingInitiative(map.combat) ||
        (expectedParticipantId !== undefined &&
          expectedParticipantId !== map.combat.currentParticipantId)
      ) {
        return map;
      }

      const currentIndex = participants.findIndex(
        (participant) => participant.id === map.combat.currentParticipantId
      );
      const next = findTurn(participants, currentIndex, 1);
      const nextIndex = next.index;
      const wrapsToStart = currentIndex !== -1 && next.wraps;

      // ceux qui finissent leur tour : leurs états à durée limitée avancent
      const current = participants[currentIndex];
      const expirations: Array<Expiration> = [];
      const expiredById = new Map<string, Array<string>>();
      const ticked = participants.map((participant) => {
        if (!current || !isSameTurn(participant, current)) return participant;
        const { timers, expired } = tickTimers(participant.conditionTimers);
        expiredById.set(participant.id, expired);
        for (const conditionId of expired) {
          expirations.push({
            participantId: participant.id,
            name: participant.name,
            conditionId,
          });
        }
        return { ...participant, conditionTimers: timers };
      });

      return await this._updateMapSettings(
        map,
        withConditions(
          {
            tokens: map.tokens,
            combat: {
              ...map.combat,
              round: wrapsToStart ? map.combat.round + 1 : map.combat.round,
              currentParticipantId: participants[nextIndex].id,
              participants: ticked,
              expirations,
            },
          },
          (participant, conditions) => {
            const expired = expiredById.get(participant.id) ?? [];
            return expired.length === 0
              ? conditions
              : conditions.filter((id) => !expired.includes(id));
          }
        )
      );
    });
  }

  /** Un état qui commence ou finit suit le héros sur les autres cartes. */
  private async _changeTurn(
    mapId: string,
    change: () => Promise<MapEntity>
  ): Promise<MapEntity> {
    let changedHeroes: Array<string> = [];
    const result = await this._processTask<MapEntity>(
      `map:${mapId}`,
      async () => {
        const before = this.get(mapId);
        const heroes = before ? getHeroes(before) : new Map();
        const map = await change();
        getHeroes(map).forEach((vitals, name) => {
          const previous = heroes.get(name);
          if (!previous || isSameVitals(previous, vitals)) return;
          changedHeroes.push(
            ...this._rememberHeroes(map, (other) => other === name)
          );
        });
        return map;
      }
    );
    await this._syncHeroes(changedHeroes);
    return result;
  }

  async combatPreviousTurn(mapId: string) {
    return await this._changeTurn(mapId, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const { participants } = map.combat;
      if (participants.length === 0 || isWaitingInitiative(map.combat)) {
        return map;
      }

      const currentIndex = participants.findIndex(
        (participant) => participant.id === map.combat.currentParticipantId
      );

      if (currentIndex === -1) {
        const combat: CombatState = {
          ...map.combat,
          currentParticipantId: participants[0].id,
        };
        return await this._updateMapSettings(map, { combat });
      }

      const { index: previousIndex, wraps: wrapsToEnd } = findTurn(
        participants,
        currentIndex,
        -1
      );
      // already at the very first turn of the very first round: nothing before that
      if (map.combat.round === 1 && wrapsToEnd) {
        return map;
      }

      // ce tour n'a finalement pas eu lieu : les durées reculent aussi
      const back = participants[previousIndex];
      const restoredOf = (participant: CombatParticipantEntity) =>
        isSameTurn(participant, back)
          ? map.combat.expirations
              .filter((other) => other.participantId === participant.id)
              .map((other) => other.conditionId)
          : [];
      return await this._updateMapSettings(
        map,
        withConditions(
          {
            tokens: map.tokens,
            combat: {
              ...map.combat,
              round: wrapsToEnd ? map.combat.round - 1 : map.combat.round,
              currentParticipantId: back.id,
              expirations: [],
              participants: participants.map((participant) =>
                isSameTurn(participant, back)
                  ? {
                      ...participant,
                      conditionTimers: [
                        ...participant.conditionTimers.map((timer) => ({
                          ...timer,
                          remaining: Math.min(
                            MAX_CONDITION_TURNS,
                            timer.remaining + 1
                          ),
                        })),
                        ...restoredOf(participant).map((conditionId) => ({
                          conditionId,
                          remaining: 1,
                        })),
                      ],
                    }
                  : participant
              ),
            },
          },
          (participant, conditions) => {
            const restored = restoredOf(participant);
            return restored.length === 0
              ? conditions
              : Array.from(new Set([...conditions, ...restored]));
          }
        )
      );
    });
  }

  async combatUpdateParticipant(
    mapId: string,
    participantId: string,
    patch: {
      name?: string;
      faction?: CombatFaction;
      isVisibleForPlayers?: boolean;
      isDown?: boolean;
      conditions?: unknown;
      initiative?: number;
      hp?: unknown;
      hpMax?: unknown;
      showHpToPlayers?: unknown;
      /** Quitter son groupe pour jouer à part. */
      leaveGroup?: boolean;
    }
  ) {
    const conditions = sanitizeConditions(patch.conditions);
    return await this._changeTurn(mapId, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const target = getCombatWithHitPoints(map).participants.find(
        (participant) => participant.id === participantId
      );
      if (!target) return map;
      const hitPoints = applyHitPoints(target, patch);
      const { isHpShown } =
        typeof patch.showHpToPlayers === "boolean"
          ? toHitPointsChoice(target.faction === "hero", patch.showHpToPlayers)
          : target;
      const isDown = patch.isDown ?? getDownFromHitPoints(target, hitPoints);

      let participants = map.combat.participants.map((participant) => {
        if (participant.id !== participantId) {
          // un groupe n'a qu'une initiative
          return patch.initiative !== undefined &&
            isSameTurn(participant, target)
            ? { ...participant, initiative: Math.round(patch.initiative) }
            : participant;
        }
        return {
          ...participant,
          ...(patch.leaveGroup ? { groupId: null } : {}),
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.faction !== undefined ? { faction: patch.faction } : {}),
          ...(patch.isVisibleForPlayers !== undefined
            ? { isVisibleForPlayers: patch.isVisibleForPlayers }
            : {}),
          ...(isDown !== undefined ? { isDown } : {}),
          ...(conditions !== undefined ? { conditions } : {}),
          ...(patch.initiative !== undefined
            ? {
                initiative: Math.round(patch.initiative),
                isInitiativePending: false,
              }
            : {}),
          ...hitPoints,
          isHpShown,
        };
      });
      // une initiative saisie (dés lancés sur la table) replace dans l'ordre ;
      // la même, retapée, ne change rien
      if (
        patch.initiative !== undefined &&
        (target.isInitiativePending ||
          Math.round(patch.initiative) !== target.initiative)
      ) {
        participants = placeByInitiative(participants, participantId);
      }
      if (patch.leaveGroup) participants = gatherGroups(participants);

      const combat = startIfReady({ ...map.combat, participants });

      // Keep the linked map token in sync: visibility and alive/down state
      // are mirrored between a participant and its token.
      let tokens = map.tokens;
      if (target.tokenId) {
        tokens = (map.tokens || []).map((token) =>
          token.id === target.tokenId
            ? {
                ...token,
                ...(patch.isVisibleForPlayers !== undefined
                  ? { isVisibleForPlayers: patch.isVisibleForPlayers }
                  : {}),
                ...(isDown !== undefined ? { isAlive: !isDown } : {}),
                ...hitPoints,
                isHpShown,
              }
            : token
        );
      }

      return await this._updateMapSettings(map, {
        combat: pruneTimers({ tokens, combat }),
        tokens,
      });
    });
  }

  async combatEnd(mapId: string) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const combat: CombatState = { ...DEFAULT_COMBAT, participants: [] };

      return await this._updateMapSettings(map, { combat });
    });
  }

  async deleteMap(id: string) {
    return await this._processTask(`map:${id}`, async () => {
      const mapIndex = this._maps.findIndex((map) => map.id === id);
      if (mapIndex === -1) {
        throw new Error(`Map with id "${id}" not found.`);
      }
      this._maps.splice(mapIndex, 1);
      await fs.remove(this._buildMapFolderPath(id));
    });
  }
}
