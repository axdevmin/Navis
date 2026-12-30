import express from "express";
import path from "path";
import favicon from "serve-favicon";
import logger from "morgan";
import bodyParser from "body-parser";
import fs from "fs-extra";
import http from "http";
import { Server as SocketIOServer } from "socket.io";
import busboy from "connect-busboy";
import type { getEnv } from "./env";
import { IdeaBox } from "./ideas";
import createTablesRouter from "./routes/tables";
import { Access, AttemptLimiter } from "./tables/access";
import { TableRecord, TableRegistry } from "./tables/registry";
import { Secrets } from "./tables/secrets";
import { TableSettings } from "./tables/settings";
import { Tables } from "./tables/tables";
import { YouTubeAudio } from "./youtube-audio";

const TABLE_PATH = "/table-:slug([a-z0-9-]+)";

export const bootstrapServer = async (env: ReturnType<typeof getEnv>) => {
  fs.mkdirpSync(env.DATA_DIRECTORY);
  const secrets = Secrets.load(env.DATA_DIRECTORY);
  const registry = await TableRegistry.load(env.DATA_DIRECTORY, secrets, {
    dmPassword: env.DM_PASSWORD,
    pcPassword: env.PC_PASSWORD,
    outline: env.OUTLINE,
    nextcloud: env.NEXTCLOUD,
  });
  const access = new Access({
    registry,
    secrets,
    adminPassword: env.ADMIN_PASSWORD,
  });

  const app = express();
  // l'adresse du visiteur, donnée par le proxy ; crue seulement s'il est sur
  // le même réseau que Navis
  app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: "/api/socket.io",
  });

  const tables = new Tables({
    registry,
    access,
    secrets,
    io,
    youTube: new YouTubeAudio({ dataDirectory: env.DATA_DIRECTORY }),
    baseUrl: env.PUBLIC_URL,
    isMirrorAllowed: env.OUTLINE_MIROIR,
    isBackupAutomatic: env.SAUVEGARDE_AUTO,
  });
  const { publicRouter, tableRouter, adminRouter } = createTablesRouter({
    registry,
    tables,
    access,
    settings: new TableSettings({
      registry,
      tables,
      access,
      secrets,
      isMirrorAllowed: env.OUTLINE_MIROIR,
    }),
    limiter: new AttemptLimiter(),
    ideas: new IdeaBox({ dataDirectory: env.DATA_DIRECTORY }),
    dataDirectory: env.DATA_DIRECTORY,
  });

  app.use(busboy());

  // Not sure if this is needed, Chrome seems to grab the favicon just fine anyway
  // Maybe for cross-browser support
  // un mot de passe ou un jeton passé dans l'adresse n'entre pas au journal
  logger.token("url", (req) =>
    (req as express.Request).originalUrl.replace(
      /([?&](?:authorization|password|s)=)[^&]*/g,
      "$1…"
    )
  );
  app.use(logger("dev", { skip: () => process.env.NODE_ENV === "test" }));
  app.use(
    favicon(path.resolve(env.PUBLIC_PATH, "images", "icons", "favicon.ico"))
  );

  // sans mot de passe, ces adresses n'ont à recevoir que peu de choses
  app.use(
    ["/api", `${TABLE_PATH}/api/auth`],
    bodyParser.json({ limit: "1mb" })
  );

  // Needed to handle JSON posts, size limit of 50mb
  app.use(bodyParser.json({ limit: "50mb" }));
  app.use(bodyParser.urlencoded({ limit: "50mb", extended: true }));

  app.use("/api", publicRouter);
  app.use("/api/admin", adminRouter);

  const notFound: express.RequestHandler = (_, res) => {
    res.status(404).json({
      data: null,
      error: { message: "Introuvable.", code: "ERR_NOT_FOUND" },
    });
  };

  // Plusieurs MJ partagent cette adresse : ouvert à part, un fichier envoyé par
  // l'un ne doit rien pouvoir exécuter, ni lire les accès retenus par le
  // navigateur d'un autre. Sans effet sur les images et les sons affichés.
  const sealContent: express.RequestHandler = (_, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'"
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  };

  const findTable: express.RequestHandler = (req, res, next) => {
    const record = registry.findBySlug(req.params.slug.toLowerCase());
    res.locals.table = record && !record.isArchived ? record : null;
    next();
  };

  // les services de la table demandée, et d'elle seule
  app.use(TABLE_PATH, findTable, (req, res, next) => {
    if (!/^\/(?:api|files)(?:\/|$)/.test(req.path)) return next();
    const record = res.locals.table as TableRecord | null;
    if (record === null) return notFound(req, res, next);
    const serve: express.RequestHandler = (req, res, next) => {
      const table = tables.getOpen(record.id);
      if (table) return table.router(req, res, next);
      res.status(503).json({
        data: null,
        error: {
          message: "Cette table redémarre. Réessayez dans un instant.",
          code: "ERR_TABLE_CLOSED",
        },
      });
    };
    const forTable = express.Router();
    forTable.use(sealContent);
    forTable.use("/api", tableRouter);
    forTable.use(serve);
    forTable(req, res, () => notFound(req, res, next));
  });

  // Portraits enregistrés avec leur ancienne adresse complète : l'empreinte
  // dans leur nom ne désigne que des images de la première table.
  app.get("/files/token-image/:name", sealContent, (req, res, next) => {
    const { name } = req.params;
    if (!/^[0-9a-f]{64}\.[a-z0-9]{1,10}$/i.test(name)) return next();
    res.sendFile(
      path.join(
        registry.getDirectory(registry.getDefault()),
        "files",
        "token-image",
        name
      ),
      { maxAge: "1y" },
      (err) => {
        if (err && !res.headersSent) next();
      }
    );
  });

  // --- Pages ---------------------------------------------------------------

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

  /** Garde les réglages passés dans l'adresse, comme `?map_only`. */
  const redirectTo =
    (getPath: (req: express.Request) => string): express.RequestHandler =>
    (req, res) => {
      const at = req.originalUrl.indexOf("?");
      const search = at === -1 ? "" : req.originalUrl.slice(at);
      res.redirect(env.PUBLIC_URL + getPath(req) + search);
    };
  const getDefaultPath = () => `/table-${registry.getDefault().slug}`;

  app.get("/", (req, res, next) => {
    // le projecteur et les liens d'avant les tables mènent à la première
    if ("map_only" in req.query || "password" in req.query) {
      return redirectTo(getDefaultPath)(req, res, next);
    }
    res.send(getIndexHtmlContent());
  });
  app.get(
    ["/mj", "/dm"],
    redirectTo(() => `${getDefaultPath()}/mj`)
  );
  app.get("/admin", (_, res) => {
    res.send(getIndexHtmlContent());
  });
  app.get(
    [TABLE_PATH, `${TABLE_PATH}/:screen(mj)`],
    findTable,
    (req, res, next) => {
      const record = res.locals.table as TableRecord | null;
      if (record !== null && record.slug !== req.params.slug) {
        return redirectTo(
          () =>
            `/table-${record.slug}${
              req.params.screen ? `/${req.params.screen}` : ""
            }`
        )(req, res, next);
      }
      // la page elle-même explique que cette table n'existe pas
      res.status(record === null ? 404 : 200).send(getIndexHtmlContent());
    }
  );

  // Consider all URLs under /public/ as static files, and return them raw.
  app.use(
    express.static(path.join(env.PUBLIC_PATH), {
      maxAge: "1y",
    })
  );

  app.use(notFound);

  // aucun détail interne au visiteur
  app.use(((err, _, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number(err.status) || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
      data: null,
      error: { message: "La demande a échoué.", code: "ERR_UNEXPECTED" },
    });
  }) as express.ErrorRequestHandler);

  io.on("connection", (socket) => {
    console.log(`WS client ${socket.handshake.address} ${socket.id} connected`);
    socket.on("authenticate", (message) =>
      tables.authenticate(socket, message)
    );
  });

  await tables.openAll();

  /** Libère les bases et les minuteries. */
  const close = async () => {
    await tables.closeAll();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  };

  return { app, httpServer, io, registry, tables, close };
};
