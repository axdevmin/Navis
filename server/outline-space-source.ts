import * as path from "path";
import type { Database } from "sqlite";
import type { Maps } from "./maps";
import type { SpaceImage, SpaceSource } from "./outline-space";

/** Les ids de token circulent encodés : « 01%3ATokenImage%3A3 » en base64. */
export const decodeTokenImageId = (id: string): string | null =>
  /(?::|%3A)(\d+)$/i.exec(Buffer.from(id, "base64").toString("utf-8"))?.[1] ??
  (/^\d+$/.test(id) ? id : null);

/** Ce que Navis a dans sa bibliothèque, tel que l'espace Outline le montre. */
export const createSpaceSource =
  (deps: { db: Database; maps: Maps; fileStoragePath: string }) =>
  async (): Promise<SpaceSource> => {
    const [tokenRows, characterRows, fileRows] = await Promise.all([
      deps.db.all<
        Array<{ id: number; title: string; sha256: string; extension: string }>
      >(
        /* SQL */ `SELECT "id", "title", lower(hex("sha256")) AS "sha256", "extension" FROM "tokenImages" ORDER BY "id"`
      ),
      deps.db.all<
        Array<{
          id: string;
          name: string;
          faction: string;
          tokenImageId: string | null;
        }>
      >(
        /* SQL */ `SELECT "id", "name", "faction", "tokenImageId" FROM "libraryCharacters" ORDER BY "createdAt"`
      ),
      deps.db.all<Array<{ id: string; title: string; path: string }>>(
        /* SQL */ `SELECT "id", "title", "path" FROM "file_uploads" ORDER BY "created_at"`
      ),
    ]);

    const images = new Map<string, SpaceImage>(
      tokenRows.map((row) => [
        String(row.id),
        {
          name: row.title,
          filePath: path.join(
            deps.fileStoragePath,
            "token-image",
            `${row.sha256}.${row.extension}`
          ),
        },
      ])
    );

    return {
      maps: deps.maps.getAll().map((map) => ({
        id: map.id,
        title: map.title,
        notes: map.description ?? "",
        tokens: map.tokens.map((token) => ({
          name: String(token.label || token.title || "").trim(),
          type: String(token.tokenType ?? "marker"),
          isAlive: token.isAlive !== false,
        })),
        // une carte YouTube n'a pas d'image ; une vidéo est laissée de côté
        image:
          map.mapPath && map.mediaType !== "video-url"
            ? {
                name: map.title,
                filePath: path.join(deps.maps.getBasePath(map), map.mapPath),
              }
            : null,
      })),
      characters: characterRows.map((row) => {
        const imageId = row.tokenImageId
          ? decodeTokenImageId(row.tokenImageId)
          : null;
        return {
          id: row.id,
          name: row.name,
          faction: row.faction,
          image: (imageId && images.get(imageId)) || null,
        };
      }),
      tokens: tokenRows.map((row) => ({
        id: String(row.id),
        title: row.title,
        image: images.get(String(row.id))!,
      })),
      images: fileRows.map((row) => ({
        id: row.id,
        title: row.title,
        image: {
          name: row.title,
          filePath: path.join(deps.fileStoragePath, row.path),
        },
      })),
    };
  };
