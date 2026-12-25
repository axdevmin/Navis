import * as express from "express";
import { handleUnexpectedError } from "../util";
import { RecordingError, SessionRecordings } from "../session-recordings";

type Dependencies = {
  roleMiddleware: { dm: express.RequestHandler; pc: express.RequestHandler };
  sessionRecordings: SessionRecordings;
};

export default ({ roleMiddleware, sessionRecordings }: Dependencies) => {
  const router = express.Router();
  const rawBody = express.raw({ type: () => true, limit: "25mb" });

  /** Enveloppe `{ data, error }` commune, erreurs attendues comprises. */
  const handle =
    (process: (req: express.Request) => unknown): express.RequestHandler =>
    async (req, res) => {
      try {
        const data = await process(req);
        res.json({ error: null, data: data ?? null });
      } catch (err) {
        if (err instanceof RecordingError) {
          res.status(err.status).json({
            data: null,
            error: { message: err.message, code: err.code },
          });
          return;
        }
        handleUnexpectedError(res)(err);
      }
    };

  const bodyOf = (req: express.Request): Buffer => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new RecordingError(422, "ERR_EMPTY_BODY", "Contenu manquant.");
    }
    return req.body;
  };

  router.use("/session-recordings", roleMiddleware.dm);

  router.get(
    "/session-recordings",
    handle(() => ({
      canPublish: sessionRecordings.canPublish,
      recordings: sessionRecordings.list(),
    }))
  );

  router.post(
    "/session-recordings",
    handle((req) => sessionRecordings.create(String(req.body?.date ?? "")))
  );

  router.delete(
    "/session-recordings/:id",
    handle((req) => sessionRecordings.delete(req.params.id))
  );

  router.post(
    "/session-recordings/:id/parts",
    handle((req) =>
      sessionRecordings.addPart(
        req.params.id,
        String(req.body?.extension ?? "")
      )
    )
  );

  router.put(
    "/session-recordings/:id/parts/:part/chunks/:sequence",
    rawBody,
    handle((req) => {
      const part = Number(req.params.part);
      const sequence = Number(req.params.sequence);
      if (
        !Number.isInteger(part) ||
        !Number.isInteger(sequence) ||
        sequence < 0
      ) {
        throw new RecordingError(422, "ERR_INVALID_CHUNK", "Morceau invalide.");
      }
      return sessionRecordings.appendChunk(
        req.params.id,
        part,
        sequence,
        bodyOf(req),
        Number(req.query.duration)
      );
    })
  );

  router.post(
    "/session-recordings/:id/finish",
    handle((req) => sessionRecordings.finish(req.params.id))
  );

  router.post(
    "/session-recordings/:id/publish",
    handle((req) => sessionRecordings.publish(req.params.id))
  );

  router.post(
    "/session-recordings/:id/captures",
    rawBody,
    handle((req) =>
      sessionRecordings.addCapture(req.params.id, bodyOf(req), {
        caption: String(req.query.caption ?? ""),
        offsetSeconds: Number(req.query.offset),
      })
    )
  );

  router.get("/session-recordings/:id/captures/:captureId", (req, res) => {
    try {
      res.sendFile(
        sessionRecordings.getCapturePath(req.params.id, req.params.captureId)
      );
    } catch (err) {
      res.status(err instanceof RecordingError ? err.status : 500).end();
    }
  });

  router.patch(
    "/session-recordings/:id/captures/:captureId",
    handle((req) =>
      sessionRecordings.updateCapture(
        req.params.id,
        req.params.captureId,
        String(req.body?.caption ?? "")
      )
    )
  );

  router.delete(
    "/session-recordings/:id/captures/:captureId",
    handle((req) =>
      sessionRecordings.deleteCapture(req.params.id, req.params.captureId)
    )
  );

  return { router };
};
