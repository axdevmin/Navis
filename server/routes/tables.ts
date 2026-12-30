import * as express from "express";
import { promises as fs } from "fs";
import { IdeaBox, IdeaError } from "../ideas";
import { OutlineError } from "../outline";
import { Access, AttemptLimiter } from "../tables/access";
import {
  MIN_PASSWORD_LENGTH,
  TableError,
  TableRecord,
  TableRegistry,
} from "../tables/registry";
import type { Editor, TableSettings } from "../tables/settings";
import { getBearerToken } from "../tables/table";
import type { Tables } from "../tables/tables";
import { handleUnexpectedError } from "../util";

type Dependencies = {
  registry: TableRegistry;
  tables: Tables;
  settings: TableSettings;
  access: Access;
  limiter: AttemptLimiter;
  ideas: IdeaBox;
  dataDirectory: string;
};

type Handler = (req: express.Request, res: express.Response) => unknown;

/** Enveloppe `{ data, error }` commune, erreurs attendues comprises. */
const handle =
  (process: Handler): express.RequestHandler =>
  async (req, res) => {
    // mots de passe et réglages : rien ne doit rester dans un cache
    res.setHeader("Cache-Control", "no-store");
    try {
      const data = await process(req, res);
      res.json({ error: null, data: data ?? null });
    } catch (err) {
      if (
        err instanceof TableError ||
        err instanceof OutlineError ||
        err instanceof IdeaError
      ) {
        res.status(err.status).json({
          data: null,
          error: { message: err.message, code: err.code },
        });
        return;
      }
      handleUnexpectedError(res)(err);
    }
  };

const forbidden = () =>
  new TableError(401, "ERR_UNAUTHENTICATED_ACCESS", "Reconnectez-vous.");

export default ({
  registry,
  tables,
  settings,
  access,
  limiter,
  ideas,
  dataDirectory,
}: Dependencies) => {
  /** Vérifie un mot de passe, sans laisser les essayer en rafale. */
  const attempt = async <T>(
    key: string,
    check: () => Promise<T | null> | T | null
  ): Promise<T> => {
    const delay = limiter.getDelay(key);
    if (delay > 0) {
      const minutes = Math.ceil(delay / 60);
      throw new TableError(
        429,
        "ERR_TOO_MANY_ATTEMPTS",
        `Trop d'essais. Attendez ${minutes} minute${
          minutes > 1 ? "s" : ""
        } avant de réessayer.`
      );
    }
    limiter.begin(key);
    const result = await check();
    if (result === null) {
      throw new TableError(
        401,
        "ERR_WRONG_PASSWORD",
        "Ce n'est pas le bon mot de passe."
      );
    }
    limiter.succeed(key);
    return result;
  };

  const getPassword = (req: express.Request) =>
    typeof req.body?.password === "string" ? req.body.password : "";

  const isPlaying = (record: TableRecord) => {
    const presence = tables.getOpen(record.id)?.getPresence();
    return !!presence && presence.players + presence.boards > 0;
  };

  /** Ce que tout visiteur peut savoir : ni les joueurs, ni les réglages. */
  const toPublic = (record: TableRecord) => ({
    id: record.id,
    slug: record.slug,
    name: record.name,
    gameMaster: record.gameMaster,
    description: record.description,
    isDefault: record.directory === ".",
    isPlaying: isPlaying(record),
    lastPlayedAt: record.lastPlayedAt,
  });

  // --- Accueil -------------------------------------------------------------

  const publicRouter = express.Router();
  publicRouter.get(
    "/tables",
    handle(() =>
      registry
        .list()
        .filter(({ isListed, isArchived }) => isListed && !isArchived)
        .map(toPublic)
        .sort(
          (a, b) =>
            Number(b.isPlaying) - Number(a.isPlaying) ||
            (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) ||
            a.name.localeCompare(b.name, "fr")
        )
    )
  );

  // --- Boîte à idées --------------------------------------------------------

  // ouverte à tous comme l'accueil : on y ajoute, sans rien pouvoir effacer
  const ideaLimiter = new AttemptLimiter({ max: 10, windowMs: 10 * 60 * 1000 });
  publicRouter.get(
    "/ideas",
    handle(() => ideas.read())
  );
  publicRouter.post(
    "/ideas",
    handle((req) => {
      const key = req.ip ?? "";
      if (ideaLimiter.getDelay(key) > 0) {
        throw new TableError(
          429,
          "ERR_TOO_MANY_IDEAS",
          "Beaucoup d'idées d'un coup ! Revenez dans quelques minutes."
        );
      }
      ideaLimiter.begin(key);
      return ideas.add(req.body ?? {});
    })
  );

  // --- Réglages, les mêmes pour le MJ et pour l'administrateur --------------

  const createSettingsRouter = (
    editor: Editor,
    getId: (req: express.Request) => string
  ) => {
    const router = express.Router({ mergeParams: true });
    const describe = async (record: TableRecord) => {
      const table = tables.getOpen(record.id);
      return {
        ...settings.describe(record),
        status: tables.getStatus(record.id),
        // une table abîmée ne doit pas cacher les autres à l'administrateur
        stats: table
          ? await table.getStats().catch((err) => {
              console.error(`Chiffres de « ${record.name} » :`, err);
              return null;
            })
          : null,
        presence: table?.getPresence() ?? null,
      };
    };

    router.get(
      "/",
      handle((req) => describe(registry.get(getId(req))))
    );
    router.patch(
      "/",
      handle(async (req) =>
        describe(await settings.update(getId(req), req.body ?? {}, editor))
      )
    );
    router.put(
      "/passwords/:role(dm|pc)",
      handle(async (req) => {
        const token = await settings.setPassword(
          getId(req),
          req.params.role as "dm" | "pc",
          req.body?.password
        );
        return {
          ...(await describe(registry.get(getId(req)))),
          // seul le MJ de cette table en a l'usage
          token: editor === "dm" ? token : undefined,
        };
      })
    );
    router.put(
      "/outline",
      handle((req) =>
        describe(settings.setOutline(getId(req), req.body ?? {}, editor))
      )
    );
    router.delete(
      "/outline",
      handle((req) => describe(settings.setOutline(getId(req), null, editor)))
    );
    router.post(
      "/outline/test",
      handle((req) => settings.testOutline(getId(req), req.body ?? {}, editor))
    );
    router.put(
      "/nextcloud",
      handle((req) =>
        describe(settings.setNextcloud(getId(req), req.body ?? {}, editor))
      )
    );
    router.delete(
      "/nextcloud",
      handle((req) => describe(settings.setNextcloud(getId(req), null, editor)))
    );
    router.post(
      "/nextcloud/test",
      handle((req) =>
        settings.testNextcloud(getId(req), req.body ?? {}, editor)
      )
    );
    return { router, describe };
  };

  // --- Une table -----------------------------------------------------------

  const getRecord = (res: express.Response) => res.locals.table as TableRecord;

  /** Sous /table-…/api, avant les routes de la table elle-même. */
  const tableRouter = express.Router();
  tableRouter.get(
    "/table",
    handle((_, res) => toPublic(getRecord(res)))
  );
  tableRouter.post(
    "/auth",
    handle((req, res) => {
      const record = getRecord(res);
      return attempt(`${record.id} ${req.ip}`, async () => {
        const role = await access.logIn(record, getPassword(req));
        return role && { role, token: access.createToken(record, role) };
      });
    })
  );
  const dmSettings = createSettingsRouter(
    "dm",
    (req) => getRecord(req.res!).id
  );
  tableRouter.use(
    "/table/settings",
    (req, res, next) => {
      const role = access.getRole(getRecord(res), getBearerToken(req));
      if (role === "DM") return next();
      handle(() => {
        throw forbidden();
      })(req, res, next);
    },
    dmSettings.router
  );

  // --- Administration ------------------------------------------------------

  const adminRouter = express.Router();
  adminRouter.get(
    "/auth",
    handle((req) => ({
      hasAdmin: access.hasAdmin,
      isAdmin: access.isAdmin(getBearerToken(req)),
    }))
  );
  adminRouter.post(
    "/auth",
    handle((req) => {
      if (!access.hasAdmin) {
        throw new TableError(
          503,
          "ERR_NO_ADMIN",
          "Ce serveur n'a pas de mot de passe administrateur."
        );
      }
      return attempt(`admin ${req.ip}`, () => {
        const token = access.logInAdmin(getPassword(req));
        return token && { token };
      });
    })
  );
  adminRouter.use((req, res, next) => {
    if (access.isAdmin(getBearerToken(req))) return next();
    handle(() => {
      throw forbidden();
    })(req, res, next);
  });

  const adminSettings = createSettingsRouter("admin", (req) => req.params.id);
  adminRouter.get(
    "/tables",
    handle(async () => {
      const disk = await fs.statfs(dataDirectory).catch(() => null);
      return {
        tables: await Promise.all(registry.list().map(adminSettings.describe)),
        freeBytes: disk && disk.bavail * disk.bsize,
        minPasswordLength: MIN_PASSWORD_LENGTH,
      };
    })
  );
  adminRouter.post(
    "/tables",
    handle(async (req) => {
      const text = (key: string) =>
        typeof req.body?.[key] === "string" ? req.body[key].trim() : "";
      const record = await registry.create({
        name: text("name"),
        slug: text("slug"),
        gameMaster: text("gameMaster"),
        description: text("description"),
        isListed: req.body?.isListed !== false,
        dmPassword: String(req.body?.dmPassword ?? ""),
        pcPassword: String(req.body?.pcPassword ?? ""),
      });
      await tables.open(record);
      return adminSettings.describe(record);
    })
  );
  adminRouter.post(
    "/tables/:id/reopen",
    handle(async (req) => {
      const record = registry.get(req.params.id);
      if (!record.isArchived) await tables.open(record);
      return adminSettings.describe(record);
    })
  );
  adminRouter.use("/tables/:id", adminSettings.router);
  adminRouter.put(
    "/ideas",
    handle((req) => ideas.replace(req.body ?? {}))
  );

  return { publicRouter, tableRouter, adminRouter };
};
