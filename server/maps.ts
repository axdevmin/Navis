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

  return token;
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
};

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
};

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
      await this._updateMapSettings(map, { tokens });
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
          isDown: false,
          conditions: [],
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
        isDown: false,
        conditions: [],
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
        participants: reordered,
      };

      return await this._updateMapSettings(map, { combat });
    });
  }

  async combatNextTurn(mapId: string) {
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
      const nextIndex =
        currentIndex === -1 ? 0 : (currentIndex + 1) % participants.length;
      const wrapsToStart = currentIndex !== -1 && nextIndex === 0;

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

      // already at the very first turn of the very first round: nothing before that
      if (map.combat.round === 1 && currentIndex === 0) {
        return map;
      }

      const wrapsToEnd = currentIndex === 0;
      const previousIndex = wrapsToEnd
        ? participants.length - 1
        : currentIndex - 1;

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
    }
  ) {
    const conditions = sanitizeConditions(patch.conditions);
    return await this._processTask<MapEntity>(`map:${mapId}`, async () => {
      const map = this.get(mapId);
      if (!map) {
        throw new Error(`Map with id "${mapId}" not found.`);
      }

      const participants = map.combat.participants.map((participant) => {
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
          ...(patch.isDown !== undefined ? { isDown: patch.isDown } : {}),
          ...(conditions !== undefined ? { conditions } : {}),
        };
      });

      const combat: CombatState = { ...map.combat, participants };

      // Keep the linked map token in sync: visibility and alive/down state
      // are mirrored between a participant and its token.
      const target = map.combat.participants.find(
        (participant) => participant.id === participantId
      );
      let tokens = map.tokens;
      if (
        target?.tokenId &&
        (patch.isVisibleForPlayers !== undefined || patch.isDown !== undefined)
      ) {
        tokens = (map.tokens || []).map((token) =>
          token.id === target.tokenId
            ? {
                ...token,
                ...(patch.isVisibleForPlayers !== undefined
                  ? { isVisibleForPlayers: patch.isVisibleForPlayers }
                  : {}),
                ...(patch.isDown !== undefined
                  ? { isAlive: !patch.isDown }
                  : {}),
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
