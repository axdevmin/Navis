"use strict";

const express = require("express");
const path = require("path");
const fs = require("fs");
const {
  handleUnexpectedError,
  getTmpFile,
  parseFileExtension,
} = require("../util");
const { getMediaTypeFromExtension } = require("../media-types");
const { onMapProjected } = require("../sessions");

const mapToken = (token) => {
  if (!token.reference) return token;
  return {
    ...token,
    reference: {
      ...token.reference,
      id: token.reference.id,
    },
  };
};

const mapMap = (map) => {
  if (!map) return map;
  return {
    ...map,
    ...(map.tokens
      ? {
          tokens: map.tokens.map(mapToken),
        }
      : {}),
  };
};

/**
 * Ce qu'un joueur a le droit de recevoir : ni les tokens et effets cachés, ni
 * les points de vie des créatures, ni le détail du combat, ni le dossier où le
 * MJ range la carte.
 */
const mapForRole = (map, role) => {
  if (role === "DM" || !map) return mapMap(map);
  const { combat, description, rooms, folder, preparedAt, ...rest } = map;
  return mapMap({
    ...rest,
    effects: (map.effects || []).filter((effect) => effect.isVisibleForPlayers),
    tokens: (map.tokens || [])
      .filter((token) => token.isVisibleForPlayers)
      .map(({ hp, hpMax, ...token }) => token),
  });
};

module.exports = ({ roleMiddleware, maps, settings, sounds, emitter }) => {
  const router = express.Router();

  router.get("/map/:id/map", roleMiddleware.pc, (req, res) => {
    const map = maps.get(req.params.id);
    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    } else if (!map.mapPath) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not have a map image yet.`,
          code: "ERR_MAP_NO_IMAGE",
        },
      });
    }

    if (map.mediaType === "video-url") {
      // The "map image" of a video-url map is an external URL, not a file.
      return res.redirect(map.mapPath);
    }

    const basePath = maps.getBasePath(map);

    return res.sendFile(path.join(basePath, map.mapPath));
  });

  router.get("/map/:id/fog", roleMiddleware.dm, (req, res) => {
    const map = maps.get(req.params.id);
    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    } else if (!map.fogProgressPath) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not have a fog image yet.`,
          code: "ERR_MAP_NO_FOG",
        },
      });
    }
    return res.sendFile(path.join(maps.getBasePath(map), map.fogProgressPath));
  });

  router.get("/map/:id/fog-live", roleMiddleware.pc, (req, res) => {
    const map = maps.get(req.params.id);
    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    } else if (!map.fogLivePath) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not have a fog image yet.`,
          code: "ERR_MAP_NO_FOG",
        },
      });
    }

    return res.sendFile(path.join(maps.getBasePath(map), map.fogLivePath));
  });

  router.post("/map/:id/map", roleMiddleware.dm, (req, res) => {
    const tmpFile = getTmpFile();
    let writeStream = null;
    let fileExtension = null;

    req.pipe(req.busboy);

    req.busboy.once("file", (fieldname, file, info) => {
      const filename = info.filename;
      fileExtension = (parseFileExtension(filename) || "").toLowerCase();
      writeStream = fs.createWriteStream(tmpFile);
      file.pipe(writeStream);
    });

    req.once("end", () => {
      if (writeStream !== null) return;
      res.status(422).json({ data: null, error: "No file was sent." });
    });

    req.busboy.once("close", () => {
      if (writeStream === null) return;

      if (getMediaTypeFromExtension(fileExtension) === null) {
        fs.unlink(tmpFile, () => undefined);
        res.status(422).json({
          data: null,
          error: `Unsupported file extension '${fileExtension}'.`,
        });
        return;
      }

      const proceed = () => {
        maps
          .updateMapImage(req.params.id, { filePath: tmpFile, fileExtension })
          .then((map) => {
            emitter.emit("invalidate", `Map:${map.id}`);
            res.status(200).json({ error: null, data: mapMap(map) });
          })
          .catch(handleUnexpectedError(res));
      };

      // busboy "close" can fire before the write stream has flushed to disk
      if (writeStream.writableFinished) {
        proceed();
      } else {
        writeStream.once("finish", proceed);
      }
    });
  });

  router.post("/map/:id/fog", roleMiddleware.dm, (req, res) => {
    const tmpFile = getTmpFile();
    let writeStream = null;
    req.pipe(req.busboy);

    req.busboy.once("file", (fieldname, file) => {
      writeStream = fs.createWriteStream(tmpFile);
      file.pipe(writeStream);
    });

    req.once("end", () => {
      if (writeStream !== null) return;
      res.status(422).json({ data: null, error: "No file was sent." });
    });

    req.busboy.once("close", () => {
      if (writeStream === null) return;

      const proceed = () => {
        maps
          .updateFogProgressImage(req.params.id, tmpFile)
          .then((map) => {
            emitter.emit("invalidate", `Map:${map.id}`);
            res.status(200).json({
              error: null,
              data: mapMap(map),
            });
          })
          .catch(handleUnexpectedError(res));
      };

      if (writeStream.writableFinished) {
        proceed();
      } else {
        writeStream.once("finish", proceed);
      }
    });
  });

  router.post("/map/:id/send", roleMiddleware.dm, (req, res) => {
    const tmpFile = getTmpFile();
    let writeStream = null;

    req.pipe(req.busboy);

    req.busboy.once("file", (_, file) => {
      writeStream = fs.createWriteStream(tmpFile);
      file.pipe(writeStream);
    });

    req.once("end", () => {
      if (writeStream !== null) return;
      res.status(422).json({ data: null, error: "No file was sent." });
    });

    req.busboy.once("close", () => {
      if (writeStream === null) return;

      const proceed = () => {
        // Le brouillard suit la carte projetée. Si le MJ en a projeté une autre
        // pendant l'envoi, la remontrer aux joueurs serait une surprise.
        if (
          req.query.onlyIfProjected !== undefined &&
          settings.get("currentMapId") !== req.params.id
        ) {
          maps
            .updateFogProgressImage(req.params.id, tmpFile)
            .then((map) => {
              emitter.emit("invalidate", `Map:${map.id}`);
              res.json({ error: null, data: mapMap(map) });
            })
            .catch(handleUnexpectedError(res));
          return;
        }
        maps
          .updateFogLiveImage(req.params.id, tmpFile)
          .then(async (map) => {
            const previousMapId = settings.get("currentMapId");
            settings.set("currentMapId", map.id);
            const { isNewInSession } = await onMapProjected(
              { settings, maps, sounds },
              map.id,
              previousMapId
            );
            emitter.emit("invalidate", "Query.activeMap");
            emitter.emit("invalidate", `Map:${map.id}`);
            if (isNewInSession) {
              emitter.emit("invalidate", "Query.currentSession");
            }
            res.json({ error: null, data: mapMap(map) });
          })
          .catch(handleUnexpectedError(res));
      };

      // Wait for the write stream to fully flush to disk before processing.
      // busboy "close" can fire before the writable stream has finished.
      if (writeStream.writableFinished) {
        proceed();
      } else {
        writeStream.once("finish", proceed);
      }
    });
  });

  router.get("/map", roleMiddleware.dm, (req, res) => {
    res.json({
      error: null,
      data: {
        currentMapId: settings.get("currentMapId"),
        maps: maps.getAll().map(mapMap),
      },
    });
  });

  router.get("/map/:id", roleMiddleware.dm, async (req, res) => {
    const map = maps.get(req.params.id);
    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    }

    return res.status(200).json({
      data: map,
    });
  });

  router.patch("/map/:id", roleMiddleware.dm, async (req, res) => {
    const map = maps.get(req.params.id);
    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    }
    const updates = {};

    if (req.body.title) {
      updates.title = req.body.title;
    }
    if (req.body.grid) {
      updates.grid = req.body.grid;
      updates.showGrid = true;
    }
    if ({}.hasOwnProperty.call(req.body, "showGrid")) {
      updates.showGrid = req.body.showGrid;
    }
    if ({}.hasOwnProperty.call(req.body, "showGridToPlayers")) {
      updates.showGridToPlayers = req.body.showGridToPlayers;
    }
    if ({}.hasOwnProperty.call(req.body, "gridColor")) {
      updates.gridColor = req.body.gridColor;
    }

    (Object.keys(updates).length > 0
      ? maps.updateMapSettings(map.id, updates)
      : Promise.resolve(map)
    )
      .then((map) => {
        res.json({
          error: null,
          data: {
            map: mapMap(map),
          },
        });
      })
      .catch(handleUnexpectedError(res));
  });

  router.patch("/map/:id/token/:tokenId", roleMiddleware.pc, (req, res) => {
    const map = maps.get(req.params.id);

    if (!map) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Map with id '${req.params.id}' does not exist.`,
          code: "ERR_MAP_DOES_NOT_EXIST",
        },
      });
    }

    const token = map.tokens?.find((token) => token.id === req.params.tokenId);

    if (!token || (req.role === "PC" && token.isVisibleForPlayers === false)) {
      return res.status(404).json({
        data: null,
        error: {
          message: `Token with id '${req.params.tokenId}' does not exist.`,
          code: "ERR_TOKEN_DOES_NOT_EXIST",
        },
      });
    }

    let updates = {};

    if (
      req.role === "DM" ||
      (req.role === "PC" &&
        token.isLocked === false &&
        token.isMovableByPlayers === true)
    ) {
      updates = { ...updates, x: req.body.x, y: req.body.y };
    }

    if (req.role === "DM") {
      updates = {
        ...updates,
        type: req.body.type,
        label: req.body.label,
        color: req.body.color,
        radius: req.body.radius,
        rotation: req.body.rotation,
        isVisibleForPlayers: req.body.isVisibleForPlayers,
        isLocked: req.body.isLocked,
        isMovableByPlayers: req.body.isMovableByPlayers,
        title: req.body.title,
        description: req.body.description,
        reference: req.body.reference,
        tokenImageId: req.body.tokenImageId,
        tokenType: req.body.tokenType,
        isAlive: req.body.isAlive,
        conditions: req.body.conditions,
        lightType: req.body.lightType,
        lightRadius: req.body.lightRadius,
        visionRadius: req.body.visionRadius,
        visionMemory: req.body.visionMemory,
        hp: req.body.hp,
        hpMax: req.body.hpMax,
        showHpToPlayers: req.body.showHpToPlayers,
      };
    }

    maps
      .updateToken(map.id, req.params.tokenId, updates)
      .then(({ map }) => {
        res.json({
          error: null,
          data: {
            map: mapForRole(map, req.role),
          },
        });
        emitter.emit("invalidate", `Map:${map.id}`);
      })
      .catch(handleUnexpectedError(res));
  });

  return { router };
};
