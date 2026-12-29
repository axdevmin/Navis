import express from "express";
import path from "path";
import favicon from "serve-favicon";
import logger from "morgan";
import bodyParser from "body-parser";
import fs from "fs-extra";
import http from "http";
import { Server as SocketIOServer } from "socket.io";
import busboy from "connect-busboy";
import createFilesRouter from "./routes/files";
import createMapRouter from "./routes/map";
import { Maps } from "./maps";
import { Settings } from "./settings";
import { FileStorage } from "./file-storage";
import { createResourceTaskProcessor } from "./util";
import { initialize } from "./database";
import { createSocketSessionStore } from "./socket-session-store";
import { EventEmitter } from "events";
import type { getEnv } from "./env";
import createGraphQLRouter from "./routes/graphql";
import createNotesRouter from "./routes/notes";
import createSessionRecordingsRouter from "./routes/session-recordings";
import { SessionRecordings } from "./session-recordings";
import { Sounds } from "./sounds";
import { YouTubeAudio } from "./youtube-audio";
import createSoundsRouter from "./routes/sounds";
import { NextcloudClient } from "./nextcloud";
import createOutlineRouter from "./routes/outline";
import { Outline } from "./outline";
import { OutlineSpace } from "./outline-space";
import { createSpaceSource } from "./outline-space-source";
import { Backups, RestoreSwap } from "./backups";
import createBackupsRouter from "./routes/backups";
import type {
  ErrorRequestHandler,
  RequestHandler,
  Request,
} from "express-serve-static-core";

type RequestWithRole = Request & { role: string | null };
type ErrorWithStatus = Error & { status: number };

export const bootstrapServer = async (
  env: ReturnType<typeof getEnv>,
  options: {
    /** Redémarre Navis en remplaçant ses données entre l'arrêt et le départ. */
    restart: (swap: RestoreSwap) => void;
  }
) => {
  fs.mkdirpSync(env.DATA_DIRECTORY);

  const db = await initialize({
    dataPath: env.DATA_DIRECTORY,
    databasePath: path.join(env.DATA_DIRECTORY, `db.sqlite`),
  });

  const app = express();
  const apiRouter = express.Router();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: "/api/socket.io",
  });

  const processTask = createResourceTaskProcessor();

  const maps = new Maps({ processTask, dataDirectory: env.DATA_DIRECTORY });
  const settings = new Settings({ dataDirectory: env.DATA_DIRECTORY });
  const fileStorage = new FileStorage({
    dataDirectory: env.DATA_DIRECTORY,
    db,
  });

  const sessionRecordings = new SessionRecordings({
    dataDirectory: env.DATA_DIRECTORY,
    processTask,
    nextcloud: env.NEXTCLOUD ? new NextcloudClient(env.NEXTCLOUD) : null,
  });

  const sounds = new Sounds({
    settings,
    dataDirectory: env.DATA_DIRECTORY,
    youTube: new YouTubeAudio({ dataDirectory: env.DATA_DIRECTORY }),
  });

  app.use(busboy());

  // Not sure if this is needed, Chrome seems to grab the favicon just fine anyway
  // Maybe for cross-browser support
  app.use(logger("dev"));
  app.use(
    favicon(path.resolve(env.PUBLIC_PATH, "images", "icons", "favicon.ico"))
  );

  // Needed to handle JSON posts, size limit of 50mb
  app.use(bodyParser.json({ limit: "50mb" }));
  app.use(bodyParser.urlencoded({ limit: "50mb", extended: true }));

  const getRole = (password: string) => {
    let role = null;
    if (env.PC_PASSWORD) {
      if (password === env.PC_PASSWORD) {
        role = "PC";
      }
    } else {
      role = "PC";
    }
    if (env.DM_PASSWORD) {
      if (password === env.DM_PASSWORD) {
        role = "DM";
      }
    } else {
      role = "DM";
    }
    return role;
  };

  const authorizationMiddleware: RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization;
    const authParam = req.query.authorization;
    let token = null;

    if (typeof authHeader === "string") {
      token = authHeader.split(" ")[1] ?? null;
    } else if (typeof authParam === "string") {
      token = authParam;
    }

    (req as RequestWithRole).role = getRole(token as string);
    next();
  };

  const requiresPcRole: RequestHandler = (req, res, next) => {
    const { role } = req as RequestWithRole;
    if (role === "DM" || role === "PC") {
      next();
      return;
    }

    res.status(401).json({
      data: null,
      error: {
        message: "Unauthenticated Access",
        code: "ERR_UNAUTHENTICATED_ACCESS",
      },
    });
  };

  const requiresDmRole: RequestHandler = (req, res, next) => {
    if ((req as RequestWithRole).role === "DM") {
      next();
      return;
    }
    res.status(401).json({
      data: null,
      error: {
        message: "Unauthenticated Access",
        code: "ERR_UNAUTHENTICATED_ACCESS",
      },
    });
  };

  const roleMiddleware = {
    dm: requiresDmRole,
    pc: requiresPcRole,
  };

  app.use(authorizationMiddleware);

  const emitter = new EventEmitter();
  sounds.onChange = (resource) => emitter.emit("invalidate", resource);
  maps.bubbles.onChange = (mapId) => emitter.emit("invalidate", `Map:${mapId}`);
  maps.onHeroesSynced = (mapId) => emitter.emit("invalidate", `Map:${mapId}`);

  apiRouter.get("/auth", (req, res) => {
    return res.status(200).json({
      data: {
        role: (req as RequestWithRole).role,
      },
    });
  });

  // la carte entière, secrets du MJ compris : les joueurs passent par GraphQL
  apiRouter.get("/active-map", requiresDmRole, (req, res) => {
    let activeMap = null;
    const activeMapId = settings.get("currentMapId");
    if (activeMapId) {
      activeMap = maps.get(activeMapId);
    }

    res.status(200).json({
      error: null,
      data: {
        activeMap,
      },
    });
  });

  apiRouter.post("/active-map", requiresDmRole, (req, res) => {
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

    res.json({
      error: null,
      data: {
        activeMapId: mapId,
      },
    });
  });

  const { router: mapsRouter } = createMapRouter({
    roleMiddleware,
    maps,
    settings,
    sounds,
    emitter,
  });
  const { router: fileRouter } = createFilesRouter({
    roleMiddleware,
    fileStorage,
  });

  const { router: sessionRecordingsRouter } = createSessionRecordingsRouter({
    roleMiddleware,
    sessionRecordings,
  });

  const outline = new Outline(env.OUTLINE);
  const outlineSpace = new OutlineSpace({
    outline,
    isAutomatic: env.OUTLINE_MIROIR,
    dataDirectory: env.DATA_DIRECTORY,
    getSource: createSpaceSource({
      db,
      maps,
      fileStoragePath: path.join(env.DATA_DIRECTORY, "files"),
    }),
  });
  outlineSpace.startAutomatic();
  const { router: outlineRouter } = createOutlineRouter({
    roleMiddleware,
    outline,
    outlineSpace,
  });

  const backups = new Backups({
    db,
    dataDirectory: env.DATA_DIRECTORY,
    nextcloud: env.NEXTCLOUD ? new NextcloudClient(env.NEXTCLOUD) : null,
    isAutomatic: env.SAUVEGARDE_AUTO,
  });
  backups.startAutomatic();
  const { router: backupsRouter } = createBackupsRouter({
    roleMiddleware,
    backups,
    restart: options.restart,
  });

  const socketSessionStore = createSocketSessionStore();

  const { router: graphqlRouter, socketIOGraphQLServer } = createGraphQLRouter({
    socketServer: io,
    socketSessionStore,
    roleMiddleware,
    db,
    fileStoragePath: path.join(env.DATA_DIRECTORY, "files"),
    publicUrl: env.PUBLIC_URL,
    maps,
    settings,
    sessionRecordings,
    sounds,
    emitter,
  });
  const notesImportRouter = createNotesRouter({ db, roleMiddleware });

  apiRouter.use(mapsRouter);
  // apiRouter.use(notesRouter);
  apiRouter.use(fileRouter);
  apiRouter.use(sessionRecordingsRouter);
  apiRouter.use(createSoundsRouter({ roleMiddleware, sounds, emitter }).router);
  apiRouter.use(outlineRouter);
  apiRouter.use(backupsRouter);
  app.use(graphqlRouter);
  apiRouter.use(notesImportRouter);

  app.use("/api", apiRouter);

  const indexHtml = path.join(env.PUBLIC_PATH, "index.html");
  // Relu quand le fichier change : sinon, après un `npm run build`, un serveur
  // déjà lancé continuait de servir l'ancien index.html, qui pointe vers des
  // fichiers JS supprimés (page blanche ou « Échec du chargement »).
  let indexHtmlCache: { mtimeMs: number; content: string } | null = null;
  const getIndexHtmlContent = (): string => {
    const { mtimeMs } = fs.statSync(indexHtml);
    if (indexHtmlCache === null || indexHtmlCache.mtimeMs !== mtimeMs) {
      indexHtmlCache = {
        mtimeMs,
        content: fs
          .readFileSync(indexHtml, "utf-8")
          .replace(/__PUBLIC_URL_PLACEHOLDER__/g, env.PUBLIC_URL)
          .replace(/<base href="\/" \/>/, `<base href="${env.PUBLIC_URL}/" />`),
      };
    }
    return indexHtmlCache.content;
  };

  app.get("/", (_, res) => {
    res.send(getIndexHtmlContent());
  });

  app.get("/mj", (_, res) => {
    res.send(getIndexHtmlContent());
  });

  // Deprecated route for backwards compatibility
  app.get("/dm", (_, res) => {
    res.redirect("/mj");
  });

  app.get("/mj", (_, res) => {
    res.send(getIndexHtmlContent());
  });

  // Consider all URLs under /public/ as static files, and return them raw.
  app.use(
    express.static(path.join(env.PUBLIC_PATH), {
      maxAge: "1y",
    })
  );

  // catch 404 and forward to error handler
  app.use((req, res, next) => {
    const err = new Error("Not Found");
    (err as ErrorWithStatus).status = 404;
    next(err);
  });

  // error handlers

  // development error handler
  // will print stacktrace
  if (app.get("env") === "development") {
    app.use(((err, _, res) => {
      res.status(err.status || 500);
      res.render("error", {
        message: err.message,
        error: err,
      });
    }) as ErrorRequestHandler);
  }

  // production error handler
  // no stacktraces leaked to user
  app.use(((err, req, res) => {
    console.log(err);
    res.status(err.status || 500);
    res.render("error", {
      message: err.message,
      error: {},
    });
  }) as ErrorRequestHandler);

  const authenticatedSockets = new Set();

  io.on("connection", (socket) => {
    console.log(`WS client ${socket.handshake.address} ${socket.id} connected`);

    socketSessionStore.set(socket, {
      id: socket.id,
      role: "unauthenticated",
    });

    socket.on("authenticate", ({ password, desiredRole }) => {
      socketIOGraphQLServer.disposeSocket(socket);
      socket.removeAllListeners();

      const role = getRole(password);
      if (role === null) {
        console.log(
          `WS ${socket.handshake.address} ${socket.id} client authenticate failed`
        );
        return;
      }

      console.log(
        `WS client ${socket.handshake.address} ${socket.id} authenticate ${role}`
      );

      authenticatedSockets.add(socket);
      socketSessionStore.set(socket, {
        id: socket.id,
        role: role === "DM" ? desiredRole : "user",
      });

      socketIOGraphQLServer.registerSocket(socket);

      socket.emit("authenticated");
    });

    socket.once("disconnect", function () {
      authenticatedSockets.delete(socket);
    });
  });

  /** Libère la base et les minuteries, pour repartir sur d'autres données. */
  const close = async () => {
    await outlineSpace.stop();
    backups.stop();
    sounds.close();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    // des requêtes préparées peuvent retenir la base : plus rien n'y écrit
    await db.close().catch((err) => console.error("Fermeture :", err.message));
  };

  return { app, httpServer, io, close };
};
