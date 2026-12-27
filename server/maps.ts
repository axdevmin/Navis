import path from "path";
import fs from "fs-extra";
import junk from "junk";
import { randomUUID } from "crypto";
import { MediaType, getMediaTypeFromExtension } from "./media-types";

const isDirectory = (source: string) => fs.lstatSync(source).isDirectory();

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
  if (token.rotation === undefined) {
    token.rotation = 0;
  }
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
  token.showHpToPlayers = token.showHpToPlayers === true;

  return token;
};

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
  /** Montrer ces points de vie aux joueurs (ceux des héros le sont toujours). */
  showHpToPlayers: boolean;
} & HitPoints;

const prepareGrid = (
  grid: null | undefined | { [key: string]: unknown },
  gridColor: string | null | undefined
): MapGridEntity | null => {
  if (!grid) {
    return null;
  }

  const _gridColor = grid?.color ?? gridColor;
  const _offsetX = grid?.offsetX ?? grid?.x;
  const _offsetY = grid?.offsetY ?? grid?.y;
  const _columnWidth = grid?.columnWidth ?? grid?.sideLength;
  const _columnHeight = grid?.columnHeight ?? grid?.sideLength;

  return {
    color: typeof _gridColor === "string" ? _gridColor : "red",
    offsetX: typeof _offsetX === "number" ? _offsetX : 0,
    offsetY: typeof _offsetY === "number" ? _offsetY : 0,
    columnWidth: typeof _columnWidth === "number" ? _columnWidth : 10,
    columnHeight: typeof _columnHeight === "number" ? _columnHeight : 10,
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
  /** Montrer ses points de vie aux joueurs, même s'il n'est pas un héros. */
  showHpToPlayers: boolean;
  /**
   * Points de vie d'un participant sans token. Lié à un token, il utilise
   * ceux du token (voir getCombatWithHitPoints).
   */
} & HitPoints;

export type CombatState = {
  isActive: boolean;
  round: number;
  currentParticipantId: string | null;
  participants: Array<CombatParticipantEntity>;
};

export const DEFAULT_COMBAT: CombatState = {
  isActive: false,
  round: 1,
  currentParticipantId: null,
  participants: [],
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
          showHpToPlayers: participant.showHpToPlayers === true,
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
  };
};

/** Le combat, avec les points de vie des tokens liés aux participants. */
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
          showHpToPlayers: token.showHpToPlayers === true,
        }
      : participant;
  }),
});

/**
 * Les joueurs voient les points de vie des héros ; ceux des autres seulement
 * si le MJ a choisi de les montrer. Sinon ils ne leur sont pas envoyés.
 */
const hideParticipantHitPoints = (
  participant: CombatParticipantEntity
): CombatParticipantEntity =>
  participant.faction === "hero" || participant.showHpToPlayers
    ? participant
    : { ...participant, ...NO_HIT_POINTS };

const hideTokenHitPoints = <
  T extends { id: string; tokenType: TokenType; showHpToPlayers?: boolean }
>(
  map: { combat: CombatState },
  token: T
): T => {
  // en combat, c'est le camp qui dit s'il est un héros
  const participant = map.combat.participants.find(
    (participant) => participant.tokenId === token.id
  );
  const isHero = participant
    ? participant.faction === "hero"
    : token.tokenType === "character";
  return isHero || token.showHpToPlayers
    ? token
    : { ...token, ...NO_HIT_POINTS };
};

/**
 * Un ennemi à terre ne joue plus ; un héros à terre garde son tour (jets de
 * sauvegarde contre la mort).
 */
const isSkipped = (participant: CombatParticipantEntity) =>
  participant.isDown && participant.faction !== "hero";

/** Le participant suivant (ou précédent) qui peut jouer. */
export const findTurn = (
  participants: Array<CombatParticipantEntity>,
  currentIndex: number,
  direction: 1 | -1
): { index: number; wraps: boolean } => {
  const count = participants.length;
  // tout le monde est à terre : on avance quand même d'un cran
  const canSkip = participants.some((participant) => !isSkipped(participant));
  let index = currentIndex;
  let wraps = false;
  for (let step = 0; step < count; step++) {
    index += direction;
    if (index >= count || index < 0) {
      index = (index + count) % count;
      wraps = true;
    }
    if (!canSkip || !isSkipped(participants[index])) break;
  }
  return { index, wraps };
};

/** Les tokens tels que les joueurs les reçoivent. */
export const getPlayerTokens = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): Array<any> =>
  map.tokens
    .filter((token) => token.isVisibleForPlayers)
    .map((token) => hideTokenHitPoints(map, token));

/** Le combat tel que les joueurs le reçoivent. */
export const getPlayerCombat = (map: {
  tokens: Array<any>;
  combat: CombatState;
}): CombatState => {
  const combat = getCombatWithHitPoints(map);
  const participants = combat.participants
    .filter((participant) => participant.isVisibleForPlayers)
    .map(hideParticipantHitPoints);
  return {
    ...combat,
    participants,
    // le tour d'un participant caché : les joueurs savent seulement que ce
    // n'est pas le leur
    currentParticipantId: participants.some(
      (participant) => participant.id === combat.currentParticipantId
    )
      ? combat.currentParticipantId
      : null,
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
  mediaType: MediaType;
  weatherSettings: WeatherSettings;
  combat: CombatState;
  rooms: Array<MapRoom>;
};

export class Maps {
  private _maps: Array<MapEntity>;
  private _mapsDirectoryPath: string;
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
  }

  _buildMapFolderPath(mapId: string) {
    return path.join(this._mapsDirectoryPath, mapId);
  }

  _loadMaps() {
    const mapDirectories = fs
      .readdirSync(this._mapsDirectoryPath)
      .filter(junk.not)
      .map((id) => this._buildMapFolderPath(id))
      .filter(isDirectory);

    const maps: Array<MapEntity> = [];

    for (const directory of mapDirectories) {
      let rawMap: LegacyMapEntity | MapEntity;
      try {
        const rawConfig = fs.readFileSync(
          path.join(directory, "settings.json"),
          "utf-8"
        );
        rawMap = JSON.parse(rawConfig) as LegacyMapEntity | MapEntity;
      } catch (err) {
        // A single corrupt or incomplete map folder must not prevent the
        // server from starting.
        console.error(
          `[maps] Skipping invalid map folder '${directory}':`,
          err
        );
        continue;
      }
      const map: MapEntity = {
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
        tokens: "tokens" in rawMap ? rawMap.tokens.map(prepareToken) : [],
        fogProgressRevision:
          "fogProgressRevision" in rawMap
            ? rawMap.fogProgressRevision
            : randomUUID(),
        fogLiveRevision:
          "fogLiveRevision" in rawMap ? rawMap.fogLiveRevision : randomUUID(),
        mediaType:
          "mediaType" in rawMap && rawMap.mediaType
            ? rawMap.mediaType
            : "image",
        weatherSettings:
          "weatherSettings" in rawMap && rawMap.weatherSettings
            ? normalizeWeatherSettings(
                rawMap.weatherSettings as Partial<WeatherSettings>
              )
            : normalizeWeatherSettings(null),
        rooms: prepareRooms("rooms" in rawMap ? rawMap.rooms : null),
        combat: prepareCombat(
          "combat" in rawMap
            ? (rawMap.combat as { [key: string]: unknown })
            : null
        ),
      };

      maps.push(map);
    }

    return maps;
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
  }: {
    title: string;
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
        mediaType,
        weatherSettings: { ...DEFAULT_WEATHER },
        combat: { ...DEFAULT_COMBAT, participants: [] },
        rooms: [],
      };

      await fs.move(filePath, path.join(this._buildMapFolderPath(id), mapPath));
      await fs.writeFile(
        path.join(this._mapsDirectoryPath, id, "settings.json"),
        JSON.stringify(map, undefined, 2)
      );

      this._maps.push(map);

      return map;
    });
  }

  async createMapFromUrl({
    title,
    videoUrl,
  }: {
    title: string;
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
        mediaType: "video-url",
        weatherSettings: { ...DEFAULT_WEATHER },
        combat: { ...DEFAULT_COMBAT, participants: [] },
        rooms: [],
      };

      await fs.writeFile(
        path.join(this._mapsDirectoryPath, id, "settings.json"),
        JSON.stringify(map, undefined, 2)
      );

      this._maps.push(map);
      return map;
    });
  }

  async _updateMapSettings(map: MapEntity, data: Partial<MapEntity>) {
    Object.assign(map, data);

    await fs.writeFile(
      path.join(this._buildMapFolderPath(map.id), "settings.json"),
      JSON.stringify(map, undefined, 2)
    );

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

      const mapFolderPath = this._buildMapFolderPath(map.id);

      if (map.fogProgressPath) {
        await fs.remove(path.join(mapFolderPath, map.fogProgressPath));
      }

      const newMapData = {
        fogProgressPath: "fog.progress.png",
        fogProgressRevision: randomUUID(),
      };

      const fileDestination = path.join(
        mapFolderPath,
        newMapData.fogProgressPath
      );
      await fs.move(filePath, fileDestination);
      return await this._updateMapSettings(map, newMapData);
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
      if (!map.fogProgressPath) {
        await fs.remove(livePath);
        return await this._updateMapSettings(map, {
          fogLivePath: null,
          fogLiveRevision: randomUUID(),
        });
      }
      await fs.copy(path.join(folder, map.fogProgressPath), livePath);
      return await this._updateMapSettings(map, {
        fogLivePath: "fog.live.png",
        fogLiveRevision: randomUUID(),
      });
    });
  }

  async updateFogLiveImage(id: string, filePath: string) {
    return await this._processTask<MapEntity>(`map:${id}`, async () => {
      const map = this._maps.find((map) => map.id === id);
      if (!map) {
        throw new Error(`Map with id "${id}" not found.`);
      }

      const newMapData = {
        fogLivePath: "fog.live.png",
        fogProgressPath: "fog.progress.png",
        fogLiveRevision: randomUUID(),
      };

      if (map.fogProgressPath) {
        await fs.remove(
          path.join(this._buildMapFolderPath(map.id), map.fogProgressPath)
        );
      }
      if (map.fogLivePath) {
        await fs.remove(
          path.join(this._buildMapFolderPath(map.id), map.fogLivePath)
        );
      }

      const livePath = path.join(
        this._mapsDirectoryPath,
        id,
        newMapData.fogLivePath
      );
      // prettier-ignore
      const progressPath = path.join(this._buildMapFolderPath(map.id), newMapData.fogProgressPath);

      await fs.copyFile(filePath, livePath);
      await fs.move(filePath, progressPath);

      const updatedMap = await this._updateMapSettings(map, newMapData);

      return updatedMap;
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
      // The old media file lives inside the map folder ("mapPath" is
      // relative to it). For "video-url" maps "mapPath" is an external URL:
      // there is nothing to delete on disk.
      if (map.mapPath && map.mediaType !== "video-url") {
        await fs.remove(
          path.join(this._buildMapFolderPath(map.id), map.mapPath)
        );
      }

      const fileName = `map${fileExtension ? `.${fileExtension}` : ``}`;
      const destination = path.join(this._buildMapFolderPath(map.id), fileName);
      await fs.move(filePath, destination, { overwrite: true });

      const mediaType = fileExtension
        ? getMediaTypeFromExtension(fileExtension) ?? "image"
        : "image";

      const result = await this._updateMapSettings(map, {
        mapPath: fileName,
        mediaType,
      });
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
      hp?: number | null;
      hpMax?: number | null;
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

        for (const props of tokens) {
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
            imageUrl: props.imageUrl ?? null,
            conditions: [],
            lightType: sanitizeLightType(props.lightType),
            lightRadius: sanitizeLightRadius(props.lightRadius) ?? 4,
            visionRadius: 0,
            visionMemory: true,
            ...applyHitPoints(NO_HIT_POINTS, props),
            showHpToPlayers: false,
          };

          newTokens.push(token);
        }

        await this._updateMapSettings(map, {
          tokens: [...map.tokens, ...newTokens],
        });

        return {
          map,
          tokens: newTokens,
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
    return await this._processTask<{ map: MapEntity; token: unknown }>(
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
        if (x !== undefined) {
          token.x = x;
        }
        if (y !== undefined) {
          token.y = y;
        }
        if (radius !== undefined) {
          token.radius = radius;
        }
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
        if (rotation !== undefined) {
          token.rotation = rotation;
        }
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
          token.showHpToPlayers = showHpToPlayers;
        }
        if (isAlive === undefined) {
          const isDown = getDownFromHitPoints(previousHitPoints, hitPoints);
          if (isDown !== undefined) isAlive = !isDown;
        }
        if (isAlive !== undefined) {
          token.isAlive = isAlive;
        }
        if (imageUrl !== undefined) {
          token.imageUrl = imageUrl;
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

        const updatedMap = await this._updateMapSettings(map, {
          tokens: map.tokens,
          combat,
        });

        return {
          map: updatedMap,
          token,
        };
      }
    );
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
    return await this._processTask(`map:${mapId}`, async () => {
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
          token.imageUrl = props.imageUrl;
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
    });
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
      // sans son token, un participant garde ses points de vie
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

  async combatStart(
    mapId: string,
    participants: Array<{
      name: string;
      faction: CombatFaction;
      initiative: number;
      color: string;
      imageUrl: string | null;
      tokenId: string | null;
      isVisibleForPlayers: boolean;
      hp?: number | null;
      hpMax?: number | null;
    }>
  ) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const newParticipants: Array<CombatParticipantEntity> = participants.map(
        (participant) => ({
          id: randomUUID(),
          name: participant.name,
          faction: participant.faction,
          initiative: participant.initiative,
          color: participant.color,
          imageUrl: participant.imageUrl,
          tokenId: participant.tokenId,
          isVisibleForPlayers: participant.isVisibleForPlayers,
          isDown: isTokenDown(map, participant.tokenId),
          conditions: [],
          ...applyHitPoints(NO_HIT_POINTS, participant),
          showHpToPlayers: false,
        })
      );

      const combat: CombatState = {
        isActive: true,
        round: 1,
        currentParticipantId: newParticipants[0]?.id ?? null,
        participants: newParticipants,
      };

      return await this._updateMapSettings(map, { combat });
    });
  }

  async combatAddParticipant(
    mapId: string,
    participant: {
      name: string;
      faction: CombatFaction;
      initiative: number;
      color: string;
      imageUrl: string | null;
      tokenId: string | null;
      isVisibleForPlayers: boolean;
      hp?: number | null;
      hpMax?: number | null;
    }
  ) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const newParticipant: CombatParticipantEntity = {
        id: randomUUID(),
        name: participant.name,
        faction: participant.faction,
        initiative: participant.initiative,
        color: participant.color,
        imageUrl: participant.imageUrl,
        tokenId: participant.tokenId,
        isVisibleForPlayers: participant.isVisibleForPlayers,
        isDown: isTokenDown(map, participant.tokenId),
        conditions: [],
        ...applyHitPoints(NO_HIT_POINTS, participant),
        showHpToPlayers: false,
      };

      const participants = [...map.combat.participants];
      const insertIndex = participants.findIndex(
        (existing) => existing.initiative < newParticipant.initiative
      );
      if (insertIndex === -1) {
        participants.push(newParticipant);
      } else {
        participants.splice(insertIndex, 0, newParticipant);
      }

      const combat: CombatState = {
        ...map.combat,
        currentParticipantId:
          map.combat.currentParticipantId ?? newParticipant.id,
        participants,
      };

      return await this._updateMapSettings(map, { combat });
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

      let currentParticipantId = map.combat.currentParticipantId;
      if (currentParticipantId === participantId) {
        currentParticipantId =
          participants[removedIndex % participants.length]?.id ?? null;
      }

      const combat: CombatState = {
        ...map.combat,
        currentParticipantId,
        participants,
      };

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
        participants: [
          ...reordered,
          ...map.combat.participants.filter(
            (participant) => !orderedIds.includes(participant.id)
          ),
        ],
      };

      return await this._updateMapSettings(map, { combat });
    });
  }

  /**
   * `expectedParticipantId` : ne rien faire si ce n'est plus son tour (le MJ
   * et le joueur ont pu appuyer en même temps).
   */
  async combatNextTurn(mapId: string, expectedParticipantId?: string) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const { participants } = map.combat;
      if (
        participants.length === 0 ||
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

      const combat: CombatState = {
        ...map.combat,
        round: wrapsToStart ? map.combat.round + 1 : map.combat.round,
        currentParticipantId: participants[nextIndex].id,
      };

      return await this._updateMapSettings(map, { combat });
    });
  }

  async combatPreviousTurn(mapId: string) {
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }
      const { participants } = map.combat;
      if (participants.length === 0) {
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

      const combat: CombatState = {
        ...map.combat,
        round: wrapsToEnd ? map.combat.round - 1 : map.combat.round,
        currentParticipantId: participants[previousIndex].id,
      };

      return await this._updateMapSettings(map, { combat });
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
    }
  ) {
    const conditions = sanitizeConditions(patch.conditions);
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const target = getCombatWithHitPoints(map).participants.find(
        (participant) => participant.id === participantId
      );
      if (!target) return map;
      const hitPoints = applyHitPoints(target, patch);
      const showHpToPlayers =
        typeof patch.showHpToPlayers === "boolean"
          ? patch.showHpToPlayers
          : target.showHpToPlayers;
      const isDown = patch.isDown ?? getDownFromHitPoints(target, hitPoints);

      let participants = map.combat.participants.map((participant) => {
        if (participant.id !== participantId) {
          return participant;
        }
        return {
          ...participant,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.faction !== undefined ? { faction: patch.faction } : {}),
          ...(patch.isVisibleForPlayers !== undefined
            ? { isVisibleForPlayers: patch.isVisibleForPlayers }
            : {}),
          ...(isDown !== undefined ? { isDown } : {}),
          ...(conditions !== undefined ? { conditions } : {}),
          ...(patch.initiative !== undefined
            ? { initiative: Math.round(patch.initiative) }
            : {}),
          ...hitPoints,
          showHpToPlayers,
        };
      });
      // une initiative saisie (dés lancés sur la table) replace dans l'ordre
      if (patch.initiative !== undefined) {
        participants = [...participants].sort(
          (a, b) => b.initiative - a.initiative
        );
      }

      const combat: CombatState = { ...map.combat, participants };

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
                showHpToPlayers,
              }
            : token
        );
      }

      return await this._updateMapSettings(map, { combat, tokens });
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
