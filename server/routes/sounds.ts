import * as express from "express";
import type { EventEmitter } from "events";
import { handleUnexpectedError } from "../util";
import { MAX_SOUND_BYTES, SoundError, Sounds } from "../sounds";

type Dependencies = {
  roleMiddleware: { dm: express.RequestHandler; pc: express.RequestHandler };
  sounds: Sounds;
  emitter: EventEmitter;
};

export default ({ roleMiddleware, sounds, emitter }: Dependencies) => {
  const router = express.Router();

  router.post(
    "/sounds",
    roleMiddleware.dm,
    express.raw({ type: () => true, limit: MAX_SOUND_BYTES }),
    async (req, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          throw new SoundError("Ce fichier est vide.");
        }
        const item = await sounds.addFile({
          title: String(req.query.title ?? ""),
          extension: String(req.query.extension ?? ""),
          usage: String(req.query.usage ?? ""),
          content: req.body,
          duration: Number(req.query.duration) || undefined,
        });
        emitter.emit("invalidate", "Query.soundLibrary");
        res.json({ error: null, data: { id: item.id } });
      } catch (err) {
        if (err instanceof SoundError) {
          res
            .status(err.status)
            .json({ data: null, error: { message: err.message } });
          return;
        }
        handleUnexpectedError(res)(err);
      }
    }
  );

  // Une balise audio n'envoie pas de mot de passe, et le mettre dans l'adresse
  // le laisserait dans les journaux : l'identifiant, impossible à deviner et
  // donné aux seuls écrans qui jouent ce son, tient lieu de clé.
  // `sendFile` répond aux lectures partielles, qu'un lecteur audio demande.
  const send = (filePath: string | null, res: express.Response) => {
    if (!filePath) {
      res.status(404).end();
      return;
    }
    res.sendFile(filePath, { maxAge: "1y", immutable: true }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  };
  router.get("/sounds/:id", (req, res) =>
    send(sounds.getFilePath(req.params.id), res)
  );
  // YouTube : l'identifiant du son reste la clé, celui de la vidéo est public
  router.get("/sounds/:id/:track", (req, res) =>
    send(sounds.getTrackPath(req.params.id, req.params.track), res)
  );

  return { router };
};
