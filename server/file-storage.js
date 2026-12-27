"use strict";

const once = require("lodash/once");
const path = require("path");
const fs = require("fs-extra");
const { randomUUID } = require("crypto");

/**
 *
 * @param {() => Promise<T>} task
 * @returns {() => Promise<T>}
 */
const lazy = (task) => once(task);

const PAGE_SIZE = 20;
const MAX_FOLDER_LENGTH = 60;

/** « Épée » se trouve en tapant « epee ». */
const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * @param {import("sqlite").Database} db
 **/
const createDatabaseInterface = (db) => {
  const transformRecord = ({
    id,
    title,
    created_at: createdAt,
    path,
    folder,
  }) => ({
    id,
    title,
    createdAt,
    path,
    folder,
  });

  const getInsertOneStatement = lazy(() =>
    db.prepare(`
      INSERT INTO "file_uploads" (
        "id",
        "title",
        "path",
        "created_at"
      ) VALUES (
        ?, ?, ?, ?
      );
    `)
  );

  /**
   * @param {{id: string; title: string; path: string; createdAt: number; }} id
   */
  const createFileUploadRecord = ({ id, title, path, createdAt }) =>
    getInsertOneStatement().then((statement) =>
      statement.run(id, title, path, createdAt)
    );

  const getSelectAllStatement = lazy(() =>
    db.prepare(`
      SELECT
        "id",
        "title",
        "path",
        "created_at",
        "folder"
      FROM "file_uploads"
      ORDER BY "created_at" DESC
      ;
    `)
  );

  const selectAll = () =>
    getSelectAllStatement()
      .then((statement) => statement.all())
      .then((records) => records.map(transformRecord));

  const getSelectPathStatement = lazy(() =>
    db.prepare(`
      SELECT "path"
      FROM "file_uploads"
      WHERE
        "id" = ?
      ;
    `)
  );

  /**
   * @param {string} id
   */
  const selectPath = (id) =>
    getSelectPathStatement()
      .then((statement) => statement.get(id))
      .then((record) => (record ? record.path : null));

  const getSelectRecordByIdStatement = lazy(() =>
    db.prepare(`
      SELECT
        "id",
        "title",
        "path",
        "created_at",
        "folder"
      FROM "file_uploads"
      WHERE
        "id" = ?
      ;
  `)
  );

  /**
   * @param {string} id
   */
  const selectRecordById = (id) =>
    getSelectRecordByIdStatement()
      .then((statement) => statement.get(id))
      .then((record) => (record ? transformRecord(record) : null));

  const getDeleteRecordByIdStatement = lazy(() =>
    db.prepare(`
      DELETE
      FROM "file_uploads"
      WHERE
        "id" = ? 
    `)
  );

  /**
   * @param {string} id
   */
  const deleteRecordById = (id) =>
    getDeleteRecordByIdStatement().then((statement) => statement.run(id));

  const getUpdateTitleWhereIdStatement = lazy(() =>
    db.prepare(`
      UPDATE "file_uploads"
      SET
        "title" = ?
      WHERE
        "id" = ?
      ;
    `)
  );

  const updateTitleWhereId = (id, title) =>
    getUpdateTitleWhereIdStatement().then((statement) =>
      statement.run(title, id)
    );

  const getUpdateFolderWhereIdStatement = lazy(() =>
    db.prepare(`
      UPDATE "file_uploads"
      SET
        "folder" = ?
      WHERE
        "id" = ?
      ;
    `)
  );

  const updateFolderWhereId = (id, folder) =>
    getUpdateFolderWhereIdStatement().then((statement) =>
      statement.run(folder, id)
    );

  return {
    createFileUploadRecord,
    selectAll,
    selectPath,
    selectRecordById,
    deleteRecordById,
    updateTitleWhereId,
    updateFolderWhereId,
  };
};

class FileStorage {
  constructor({ dataDirectory, db }) {
    this._storageDirectoryPath = path.join(dataDirectory, "files");
    this._db = createDatabaseInterface(db);
    fs.mkdirpSync(this._storageDirectoryPath);
  }

  async store({ fileName: originalFileName, filePath, fileExtension }) {
    // The extension ends up in a filesystem path: only accept plain
    // alphanumeric extensions to rule out any path traversal attempt.
    if (
      typeof fileExtension !== "string" ||
      /^[a-z0-9]{1,10}$/i.test(fileExtension) === false
    ) {
      throw new Error(`Invalid file extension '${fileExtension}'.`);
    }

    const id = randomUUID();
    const fileName = `${id}.${fileExtension.toLowerCase()}`;
    const destinationPath = path.join(this._storageDirectoryPath, fileName);
    const relativeDestinationPath = path.relative(
      this._storageDirectoryPath,
      destinationPath
    );

    await fs.move(filePath, destinationPath);
    await this._db.createFileUploadRecord({
      id,
      title: originalFileName,
      path: relativeDestinationPath,
      createdAt: new Date().getTime(),
    });

    const record = await this.getById(id);

    return record;
  }

  /**
   * Une page d'images, les plus récentes d'abord, et tous les dossiers.
   *
   * @param {{ offset?: number; search?: string; folder?: string | null }} [params]
   */
  async list({ offset = 0, search = "", folder = null } = {}) {
    const records = await this._db.selectAll();
    const needle = normalize(search.trim());
    const matches = records.filter(
      (record) =>
        (folder === null || record.folder === folder) &&
        normalize(record.title).includes(needle)
    );
    const folders = Array.from(
      new Set(records.map((record) => record.folder).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, "fr"));
    return { list: matches.slice(offset, offset + PAGE_SIZE), folders };
  }

  async getById(id) {
    const record = await this._db.selectRecordById(id);
    return record;
  }

  async deleteById(id) {
    const file = await this.getById(id);
    if (!file) return;
    // Delete the database record even if the file is already gone from disk,
    // otherwise the record can never be removed.
    await fs
      .unlink(path.resolve(path.join(this._storageDirectoryPath, file.path)))
      .catch((err) => {
        if (err.code !== "ENOENT") throw err;
      });
    await this._db.deleteRecordById(id);
  }

  /**
   * @param {string} id
   * @param {{ title?: string; folder?: string | null }} changes
   */
  async updateById(id, { title, folder }) {
    if (title !== undefined) {
      await this._db.updateTitleWhereId(id, title);
    }
    if (folder !== undefined) {
      const name = String(folder ?? "")
        .trim()
        .slice(0, MAX_FOLDER_LENGTH);
      await this._db.updateFolderWhereId(id, name || null);
    }
    const record = await this.getById(id);
    return record;
  }

  async resolvePath(fileId) {
    const filePath = await this._db.selectPath(fileId);

    if (!filePath) {
      return {
        error: {
          code: "ERR_NOT_FOUND",
        },
        data: null,
      };
    }
    return {
      error: null,
      data: { filePath: path.resolve(this._storageDirectoryPath, filePath) },
    };
  }
}

module.exports = { FileStorage };
