import { EventEmitter } from "events";
import * as path from "path";
import * as express from "express";
import * as fs from "fs-extra";
import type { Server as IOServer, Socket as IOSocket } from "socket.io";
import type { ViewerRole } from "../auth";
import { Backups, RestoreSwap } from "../backups";
import { initialize } from "../database";
import { FileStorage } from "../file-storage";
import { Maps } from "../maps";
import { NextcloudClient } from "../nextcloud";
import { Outline } from "../outline";
import { OutlineSpace } from "../outline-space";
import { createSpaceSource } from "../outline-space-source";
import createBackupsRouter from "../routes/backups";
import createFilesRouter from "../routes/files";
import createGraphQLRouter from "../routes/graphql";
import createMapRouter from "../routes/map";
import createOutlineRouter from "../routes/outline";
import createSessionRecordingsRouter from "../routes/session-recordings";
import createSoundsRouter from "../routes/sounds";
import { SessionRecordings } from "../session-recordings";
import { Settings } from "../settings";
import { createSocketSessionStore } from "../socket-session-store";
import { Sounds } from "../sounds";
import { createResourceTaskProcessor } from "../util";
import type { YouTubeAudio } from "../youtube-audio";
import type { Access, TableRole } from "./access";
import { getNextcloudConfig, getOutlineConfig } from "./integrations";
import type { TableRecord } from "./registry";
import type { Secrets } from "./secrets";

export type TableStats = {
  mapCount: number;
  characterCount: number;
  imageCount: number;
  sessionCount: number;
  /** Durée des séances enregistrées, seule durée que Navis connaisse. */
  recordedSeconds: number;
  diskBytes: number;
};

/** Ce qu'une table écrit dans son dossier ; la première y a aussi les autres. */
const DATA_ENTRIES = [
  "maps",
  "files",
  "session-recordings",
  "backups",
  "db.sqlite",
];
const DISK_CACHE_MS = 60_000;
const DRAIN_MS = 10_000;

const getSize = async (target: string): Promise<number> => {
  const stat = await fs.lstat(target).catch(() => null);
  if (stat === null) return 0;
  if (!stat.isDirectory()) return stat.size;
  const entries = await fs.readdir(target).catch(() => [] as Array<string>);
  let total = 0;
  for (const entry of entries) total += await getSize(path.join(target, entry));
  return total;
};

/**
 * Le jeton passé dans une adresse finit dans les journaux : il n'ouvre que les
 * images de carte et l'envoi d'une image déjà annoncée.
 */
const acceptsMediaToken = (req: express.Request) =>
  (["GET", "HEAD"].includes(req.method) &&
    /^\/api\/map\/[^/]+\/(?:map|fog|fog-live)$/.test(req.path)) ||
  (req.method === "PUT" && req.path.startsWith("/files/"));

export const getBearerToken = (req: express.Request): string | null => {
  const [kind, token] = (req.headers.authorization ?? "").split(" ");
  return kind === "Bearer" && token ? token : null;
};

const unauthenticated = (res: express.Response) =>
  res.status(401).json({
    data: null,
    error: {
      message: "Unauthenticated Access",
      code: "ERR_UNAUTHENTICATED_ACCESS",
    },
  });

type Dependencies = {
  /** Toujours le même objet : ses réglages y sont lus au moment de servir. */
  record: TableRecord;
  directory: string;
  /** Adresse de Navis, sans la table. */
  baseUrl: string;
  io: IOServer;
  access: Access;
  secrets: Secrets;
  youTube: YouTubeAudio;
  /** Le vrai serveur : copier les données dans le wiki, et les sauvegarder. */
  isMirrorAllowed: boolean;
  isBackupAutomatic: boolean;
  onPlayed: () => void;
  /** Une autre table tient déjà cet espace du wiki à jour. */
  isSpaceTaken: (collectionId: string) => boolean;
  /** Remplace les données de cette table, sans toucher aux autres. */
  restore: (swap: RestoreSwap) => void;
};

/**
 * Une table ouverte : ses données, ses écrans connectés et ses services. Rien
 * n'est partagé avec les autres tables, sauf le cache des musiques YouTube ;
 * aucune requête ne peut donc désigner ce qui est à une autre.
 */
export class Table {
  readonly router = express.Router();
  private deps: Dependencies;
  private sockets = new Map<IOSocket, TableRole>();
  /** Requêtes en cours qui peuvent écrire. */
  private writing = new Set<express.Request>();
  private attachSocket: (socket: IOSocket, viewerRole: ViewerRole) => void;
  private closeServices: () => Promise<void>;
  private getCounts: () => Promise<Omit<TableStats, "diskBytes">>;
  private getUserCounts: () => { players: number; boards: number };
  private configureServices: () => void;
  private disk: { bytes: Promise<number>; expiresAt: number } | null = null;

  private constructor(
    deps: Dependencies,
    services: {
      attachSocket: Table["attachSocket"];
      close: Table["closeServices"];
      getCounts: Table["getCounts"];
      getUserCounts: Table["getUserCounts"];
      configure: Table["configureServices"];
      routers: { api: express.Router; graphql: express.Router };
    }
  ) {
    this.deps = deps;
    this.attachSocket = services.attachSocket;
    this.closeServices = services.close;
    this.getCounts = services.getCounts;
    this.getUserCounts = services.getUserCounts;
    this.configureServices = services.configure;

    this.router.use((req, res, next) => {
      const { access, record } = deps;
      const inUrl = req.query.authorization;
      const token = getBearerToken(req);
      (req as express.Request & { role: TableRole | null }).role =
        token === null && typeof inUrl === "string" && acceptsMediaToken(req)
          ? access.getRole(record, inUrl, "media")
          : access.getRole(record, token);
      if (!["GET", "HEAD"].includes(req.method)) {
        this.writing.add(req);
        res.once("finish", () => this.writing.delete(req));
        res.once("close", () => this.writing.delete(req));
      }
      next();
    });
    this.router.use("/api", services.routers.api);
    this.router.use(services.routers.graphql);
  }

  static async open(deps: Dependencies): Promise<Table> {
    fs.mkdirpSync(deps.directory);
    const db = await initialize({ dataPath: deps.directory });
    try {
      return Table.create(deps, db);
    } catch (err) {
      await db.close().catch(() => undefined);
      throw err;
    }
  }

  private static create(
    deps: Dependencies,
    db: Awaited<ReturnType<typeof initialize>>
  ): Table {
    const { record, directory: dataDirectory, secrets, access } = deps;
    const fileStoragePath = path.join(dataDirectory, "files");

    const runTask = createResourceTaskProcessor();
    const pendingTasks = new Set<Promise<unknown>>();
    const processTask = (id: string, process: () => unknown): Promise<any> => {
      const task = runTask(id, process);
      pendingTasks.add(task);
      const forget = () => pendingTasks.delete(task);
      task.then(forget, forget);
      return task;
    };

    let isClosed = false;
    /**
     * Pour les données qu'une restauration remplace. Une demande arrivée trop
     * tard ne reçoit pas de réponse : son écran est déjà coupé.
     */
    const processDataTask: typeof processTask = (id, process) =>
      isClosed ? new Promise(() => undefined) : processTask(id, process);

    const createNextcloudClient = () => {
      const config = getNextcloudConfig(record, secrets);
      return config && new NextcloudClient(config);
    };
    const getSpaceName = () =>
      record.directory === "." ? "Navis" : `Navis – ${record.name}`;
    const isMirrored = () =>
      deps.isMirrorAllowed && record.outline?.isMirrored === true;
    const getCloudKey = () =>
      record.nextcloud &&
      [
        record.nextcloud.url,
        record.nextcloud.user,
        record.nextcloud.backupsDirectory,
      ].join("\n");

    const maps = new Maps({
      processTask: processDataTask,
      dataDirectory,
    });
    const settings = new Settings({ dataDirectory });
    const fileStorage = new FileStorage({ dataDirectory, db });
    const sessionRecordings = new SessionRecordings({
      dataDirectory,
      processTask,
      nextcloud: createNextcloudClient(),
      remoteDirectory: record.nextcloud?.directory,
    });
    const sounds = new Sounds({
      settings,
      dataDirectory,
      youTube: deps.youTube,
    });
    const outline = new Outline(getOutlineConfig(record, secrets));
    const outlineSpace = new OutlineSpace({
      outline,
      isAutomatic: isMirrored(),
      name: getSpaceName(),
      dataDirectory,
      getSource: createSpaceSource({ db, maps, fileStoragePath }),
    });
    const backups = new Backups({
      db,
      dataDirectory,
      nextcloud: createNextcloudClient(),
      cloudDirectory: record.nextcloud?.backupsDirectory,
      cloudKey: getCloudKey(),
      isAutomatic: deps.isBackupAutomatic,
      isSpaceTaken: deps.isSpaceTaken,
    });

    const emitter = new EventEmitter();
    sounds.onChange = (resource) => emitter.emit("invalidate", resource);
    maps.bubbles.onChange = (mapId) =>
      emitter.emit("invalidate", `Map:${mapId}`);
    maps.onHeroesSynced = (mapId) => emitter.emit("invalidate", `Map:${mapId}`);

    const roleOf = (req: express.Request) =>
      (req as express.Request & { role: TableRole | null }).role;
    const roleMiddleware: {
      dm: express.RequestHandler;
      pc: express.RequestHandler;
    } = {
      dm: (req, res, next) =>
        roleOf(req) === "DM" ? next() : unauthenticated(res),
      pc: (req, res, next) =>
        roleOf(req) !== null ? next() : unauthenticated(res),
    };

    const socketSessionStore = createSocketSessionStore();
    const getPlayers = () =>
      user.getUsers().filter(({ isDungeonMaster }) => !isDungeonMaster).length;
    const {
      router: graphqlRouter,
      socketIOGraphQLServer,
      user,
    } = createGraphQLRouter({
      socketServer: deps.io,
      socketSessionStore,
      roleMiddleware,
      db,
      fileStoragePath,
      getPublicUrl: () => `${deps.baseUrl}/table-${record.slug}`,
      getMediaToken: (viewerRole) =>
        viewerRole === "unauthenticated"
          ? ""
          : access.createToken(
              record,
              viewerRole === "admin" ? "DM" : "PC",
              "media"
            ),
      onPresenceChange: () => {
        if (getPlayers() > 0 || user.getBoardsCount() > 0) deps.onPlayed();
      },
      maps,
      settings,
      sessionRecordings,
      sounds,
      integrations: {
        get hasWiki() {
          return outline.isConfigured;
        },
        get hasCloud() {
          return sessionRecordings.canPublish;
        },
      },
      emitter,
    });

    const api = express.Router();
    api.get("/auth", (req, res) => {
      res.json({ data: { role: roleOf(req) } });
    });

    // la carte entière, secrets du MJ compris : les joueurs passent par GraphQL
    api.get("/active-map", roleMiddleware.dm, (_, res) => {
      const activeMapId = settings.get("currentMapId");
      res.json({
        error: null,
        data: { activeMap: activeMapId ? maps.get(activeMapId) : null },
      });
    });
    api.post("/active-map", roleMiddleware.dm, (req, res) => {
      const mapId = req.body.mapId;
      if (mapId === undefined) {
        res.status(404).json({
          error: {
            message: "Missing param 'mapId' in body.",
            code: "ERR_MISSING_MAP_ID",
          },
        });
        return;
      }
      const previousMapId = settings.get("currentMapId");
      settings.set("currentMapId", mapId);
      sounds.followMap(mapId, previousMapId);
      emitter.emit("invalidate", "Query.activeMap");
      res.json({ error: null, data: { activeMapId: mapId } });
    });

    api.use(
      createMapRouter({ roleMiddleware, maps, settings, sounds, emitter })
        .router
    );
    api.use(createFilesRouter({ roleMiddleware, fileStorage }).router);
    api.use(
      createSessionRecordingsRouter({ roleMiddleware, sessionRecordings })
        .router
    );
    api.use(createSoundsRouter({ roleMiddleware, sounds, emitter }).router);
    api.use(
      createOutlineRouter({ roleMiddleware, outline, outlineSpace }).router
    );
    api.use(
      createBackupsRouter({ roleMiddleware, backups, restart: deps.restore })
        .router
    );

    outlineSpace.startAutomatic();
    backups.startAutomatic();

    return new Table(deps, {
      routers: { api, graphql: graphqlRouter },
      attachSocket: (socket, role) => {
        socketSessionStore.set(socket, { id: socket.id, role });
        socketIOGraphQLServer.registerSocket(socket);
      },
      configure: () => {
        const nextcloud = createNextcloudClient();
        outline.configure(getOutlineConfig(record, secrets));
        outlineSpace.configure({
          isAutomatic: isMirrored(),
          name: getSpaceName(),
        });
        sessionRecordings.configure({
          nextcloud,
          remoteDirectory: record.nextcloud?.directory ?? "",
        });
        backups.configure({
          nextcloud,
          cloudDirectory: record.nextcloud?.backupsDirectory ?? "",
          cloudKey: getCloudKey(),
        });
        emitter.emit("invalidate", "Query.tableIntegrations");
      },
      getUserCounts: () => ({
        players: getPlayers(),
        boards: user.getBoardsCount(),
      }),
      getCounts: async () => {
        const count = async (name: string): Promise<number> =>
          (await db.get(`SELECT COUNT(*) AS "count" FROM "${name}"`)).count;
        return {
          mapCount: maps.getAll().length,
          characterCount: await count("libraryCharacters"),
          imageCount: await count("file_uploads"),
          sessionCount: settings.get("pastSessions").length,
          recordedSeconds: Math.round(
            sessionRecordings
              .list()
              .reduce((sum, { durationSeconds }) => sum + durationSeconds, 0)
          ),
        };
      },
      close: async () => {
        await outlineSpace.stop();
        backups.stop();
        sounds.close();
        // une écriture en retard abîmerait les données qu'on vient de remettre
        const deadline = Date.now() + DRAIN_MS;
        while (pendingTasks.size > 0 && Date.now() < deadline) {
          await Promise.race([
            Promise.all(
              Array.from(pendingTasks, (task) => task.catch(() => 0))
            ),
            new Promise((resolve) =>
              setTimeout(resolve, deadline - Date.now()).unref()
            ),
          ]);
        }
        isClosed = true;
        settings.close();
        // des requêtes préparées peuvent retenir la base : plus rien n'y écrit
        await db
          .close()
          .catch((err) => console.error("Fermeture :", err.message));
      },
    });
  }

  /** Un écran s'est identifié : il ne reçoit plus que ce qui est à la table. */
  attach(socket: IOSocket, role: TableRole, desiredRole: unknown) {
    this.sockets.set(socket, role);
    socket.once("disconnect", () => this.sockets.delete(socket));
    this.attachSocket(
      socket,
      role === "DM" && desiredRole === "admin" ? "admin" : "user"
    );
  }

  /** Leur mot de passe a changé : ces écrans doivent se reconnecter. */
  expel(role: TableRole | "all") {
    for (const [socket, socketRole] of Array.from(this.sockets)) {
      if (role !== "all" && socketRole !== role) continue;
      socket.emit("unauthorized");
      socket.disconnect(true);
    }
  }

  /** Les réglages de la table ont changé. */
  configure() {
    this.configureServices();
  }

  /** Le MJ, qui prépare seul, ne compte pas. */
  getPresence(): { players: number; boards: number } {
    return this.getUserCounts();
  }

  async getStats(): Promise<TableStats> {
    if (this.disk === null || this.disk.expiresAt < Date.now()) {
      this.disk = {
        bytes: Promise.all(
          DATA_ENTRIES.map((entry) =>
            getSize(path.join(this.deps.directory, entry))
          )
        ).then((sizes) => sizes.reduce((sum, size) => sum + size, 0)),
        expiresAt: Date.now() + DISK_CACHE_MS,
      };
    }
    return { ...(await this.getCounts()), diskBytes: await this.disk.bytes };
  }

  /** Coupe les écrans, qui reviennent d'eux-mêmes si la table rouvre. */
  async close() {
    for (const socket of Array.from(this.sockets.keys())) socket.conn.close();
    this.sockets.clear();
    // un envoi qui finirait plus tard écrirait dans des données remplacées
    for (const req of Array.from(this.writing)) req.socket.destroy();
    await this.closeServices();
  }
}
