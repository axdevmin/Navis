import * as express from "express";
import { Outline, OutlineError } from "../outline";
import { OutlineSpace } from "../outline-space";
import { handleUnexpectedError } from "../util";

type Dependencies = {
  roleMiddleware: { dm: express.RequestHandler; pc: express.RequestHandler };
  outline: Outline;
  outlineSpace: OutlineSpace;
};

export default ({ roleMiddleware, outline, outlineSpace }: Dependencies) => {
  const router = express.Router();

  const handle =
    (process: (req: express.Request) => unknown): express.RequestHandler =>
    async (req, res) => {
      try {
        res.json({ error: null, data: await process(req) });
      } catch (err) {
        if (err instanceof OutlineError) {
          res.status(err.status).json({
            data: null,
            error: { message: err.message, code: err.code },
          });
          return;
        }
        handleUnexpectedError(res)(err);
      }
    };

  router.get(
    "/outline/address",
    roleMiddleware.pc,
    handle(() => ({ url: outline.address }))
  );

  // pour les joueurs : le plateau et les téléphones attendent la même carte
  router.get(
    "/outline/memories",
    roleMiddleware.pc,
    handle(() => (outline.isConfigured ? outline.getMemories() : []))
  );

  router.get(
    "/outline/search",
    roleMiddleware.dm,
    handle(async (req) => ({
      isConfigured: outline.isConfigured,
      address: outline.address,
      results: outline.isConfigured
        ? await outline.search(String(req.query.query ?? ""))
        : [],
    }))
  );

  router.get(
    "/outline/characters",
    roleMiddleware.dm,
    handle(() => (outline.isConfigured ? outline.getCharacters() : []))
  );

  router.get(
    "/outline/documents/:id",
    roleMiddleware.dm,
    handle((req) => outline.getDocument(req.params.id))
  );

  router.get(
    "/outline/space",
    roleMiddleware.dm,
    handle(async (req) => ({
      ...(await outlineSpace.getStatus()),
      mapPageId: outlineSpace.getMapPageId(String(req.query.map ?? "")),
    }))
  );

  router.post(
    "/outline/space",
    roleMiddleware.dm,
    handle(() => {
      if (!outline.isConfigured) {
        throw new OutlineError(
          503,
          "ERR_OUTLINE_NOT_CONFIGURED",
          "Le wiki n'est pas relié à Navis."
        );
      }
      outlineSpace.start();
      return outlineSpace.getStatus();
    })
  );

  // sans mot de passe, comme les cartes : c'est la signature qui protège
  router.get("/outline/images/:id", async (req, res) => {
    try {
      const { type, stream } = await outline.getImage(
        req.params.id,
        String(req.query.s ?? "")
      );
      res.setHeader("Content-Type", type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=3600");
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    } catch (err) {
      res.status(err instanceof OutlineError ? err.status : 500).end();
    }
  });

  return { router };
};
