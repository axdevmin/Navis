import * as sqlite from "sqlite";

/** Dossier où le MJ range une image de la bibliothèque (null : aucun). */
export const migrate = async (deps: { db: sqlite.Database }) => {
  await deps.db.exec(/* SQL */ `
    BEGIN;
    PRAGMA "user_version" = 6;
    ALTER TABLE "file_uploads" ADD COLUMN "folder" TEXT;
    COMMIT;
  `);
};
