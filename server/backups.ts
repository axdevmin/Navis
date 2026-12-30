import * as crypto from "crypto";
import * as fs from "fs-extra";
import * as path from "path";
import * as sqlite3 from "sqlite3";
import * as sqlite from "sqlite";
import * as tar from "tar";
import type { NextcloudClient } from "./nextcloud";
import { readCollectionId, SPACE_STATE } from "./outline-space";
import { toJson, writeFileSafelySync } from "./write-file";

export type BackupKind =
  | "auto"
  | "manuelle"
  | "avant-restauration"
  | "importee";

export type Backup = {
  name: string;
  createdAt: string;
  kind: BackupKind;
  size: number;
  /** Une copie a été envoyée dans Nextcloud. */
  isInCloud: boolean;
};

export class BackupError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Ce qu'une restauration remplace. */
const DATA_ENTRIES = ["maps", "files", "settings.json", "db.sqlite"];
/** Journaux de SQLite : ceux de l'ancienne base ne vont pas avec la nouvelle. */
const DATABASE_LOGS = ["db.sqlite-wal", "db.sqlite-shm", "db.sqlite-journal"];
const MANIFEST = "navis-sauvegarde.json";
const ALLOWED_ENTRIES = [...DATA_ENTRIES, SPACE_STATE, MANIFEST];

const ASIDE = ".avant-restauration";
const TRASH = ".a-supprimer";
const DEFAULT_CLOUD_DIRECTORY = "Sauvegardes/Navis";

const KEPT_AUTOMATIC = 10;
const KEPT_SAFETY = 3;
const HOUR_MS = 60 * 60 * 1000;
/** Heure du serveur, pour ne pas sauvegarder en pleine séance. */
const NIGHT_HOUR = 4;

const NAME =
  /^navis-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(auto|manuelle|avant-restauration|importee)\.tar\.gz$/;

const parseName = (name: string) => {
  const match = NAME.exec(name);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, kind] = match;
  return {
    createdAt: `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`,
    kind: kind as BackupKind,
  };
};

const toName = (date: Date, kind: BackupKind) =>
  `navis-${date
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-")}-${kind}.tar.gz`;

/** Remplace les données de Navis, base fermée, avec retour possible. */
export class RestoreSwap {
  private dataDirectory: string;
  private staged: string;
  private isSpaceTaken: (collectionId: string) => boolean;

  constructor(
    dataDirectory: string,
    staged: string,
    isSpaceTaken: (collectionId: string) => boolean
  ) {
    this.dataDirectory = dataDirectory;
    this.staged = staged;
    this.isSpaceTaken = isSpaceTaken;
  }

  async apply() {
    const aside = path.join(this.dataDirectory, ASIDE);
    await fs.mkdir(aside);
    for (const entry of [...DATA_ENTRIES, ...DATABASE_LOGS]) {
      const current = path.join(this.dataDirectory, entry);
      if (await fs.pathExists(current)) {
        await fs.rename(current, path.join(aside, entry));
      }
    }
    for (const entry of DATA_ENTRIES) {
      const restored = path.join(this.staged, entry);
      if (await fs.pathExists(restored)) {
        await fs.rename(restored, path.join(this.dataDirectory, entry));
      }
    }
    // l'espace Outline a continué de vivre : on ne reprend son suivi que sur
    // un serveur neuf, qui sinon en créerait un second. Jamais celui d'une
    // autre table : les deux réécriraient les mêmes pages
    const spaceState = path.join(this.dataDirectory, SPACE_STATE);
    const restoredState = path.join(this.staged, SPACE_STATE);
    const collectionId = readCollectionId(this.staged);
    if (
      !(await fs.pathExists(spaceState)) &&
      collectionId !== null &&
      !this.isSpaceTaken(collectionId)
    ) {
      await fs.rename(restoredState, spaceState);
    }
  }

  async rollback() {
    recoverInterruptedRestore(this.dataDirectory);
    await fs.remove(this.staged);
  }

  async commit() {
    // renommé d'un coup : un arrêt pendant l'effacement ne doit pas être pris
    // pour une restauration interrompue
    const trash = path.join(this.dataDirectory, TRASH);
    await fs.remove(trash);
    await fs.rename(path.join(this.dataDirectory, ASIDE), trash);
    await fs.remove(trash);
    await fs.remove(this.staged);
  }
}

/** Remet les données d'avant si une restauration n'est pas allée au bout. */
export const recoverInterruptedRestore = (dataDirectory: string) => {
  const aside = path.join(dataDirectory, ASIDE);
  if (!fs.pathExistsSync(aside)) return;
  const saved = fs.readdirSync(aside);
  // la base est mise de côté avant qu'aucune donnée restaurée n'arrive
  if (saved.includes("db.sqlite")) {
    for (const entry of DATABASE_LOGS) {
      if (!saved.includes(entry)) {
        fs.removeSync(path.join(dataDirectory, entry));
      }
    }
  }
  for (const entry of saved) {
    fs.removeSync(path.join(dataDirectory, entry));
    fs.renameSync(path.join(aside, entry), path.join(dataDirectory, entry));
  }
  fs.removeSync(aside);
};

/**
 * Sauvegardes complètes des données de jeu, restaurables depuis Navis. Les
 * enregistrements de séance, bien plus lourds, n'en font pas partie.
 */
export class Backups {
  private db: sqlite.Database;
  private dataDirectory: string;
  private directory: string;
  private nextcloud: NextcloudClient | null;
  private cloudDirectory: string;
  private isSpaceTaken: (collectionId: string) => boolean;
  private isAutomatic: boolean;
  private timer: ReturnType<typeof setInterval> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private isBusy = false;
  private isStopped = false;
  private cloudError: string | null = null;
  /** Change à chaque démarrage : la page sait quand Navis est reparti. */
  readonly bootId = crypto.randomUUID();

  constructor(deps: {
    db: sqlite.Database;
    dataDirectory: string;
    nextcloud: NextcloudClient | null;
    cloudDirectory?: string;
    /** Désigne ce Nextcloud et son dossier ; `null` : pas relié. */
    cloudKey?: string | null;
    isAutomatic: boolean;
    isSpaceTaken?: (collectionId: string) => boolean;
  }) {
    this.db = deps.db;
    this.dataDirectory = deps.dataDirectory;
    this.directory = path.join(deps.dataDirectory, "backups");
    this.nextcloud = deps.nextcloud;
    this.cloudDirectory = deps.cloudDirectory ?? DEFAULT_CLOUD_DIRECTORY;
    this.isAutomatic = deps.isAutomatic;
    this.isSpaceTaken = deps.isSpaceTaken ?? (() => false);
    fs.mkdirpSync(this.directory);
    // restes d'un arrêt en cours de route
    for (const entry of fs.readdirSync(this.directory)) {
      if (entry.startsWith("."))
        fs.removeSync(path.join(this.directory, entry));
    }
    fs.removeSync(path.join(this.dataDirectory, TRASH));
    this.followCloud(deps.cloudKey ?? null);
  }

  /**
   * Un autre Nextcloud n'a aucune des copies déjà envoyées : on les oublie,
   * pour ne pas annoncer une copie qui n'y est pas. Délié puis relié au même,
   * il les a encore.
   */
  private followCloud(key: string | null) {
    if (key === null) return;
    const file = path.join(this.directory, "nextcloud.json");
    let previous: string | null = null;
    try {
      previous = fs.readJsonSync(file).key;
    } catch {
      // jamais noté : la liste vient du Nextcloud déjà relié
    }
    if (previous === key) return;
    if (previous !== null) this.setSent([]);
    writeFileSafelySync(file, toJson({ key }));
  }

  configure(deps: {
    nextcloud: NextcloudClient | null;
    cloudDirectory: string;
    cloudKey: string | null;
  }) {
    this.nextcloud = deps.nextcloud;
    this.cloudDirectory = deps.cloudDirectory;
    this.cloudError = null;
    this.followCloud(deps.cloudKey);
  }

  startAutomatic() {
    if (!this.isAutomatic) return;
    const tick = () =>
      this.runAutomatic(new Date()).catch((err) =>
        console.error("Sauvegarde automatique :", err)
      );
    this.timer = setInterval(tick, HOUR_MS / 2);
    this.timer.unref();
    // un serveur neuf n'attend pas la nuit pour sa première sauvegarde
    setTimeout(tick, 60_000).unref();
  }

  stop() {
    this.isStopped = true;
    if (this.timer !== null) clearInterval(this.timer);
  }

  /** Chaque nuit ; à toute heure si la dernière date de plus d'un jour et demi. */
  async runAutomatic(now: Date): Promise<Backup | null> {
    const last = this.list().find(({ kind }) => kind === "auto");
    const age = last
      ? now.getTime() - new Date(last.createdAt).getTime()
      : Infinity;
    const isDue =
      age > 36 * HOUR_MS ||
      (now.getHours() === NIGHT_HOUR && age > 2 * HOUR_MS);
    return isDue ? this.create("auto", now) : null;
  }

  private getSent(): string[] {
    const file = path.join(this.directory, "envoyees.json");
    try {
      return fs.readJsonSync(file);
    } catch {
      return [];
    }
  }

  private setSent(names: string[]) {
    writeFileSafelySync(
      path.join(this.directory, "envoyees.json"),
      toJson(names)
    );
  }

  list(): Backup[] {
    const sent = this.getSent();
    return fs
      .readdirSync(this.directory)
      .flatMap((name) => {
        const parsed = parseName(name);
        return parsed
          ? [
              {
                name,
                ...parsed,
                size: fs.statSync(path.join(this.directory, name)).size,
                isInCloud: sent.includes(name),
              },
            ]
          : [];
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getStatus() {
    return {
      bootId: this.bootId,
      isAutomatic: this.isAutomatic,
      hasCloud: this.nextcloud !== null,
      cloudDirectory: this.cloudDirectory,
      cloudError: this.cloudError,
      isBusy: this.isBusy,
      backups: this.list(),
    };
  }

  getPath(name: string): string {
    const filePath = path.join(this.directory, name);
    if (parseName(name) === null || !fs.pathExistsSync(filePath)) {
      throw new BackupError(
        404,
        "ERR_BACKUP_NOT_FOUND",
        "Cette sauvegarde n'existe plus."
      );
    }
    return filePath;
  }

  /** Une opération à la fois : elles lisent et écrivent les mêmes fichiers. */
  private run<T>(process: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      if (this.isStopped) {
        throw new BackupError(503, "ERR_RESTARTING", "Navis redémarre.");
      }
      this.isBusy = true;
      try {
        return await process();
      } finally {
        this.isBusy = false;
      }
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  create(kind: BackupKind, date = new Date()): Promise<Backup> {
    return this.run(() => this.write(kind, date));
  }

  private async write(kind: BackupKind, date: Date): Promise<Backup> {
    const work = path.join(this.directory, `.travail-${crypto.randomUUID()}`);
    // deux sauvegardes dans la même seconde ne doivent pas s'écraser
    let name = toName(date, kind);
    for (let i = 1; await fs.pathExists(path.join(this.directory, name)); i++) {
      name = toName(new Date(date.getTime() + i * 1000), kind);
    }
    const target = path.join(this.directory, name);
    await fs.mkdirp(work);
    try {
      // copie cohérente, même si quelqu'un joue au même moment
      await this.db.run(`VACUUM INTO ?`, path.join(work, "db.sqlite"));
      for (const entry of ["maps", "files", "settings.json", SPACE_STATE]) {
        const source = path.join(this.dataDirectory, entry);
        if (await fs.pathExists(source)) {
          await fs.copy(source, path.join(work, entry), {
            preserveTimestamps: true,
          });
        }
      }
      await fs.writeJson(path.join(work, MANIFEST), {
        version: 1,
        createdAt: date.toISOString(),
      });
      const archive = `${work}.tar.gz`;
      await tar.create(
        { gzip: true, cwd: work, file: archive },
        await fs.readdir(work)
      );
      await this.check(archive);
      await fs.rename(archive, target);
    } finally {
      await fs.remove(work);
      await fs.remove(`${work}.tar.gz`);
    }

    if (kind === "auto") await this.prune("auto", KEPT_AUTOMATIC);
    if (kind === "avant-restauration") {
      await this.prune("avant-restauration", KEPT_SAFETY);
    } else {
      // en arrière-plan : la sauvegarde locale est déjà faite
      this.sendToCloud(name).catch(() => undefined);
    }
    return this.list().find((backup) => backup.name === name)!;
  }

  /** Une archive jamais relue n'est pas une sauvegarde. */
  private async check(archive: string) {
    const entries = new Set<string>();
    await tar.list({
      file: archive,
      strict: true,
      onReadEntry: (entry) => {
        entries.add(entry.path.split("/")[0]);
      },
    });
    for (const entry of ["maps", "db.sqlite", MANIFEST]) {
      if (!entries.has(entry)) {
        throw new Error(`Sauvegarde incomplète : « ${entry} » manque.`);
      }
    }
  }

  /** N'efface que les plus anciennes sauvegardes faites par Navis tout seul. */
  private async prune(kind: BackupKind, kept: number) {
    for (const backup of this.list()
      .filter((item) => item.kind === kind)
      .slice(kept)) {
      if (backup.isInCloud && this.nextcloud) {
        try {
          await this.nextcloud.remove(`${this.cloudDirectory}/${backup.name}`);
        } catch (err) {
          console.error("Sauvegarde Nextcloud :", err);
        }
      }
      await this.remove(backup.name);
    }
  }

  async delete(name: string): Promise<void> {
    return this.run(() => this.remove(name));
  }

  private async remove(name: string) {
    await fs.remove(this.getPath(name));
    this.setSent(this.getSent().filter((sent) => sent !== name));
  }

  private async sendToCloud(name: string) {
    if (this.nextcloud === null) return;
    try {
      await this.nextcloud.ensureDirectory(this.cloudDirectory);
      await this.nextcloud.putFile(
        `${this.cloudDirectory}/${name}`,
        this.getPath(name)
      );
      this.setSent([...this.getSent(), name]);
      this.cloudError = null;
    } catch (err) {
      console.error("Sauvegarde Nextcloud :", err);
      this.cloudError = `La copie dans Nextcloud a échoué. ${
        (err as Error).message
      }`;
    }
  }

  /** Range une archive apportée par le MJ, après l'avoir vérifiée. */
  import(filePath: string): Promise<Backup> {
    return this.run(async () => {
      const { staged, createdAt } = await this.extract(filePath);
      await fs.remove(staged);
      const name = toName(createdAt, "importee");
      await fs.move(filePath, path.join(this.directory, name), {
        overwrite: true,
      });
      return this.list().find((backup) => backup.name === name)!;
    });
  }

  /** Vérifie la sauvegarde et met l'état actuel à l'abri avant l'échange. */
  prepareRestore(name: string): Promise<RestoreSwap> {
    return this.run(async () => {
      const { staged } = await this.extract(this.getPath(name));
      try {
        await this.write("avant-restauration", new Date());
      } catch (err) {
        await fs.remove(staged);
        throw err;
      }
      return new RestoreSwap(this.dataDirectory, staged, this.isSpaceTaken);
    });
  }

  private async extract(archive: string) {
    const staged = path.join(this.directory, `.extrait-${crypto.randomUUID()}`);
    await fs.mkdirp(staged);
    try {
      await tar.extract({
        file: archive,
        cwd: staged,
        strict: true,
        // ni lien ni fichier inattendu, d'où que vienne l'archive
        filter: (entryPath, entry) =>
          ALLOWED_ENTRIES.includes(
            entryPath.replace(/^\.\//, "").split("/")[0]
          ) &&
          "type" in entry &&
          ["File", "OldFile", "Directory"].includes(entry.type),
      });
      const manifest = await fs.readJson(path.join(staged, MANIFEST));
      const createdAt = new Date(manifest.createdAt);
      if (manifest.version !== 1 || Number.isNaN(createdAt.getTime())) {
        throw new Error("Manifeste illisible.");
      }
      await fs.readJson(path.join(staged, "settings.json"));
      await fs.readdir(path.join(staged, "maps"));
      await this.checkDatabase(path.join(staged, "db.sqlite"));
      return { staged, createdAt };
    } catch (err) {
      console.error("Sauvegarde refusée :", err);
      await fs.remove(staged);
      throw new BackupError(
        422,
        "ERR_INVALID_BACKUP",
        "Ce fichier n'est pas une sauvegarde de Navis utilisable."
      );
    }
  }

  private async checkDatabase(filename: string) {
    const getVersion = async (db: sqlite.Database) =>
      (await db.get(`PRAGMA "user_version"`)).user_version as number;
    const db = await sqlite.open({
      filename,
      driver: sqlite3.Database,
      mode: sqlite3.OPEN_READONLY,
    });
    try {
      const { integrity_check: result } = await db.get(
        `PRAGMA "integrity_check"`
      );
      if (result !== "ok") throw new Error(`Base abîmée : ${result}`);
      if ((await getVersion(db)) > (await getVersion(this.db))) {
        throw new Error("Sauvegarde faite par une version plus récente.");
      }
    } finally {
      await db.close();
    }
  }
}
