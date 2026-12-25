import * as express from "express";
import * as fs from "fs";
import * as path from "path";
import { pipeline } from "stream";
import { promisify } from "util";
import { BackupError, Backups, RestoreSwap } from "../backups";
import { getTmpFile, handleUnexpectedError } from "../util";

type Dependencies = {
  roleMiddleware: { dm: express.RequestHandler };
  backups: Backups;
  restart: (swap: RestoreSwap) => void;
};

export default ({ roleMiddleware, backups, restart }: Dependencies) => {
  const router = express.Router();

  const handle =
    (process: (req: express.Request) => unknown): express.RequestHandler =>
    async (req, res) => {
      try {
        res.json({ error: null, data: (await process(req)) ?? null });
      } catch (err) {
        if (err instanceof BackupError) {
          res.status(err.status).json({
            data: null,
            error: { message: err.message, code: err.code },
          });
          return;
        }
        handleUnexpectedError(res)(err);
      }
    };

  router.use("/backups", roleMiddleware.dm);

  router.get(
    "/backups",
    handle(() => backups.getStatus())
  );

  router.post(
    "/backups",
    handle(() => backups.create("manuelle"))
  );

  router.post(
    "/backups/import",
    handle(async (req) => {
      const filePath = getTmpFile(".tar.gz");
      try {
        await promisify(pipeline)(req, fs.createWriteStream(filePath));
        return await backups.import(filePath);
      } finally {
        await fs.promises.unlink(filePath).catch(() => undefined);
      }
    })
  );

  router.get("/backups/:name/file", (req, res) => {
    try {
      const filePath = backups.getPath(req.params.name);
      res.download(filePath, path.basename(filePath));
    } catch (err) {
      res.status(err instanceof BackupError ? err.status : 500).end();
    }
  });

  router.post("/backups/:name/restore", (req, res, next) =>
    handle(async () => {
      const swap = await backups.prepareRestore(req.params.name);
      // d'abord répondre : le redémarrage coupe toutes les connexions
      res.once("finish", () => setTimeout(() => restart(swap), 200));
      return { bootId: backups.bootId };
    })(req, res, next)
  );

  router.delete(
    "/backups/:name",
    handle((req) => backups.delete(req.params.name))
  );

  return { router };
};
