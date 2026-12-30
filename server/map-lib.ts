import { pipe } from "fp-ts/lib/function";
import * as RT from "fp-ts/lib/ReaderTask";
import { randomUUID } from "crypto";
import * as path from "path";
import * as fs from "fs-extra";
import type {
  CombatFaction,
  MapEntity,
  MapGridEntity,
  Maps,
  TokenType,
  WeatherSettings,
  MapRoom,
} from "./maps";
import { isPlayedBy, normalizeWeatherSettings, prepareGrid } from "./maps";
import type { UserRecord } from "./user";
import { MapEffect, prepareEffects } from "./map-effects";
import { listMapFolders, selectMaps, toMapFolder } from "./map-folders";
import * as auth from "./auth";
import type { Settings } from "./settings";
import { onMapProjected } from "./sessions";
import type { Sounds } from "./sounds";
import {
  invalidateResourcesRT,
  LiveQueryStoreDependency,
} from "./live-query-store";
import { assignInitiative, rollForCombat, rollInitiative } from "./combat-lib";
import {
  MediaType,
  validateMediaTypeExtension,
  getMediaTypeFromExtension,
  isValidVideoUrl,
} from "./media-types";

type MapsDependency = {
  maps: Maps;
};

type SettingsDependency = {
  settings: Settings;
};

type SoundsDependency = {
  sounds: Sounds;
};

type UserDependency = auth.SessionDependency & {
  user: { get: (id: string) => UserRecord | null };
};

export const updateManyMapToken = (params: {
  mapId: string;
  tokenIds: Set<string>;
  props: {
    color: string | undefined;
    isVisibleForPlayers: boolean | undefined;
    isMovableByPlayers: boolean | undefined;
    tokenImageId: string | null | undefined;
    rotation: number | undefined;
    tokenType: TokenType | undefined;
    isAlive: boolean | undefined;
    imageUrl: string | null | undefined;
  };
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chainW(
      (deps) => () => () =>
        deps.maps.updateManyTokens(params.mapId, params.tokenIds, {
          color: params.props.color,
          isVisibleForPlayers: params.props.isVisibleForPlayers,
          isMovableByPlayers: params.props.isMovableByPlayers,
          tokenImageId: params.props.tokenImageId,
          rotation: params.props.rotation,
          tokenType: params.props.tokenType,
          isAlive: params.props.isAlive,
          imageUrl: params.props.imageUrl,
        })
    ),
    RT.chainW(() => invalidateResourcesRT([`Map:${params.mapId}`])),
    RT.map(() => null)
  );

export const removeManyMapToken = (params: {
  mapId: string;
  tokenIds: Set<string>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chainW(
      (deps) => () => () =>
        deps.maps.removeTokensById(params.mapId, params.tokenIds)
    ),
    RT.chainW(() => invalidateResourcesRT([`Map:${params.mapId}`])),
    RT.map(() => null)
  );

export const addManyMapToken = (params: {
  mapId: string;
  tokenProps: Array<{
    x?: number | null;
    y?: number | null;
    radius?: null | number;
    rotation?: null | number;
    color?: string | null;
    label?: string | null;
    isLocked?: boolean | null;
    isVisibleForPlayers?: boolean | null;
    isMovableByPlayers?: boolean | null;
    tokenImageId?: null | string;
    lightType?: string | null;
    lightRadius?: number | null;
    visionRadius?: number | null;
    visionMemory?: boolean | null;
    conditions?: ReadonlyArray<string> | null;
    hp?: number | null;
    hpMax?: number | null;
    showHpToPlayers?: boolean | null;
    copies?: number | null;
  }>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chainW(
      (deps) => () => () => deps.maps.addTokens(params.mapId, params.tokenProps)
    ),
    RT.chainW(() => invalidateResourcesRT([`Map:${params.mapId}`])),
    RT.map(() => null)
  );

export const getPaginatedMaps = (params: {
  /* amount of items to fetch */
  first: number;
  /* cursor which can be used to fetch more. */
  cursor: null | {
    /* createdAt date of the item after which items should be fetched */
    lastCreatedAt: number;
    /* id of the item after which items should be fetched */
    lastId: string;
  };
  /**
   * filter maps via title
   * TODO: should this be part of the cursor?
   * */
  titleNeedle: string | null;
  /** null : toutes les cartes ; vide : celles sans dossier. */
  folder: string | null;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chainW((deps) => () => async () => {
      const allMaps = selectMaps(deps.maps.getAll(), params);
      let index = -1;

      if (params.cursor) {
        const lastId = params.cursor.lastId;
        index = allMaps.findIndex((map) => map.id === lastId);
      }

      index = index + 1;

      const batch = allMaps.slice(index, index + params.first);
      return batch;
    })
  );

export const getMapFolders = () =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.asks((deps: MapsDependency) => deps.maps.getAll())),
    RT.map(listMapFolders)
  );

type MapImageUploadRegisterRecord = {
  id: string;
  fileExtension: string;
  mediaType: MediaType;
};

export type MapImageUploadRegister = Map<string, MapImageUploadRegisterRecord>;

type MapImageUploadRegisterDependency = {
  mapImageUploadRegister: MapImageUploadRegister;
  publicUrl: string;
  getMediaToken: auth.GetMediaToken;
  fileStoragePath: string;
};

export const createMapImageUploadRegister = (): MapImageUploadRegister =>
  new Map();

export type MapImageUploadRequestResult = {
  id: string;
  uploadUrl: string;
};

export const createMapImageUploadUrl = (params: {
  sha256: string;
  extension: string;
  mediaType?: MediaType;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapImageUploadRegisterDependency>()),
    RT.chain((deps) => () => async () => {
      // Auto-detect media type if not provided
      const mediaType =
        params.mediaType ||
        getMediaTypeFromExtension(params.extension) ||
        "image";

      // Validate extension for media type
      if (!validateMediaTypeExtension(mediaType, params.extension)) {
        throw new Error(
          `Extension ".${params.extension}" is not valid for media type "${mediaType}"`
        );
      }

      const uuid = randomUUID();

      const key = `${params.sha256}_${uuid}`;

      const record: MapImageUploadRegisterRecord = {
        id: key,
        fileExtension: params.extension,
        mediaType,
      };

      deps.mapImageUploadRegister.set(key, record);

      // The authorization is embedded in the URL so that the upload works
      // even for clients that do not send the Authorization header.
      return {
        uploadUrl: `${deps.publicUrl}/files/map-image/${key}.${
          params.extension
        }?authorization=${deps.getMediaToken("admin")}`,
        id: key,
      };
    })
  );

export type MapCreateError = {
  type: "error";
  reason: string;
};

export type MapCreateSuccess = {
  type: "success";
  createdMap: MapEntity;
};

export type MapCreateResult = MapCreateError | MapCreateSuccess;

const buildMapImagePath = (fileStoragePath: string) =>
  path.join(fileStoragePath, "map-image");

export const mapCreate = (params: {
  mapImageUploadId: string;
  title: string;
  folder?: string | null;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() =>
      RT.ask<MapImageUploadRegisterDependency & MapsDependency>()
    ),
    RT.chain((deps) => () => async (): Promise<MapCreateResult> => {
      const record = deps.mapImageUploadRegister.get(params.mapImageUploadId);
      if (record === undefined) {
        return {
          type: "error",
          reason: "Image upload does not exists.",
        };
      }

      const filePath = path.join(
        buildMapImagePath(deps.fileStoragePath),
        `${record.id}.${record.fileExtension}`
      );

      if (false === (await fs.pathExists(filePath))) {
        return {
          type: "error",
          reason: "Image has not been uploaded yet.",
        };
      }

      deps.mapImageUploadRegister.delete(params.mapImageUploadId);

      const createdMap = await deps.maps.createMap({
        title: params.title,
        folder: toMapFolder(params.folder, listMapFolders(deps.maps.getAll())),
        fileExtension: record.fileExtension,
        filePath: filePath,
        mediaType: record.mediaType,
      });

      return {
        type: "success",
        createdMap,
      };
    }),
    RT.chainW((result) =>
      pipe(
        invalidateResourcesRT(["Query.mapFolders"]),
        RT.map(() => result)
      )
    )
  );

export const mapCreateFromUrl = (params: {
  title: string;
  videoUrl: string;
  folder?: string | null;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => async (): Promise<MapCreateResult> => {
      if (isValidVideoUrl(params.videoUrl) === false) {
        return {
          type: "error",
          reason: "The provided video URL is not a valid http(s) URL.",
        };
      }
      const createdMap = await deps.maps.createMapFromUrl({
        title: params.title,
        videoUrl: params.videoUrl,
        folder: toMapFolder(params.folder, listMapFolders(deps.maps.getAll())),
      });
      return { type: "success", createdMap };
    }),
    RT.chainW((result) =>
      pipe(
        invalidateResourcesRT(["Query.mapFolders"]),
        RT.map(() => result)
      )
    )
  );

export const mapDelete = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() =>
      RT.ask<
        MapsDependency &
          SettingsDependency &
          SoundsDependency &
          LiveQueryStoreDependency
      >()
    ),
    RT.chainW((deps) => () => async () => {
      const { settings } = deps;
      // d'abord retirée des écrans : ils n'en demanderont plus les images
      if (settings.get("currentMapId") === params.mapId) {
        settings.set("currentMapId", null);
        deps.sounds.followMap(null, params.mapId);
        await deps.liveQueryStore.invalidate("Query.activeMap");
      }
      await deps.maps.deleteMap(params.mapId);
      deps.sounds.forgetMap(params.mapId);
      settings.set(
        "sessionSceneIds",
        settings.get("sessionSceneIds").filter((id) => id !== params.mapId)
      );
    }),
    RT.chainW(() =>
      invalidateResourcesRT(["Query.mapFolders", "Query.sessionScenes"])
    )
  );

export type MapUpdateTitleResult = {
  updatedMap: MapEntity;
};

export const mapUpdateTitle = (params: { mapId: string; newTitle: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, { title: params.newTitle })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateTitleResult => ({ updatedMap }))
  );

/** Range la carte dans un dossier ; un nom vide l'en sort. */
export const mapUpdateFolder = (params: {
  mapId: string;
  folder: string | null;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          folder: toMapFolder(
            params.folder,
            listMapFolders(
              // seule dans son dossier, elle peut en corriger la casse
              deps.maps.getAll().filter((map) => map.id !== params.mapId)
            )
          ),
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`, "Query.mapFolders"]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateTitleResult => ({ updatedMap }))
  );

export type MapUpdateDescriptionResult = {
  updatedMap: MapEntity;
};

export const mapUpdateDescription = (params: {
  mapId: string;
  newDescription: string;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          description: params.newDescription,
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateDescriptionResult => ({ updatedMap }))
  );

export type MapUpdateGridResult = {
  updatedMap: MapEntity;
};

export const mapUpdateGrid = (params: {
  mapId: string;
  grid: MapGridEntity | null;
  showGrid: boolean;
  showGridToPlayers: boolean;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          grid: prepareGrid(params.grid),
          showGrid: params.showGrid,
          showGridToPlayers: params.showGridToPlayers,
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateTitleResult => ({ updatedMap }))
  );

export const getActiveMap = () =>
  pipe(
    auth.requireAuth(),
    RT.chainW(() => RT.ask<SettingsDependency & MapsDependency>()),
    RT.chainW((deps) => () => async () => {
      const currentMapId = deps.settings.get("currentMapId");
      if (currentMapId) {
        return deps.maps.get(currentMapId);
      }
      return null;
    })
  );

export const getMapById = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => async () => deps.maps.get(params.mapId))
  );

export type MapUpdateRoomsResult = {
  updatedMap: MapEntity;
};

/** Remplace la liste des pièces tracées sur une carte. */
export const mapUpdateRooms = (params: {
  mapId: string;
  rooms: Array<MapRoom>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          rooms: params.rooms,
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateRoomsResult => ({ updatedMap }))
  );

/** Remplace les effets posés sur une carte. */
export const mapUpdateEffects = (params: {
  mapId: string;
  effects: Array<MapEffect>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          effects: prepareEffects(params.effects),
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateRoomsResult => ({ updatedMap }))
  );

/** Fait parler un token ; un texte vide le fait taire. */
export const tokenSay = (params: {
  mapId: string;
  tokenId: string;
  text: string;
  seconds: number;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.asks((deps: MapsDependency) => deps.maps)),
    RT.map((maps) => {
      const tokens = maps.get(params.mapId)?.tokens ?? [];
      if (!tokens.some(({ id }) => id === params.tokenId)) return false;
      // les écrans sont prévenus par `bubbles.onChange`
      maps.bubbles.say(params);
      return true;
    })
  );

export type MapUpdateWeatherResult = {
  updatedMap: MapEntity;
};

export const mapUpdateWeather = (params: {
  mapId: string;
  weatherSettings: WeatherSettings;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.updateMapSettings(params.mapId, {
          // les réglages absents de la demande gardent leur valeur actuelle
          weatherSettings: normalizeWeatherSettings({
            ...deps.maps.get(params.mapId)?.weatherSettings,
            ...Object.fromEntries(
              Object.entries(params.weatherSettings).filter(
                ([, value]) => value !== undefined
              )
            ),
          }),
        })
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): MapUpdateWeatherResult => ({ updatedMap }))
  );

export type CombatResult = {
  updatedMap: MapEntity;
};

type CombatParticipantInput = {
  name: string;
  faction: CombatFaction;
  color: string;
  imageUrl: string | null;
  tokenId: string | null;
  isVisibleForPlayers: boolean;
  hp?: number | null;
  hpMax?: number | null;
  /** Ceux du même groupe jouent au même tour. */
  group?: string | null;
};

export const combatStart = (params: {
  mapId: string;
  participants: Array<CombatParticipantInput>;
  /** Les joueurs lancent leur initiative depuis leur écran. */
  waitForHeroes: boolean;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => {
      const withInitiative = rollForCombat(params.participants, {
        waitForHeroes: params.waitForHeroes,
        createId: randomUUID,
      });
      return deps.maps.combatStart(params.mapId, withInitiative);
    }),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatAddParticipant = (params: {
  mapId: string;
  participant: CombatParticipantInput;
  copies?: number;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => {
      const [withInitiative] = assignInitiative([params.participant]);
      return deps.maps.combatAddParticipant(
        params.mapId,
        withInitiative,
        params.copies
      );
    }),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatRemoveParticipant = (params: {
  mapId: string;
  participantId: string;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.combatRemoveParticipant(params.mapId, params.participantId)
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatReorderParticipants = (params: {
  mapId: string;
  orderedParticipantIds: Array<string>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.combatReorderParticipants(
          params.mapId,
          params.orderedParticipantIds
        )
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatNextTurn = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => deps.maps.combatNextTurn(params.mapId)),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

const thenUpdateMap = RT.chainW((map: MapEntity) =>
  pipe(
    invalidateResourcesRT([`Map:${map.id}`]),
    RT.map((): CombatResult => ({ updatedMap: map }))
  )
);

/** Lance les dés pour les héros qui n'ont pas répondu, et commence. */
export const combatFinishInitiative = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.combatFinishInitiative(params.mapId, () => rollInitiative())
    ),
    thenUpdateMap
  );

/** L'initiative d'un joueur, pour son propre personnage. */
export const combatSetMyInitiative = (params: {
  mapId: string;
  initiative: number;
}) =>
  pipe(
    auth.requireAuth(),
    RT.chainW(() => RT.ask<MapsDependency & UserDependency>()),
    RT.chain((deps) => () => async () => {
      const map = deps.maps.get(params.mapId);
      const characterName =
        deps.user.get(deps.session.id)?.characterName ?? null;
      const mine =
        characterName === null
          ? undefined
          : map?.combat.participants.find(
              (participant) =>
                participant.isInitiativePending &&
                isPlayedBy(map, participant, characterName)
            );
      if (!map || !mine) {
        throw new Error("Votre initiative n'est pas attendue.");
      }
      return deps.maps.combatSetInitiative(
        map.id,
        mine.id,
        Math.min(99, Math.max(-20, params.initiative))
      );
    }),
    thenUpdateMap
  );

export const combatSetConditionTimer = (params: {
  mapId: string;
  participantId: string;
  conditionId: string;
  turns: number | null;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.combatSetConditionTimer(
          params.mapId,
          params.participantId,
          params.conditionId,
          params.turns
        )
    ),
    thenUpdateMap
  );

/** Tous les héros de la carte retrouvent leurs points de vie. */
export const restHeroes = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => deps.maps.restHeroes(params.mapId)),
    thenUpdateMap
  );

export const mapSavePreparation = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => deps.maps.savePreparation(params.mapId)),
    thenUpdateMap
  );

export const mapResetToPreparation = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency & SettingsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.resetToPreparation(
          params.mapId,
          deps.settings.get("currentMapId") === params.mapId
        )
    ),
    thenUpdateMap
  );

/** « J'ai fini » : un joueur passe la main, seulement si c'est son tour. */
export const combatEndMyTurn = (params: { mapId: string }) =>
  pipe(
    auth.requireAuth(),
    RT.chainW(() => RT.ask<MapsDependency & UserDependency>()),
    RT.chain((deps) => () => async () => {
      const map = deps.maps.get(params.mapId);
      const characterName =
        deps.user.get(deps.session.id)?.characterName ?? null;
      const current = map?.combat.participants.find(
        (participant) => participant.id === map.combat.currentParticipantId
      );
      if (
        !map ||
        !current ||
        characterName === null ||
        !isPlayedBy(map, current, characterName)
      ) {
        throw new Error("Ce n'est pas votre tour.");
      }
      return deps.maps.combatNextTurn(params.mapId, current.id);
    }),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

/**
 * Lance une carte sans attendre que l'écran du MJ l'ait dessinée : c'est le
 * brouillard enregistré qui part, jamais une carte à découvert par erreur.
 */
export const launchMap = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() =>
      RT.ask<MapsDependency & SettingsDependency & SoundsDependency>()
    ),
    RT.chainW((deps) => () => async () => {
      const map = await deps.maps.publishSavedFog(params.mapId);
      const previousMapId = deps.settings.get("currentMapId");
      deps.settings.set("currentMapId", map.id);
      await onMapProjected(deps, map.id, previousMapId);
      return map;
    }),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([
          `Map:${map.id}`,
          "Query.activeMap",
          "Query.currentSession",
        ]),
        RT.map(() => map)
      )
    )
  );

/** Cartes préparées pour la séance, dans l'ordre choisi par le MJ. */
export const getSessionScenes = () =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency & SettingsDependency>()),
    RT.map((deps) =>
      deps.settings
        .get("sessionSceneIds")
        .map((id) => deps.maps.get(id))
        .filter((map): map is MapEntity => map !== null)
    )
  );

export const updateSessionScenes = (params: {
  mapIds: ReadonlyArray<string>;
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency & SettingsDependency>()),
    RT.chainW((deps) => () => async () => {
      deps.settings.set(
        "sessionSceneIds",
        Array.from(new Set(params.mapIds)).filter(
          (id) => deps.maps.get(id) !== null
        )
      );
    }),
    RT.chainW(() => invalidateResourcesRT(["Query.sessionScenes"])),
    RT.chainW(() => getSessionScenes())
  );

export const combatPreviousTurn = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => deps.maps.combatPreviousTurn(params.mapId)),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatUpdateParticipant = (params: {
  mapId: string;
  participantId: string;
  patch: {
    name?: string;
    faction?: CombatFaction;
    isVisibleForPlayers?: boolean;
    isDown?: boolean;
    conditions?: ReadonlyArray<string>;
    initiative?: number;
    hp?: number;
    hpMax?: number | null;
    showHpToPlayers?: boolean;
    leaveGroup?: boolean;
  };
}) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain(
      (deps) => () => () =>
        deps.maps.combatUpdateParticipant(
          params.mapId,
          params.participantId,
          params.patch
        )
    ),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export const combatEnd = (params: { mapId: string }) =>
  pipe(
    auth.requireAdmin(),
    RT.chainW(() => RT.ask<MapsDependency>()),
    RT.chain((deps) => () => () => deps.maps.combatEnd(params.mapId)),
    RT.chainW((map) =>
      pipe(
        invalidateResourcesRT([`Map:${map.id}`]),
        RT.map(() => map)
      )
    ),
    RT.map((updatedMap): CombatResult => ({ updatedMap }))
  );

export type MapPing = {
  id: string;
  x: number;
  y: number;
};

export type DiceRollEvent = {
  id: string;
  diceType: string;
  result: number;
};

export type MapPubSubConfig = {
  mapPing: [id: string, mapPing: MapPing];
  diceRoll: [id: string, diceRoll: DiceRollEvent];
};
