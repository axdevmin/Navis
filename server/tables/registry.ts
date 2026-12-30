import { randomUUID } from "crypto";
import * as path from "path";
import * as fs from "fs-extra";
import { hashPassword, isSameText, Secrets, verifyPassword } from "./secrets";

/** Wiki de la table. La clé est chiffrée. */
export type OutlineSettings = {
  url: string;
  token: string | null;
  /** Collection où le MJ pioche ses personnages. */
  charactersCollection: string;
  /** Dossier de cette collection qui réunit les personnages des joueurs. */
  heroesFolder: string;
  /** Tenir à jour un espace « Navis » dans le wiki. */
  isMirrored: boolean;
  /** Adresse choisie par l'administrateur : elle peut être interne au serveur. */
  isTrusted: boolean;
};

/** Nextcloud de la table. Le mot de passe est chiffré. */
export type NextcloudSettings = {
  url: string;
  user: string;
  password: string;
  /** Dossier des séances de cette table. */
  directory: string;
  /** Dossier où copier les sauvegardes. */
  backupsDirectory: string;
  isTrusted: boolean;
};

export type TableRecord = {
  /** Ne change jamais, contrairement à l'adresse. */
  id: string;
  /** « boussole » pour /table-boussole */
  slug: string;
  /** Anciennes adresses : les liens déjà partagés continuent de marcher. */
  formerSlugs: Array<string>;
  name: string;
  gameMaster: string;
  description: string;
  /** Dossier des données, relatif à celui de Navis. */
  directory: string;
  /** Affichée sur l'accueil ; sinon, il faut connaître son adresse. */
  isListed: boolean;
  isArchived: boolean;
  createdAt: number;
  lastPlayedAt: number | null;
  access: {
    /** Empreinte seule : ce mot de passe se remplace, il ne se relit pas. */
    dm: { hash: string | null; version: number };
    /** Chiffré : le MJ doit pouvoir le redonner à un joueur. */
    pc: { secret: string | null; version: number };
  };
  outline: OutlineSettings | null;
  nextcloud: NextcloudSettings | null;
};

export class TableError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Ce que Navis savait quand il n'avait qu'une table. */
export type LegacySettings = {
  dmPassword: string | null;
  pcPassword: string | null;
  outline: { url: string; token: string | null } | null;
  nextcloud: { url: string; user: string; password: string } | null;
};

type RegistryFile = { version: 1; tables: Array<TableRecord> };

const FILE = "tables.json";
const TABLES_DIRECTORY = "tables";

export const DEFAULT_CHARACTERS_COLLECTION = "Personnages";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 40;
export const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 200;

/** « La Marche du Givre » donne « marche-du-givre ». */
export const toSlug = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    // l'adresse commence déjà par « table- »
    .replace(/^\s*table\s+(?=\S)/, "")
    .replace(/^\s*(?:(?:la|le|les)\s+|l['’]\s*)(?=\S)/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");

/**
 * Dernière partie jouée avant les tables : la fin de la dernière séance, sinon
 * le dernier changement fait à la carte projetée ou aux sons.
 */
const findLastPlayedAt = async (directory: string): Promise<number | null> => {
  const filePath = path.join(directory, "settings.json");
  try {
    const settings = await fs.readJson(filePath);
    const endedAt = settings.pastSessions?.[0]?.endedAt;
    if (typeof endedAt === "number") return endedAt;
    return settings.currentMapId
      ? Math.round((await fs.stat(filePath)).mtimeMs)
      : null;
  } catch {
    // absent ou illisible : la table s'ouvre quand même
    return null;
  }
};

const cleanText = (value: string, maxLength: number) =>
  value.replace(/\s+/g, " ").trim().slice(0, maxLength);

const cleanName = (value: string) => {
  const name = cleanText(value, 80);
  if (name === "") {
    throw new TableError(422, "ERR_TABLE_NAME", "Donnez un nom à la table.");
  }
  return name;
};

export const checkPassword = (password: string) => {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new TableError(
      422,
      "ERR_PASSWORD_TOO_SHORT",
      `Choisissez un mot de passe d'au moins ${MIN_PASSWORD_LENGTH} caractères.`
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new TableError(
      422,
      "ERR_PASSWORD_TOO_LONG",
      "Ce mot de passe est trop long."
    );
  }
};

export type TableDetails = {
  name: string;
  slug: string;
  gameMaster: string;
  description: string;
  isListed: boolean;
  isArchived: boolean;
};

/** Les tables de ce serveur, et ce que chacune a de réglé. */
export class TableRegistry {
  private filePath: string;
  private dataDirectory: string;
  private secrets: Secrets;
  private tables: Array<TableRecord>;

  private constructor(
    dataDirectory: string,
    secrets: Secrets,
    tables: Array<TableRecord>
  ) {
    this.filePath = path.join(dataDirectory, FILE);
    this.dataDirectory = dataDirectory;
    this.secrets = secrets;
    this.tables = tables;
  }

  /**
   * Au premier démarrage, ce qui existe devient la première table. Ses données
   * ne bougent pas : la version précédente de Navis les retrouverait.
   */
  static async load(
    dataDirectory: string,
    secrets: Secrets,
    legacy: LegacySettings
  ): Promise<TableRegistry> {
    const filePath = path.join(dataDirectory, FILE);
    if (await fs.pathExists(filePath)) {
      const file: RegistryFile = await fs.readJson(filePath);
      if (file.version !== 1 || !Array.isArray(file.tables)) {
        throw new Error(`Le fichier « ${filePath} » est illisible.`);
      }
      return new TableRegistry(dataDirectory, secrets, file.tables);
    }
    const registry = new TableRegistry(dataDirectory, secrets, []);
    registry.tables.push({
      id: randomUUID(),
      slug: "boussole",
      formerSlugs: [],
      name: "La Boussole",
      gameMaster: "",
      description: "",
      directory: ".",
      isListed: true,
      isArchived: false,
      createdAt: Date.now(),
      lastPlayedAt: await findLastPlayedAt(dataDirectory),
      access: {
        dm: {
          hash: legacy.dmPassword
            ? await hashPassword(legacy.dmPassword)
            : null,
          version: 1,
        },
        pc: {
          secret: legacy.pcPassword ? secrets.encrypt(legacy.pcPassword) : null,
          version: 1,
        },
      },
      outline: legacy.outline
        ? {
            url: legacy.outline.url,
            token: legacy.outline.token
              ? secrets.encrypt(legacy.outline.token)
              : null,
            charactersCollection: DEFAULT_CHARACTERS_COLLECTION,
            heroesFolder: "La Boussole",
            isMirrored: true,
            isTrusted: true,
          }
        : null,
      nextcloud: legacy.nextcloud
        ? {
            url: legacy.nextcloud.url,
            user: legacy.nextcloud.user,
            password: secrets.encrypt(legacy.nextcloud.password),
            // surveillé par la transcription des séances
            directory: "DnD",
            backupsDirectory: "Sauvegardes/Navis",
            isTrusted: true,
          }
        : null,
    });
    registry.save();
    return registry;
  }

  private save() {
    // renommage atomique : un arrêt en pleine écriture perdrait les tables
    const temporary = `${this.filePath}.tmp`;
    const file: RegistryFile = { version: 1, tables: this.tables };
    fs.writeFileSync(temporary, JSON.stringify(file, undefined, 2), {
      mode: 0o600,
    });
    fs.renameSync(temporary, this.filePath);
  }

  list(): ReadonlyArray<TableRecord> {
    return this.tables;
  }

  /** La table d'origine, celle des adresses d'avant (/mj, projecteur). */
  getDefault(): TableRecord {
    return this.tables.find(({ directory }) => directory === ".")!;
  }

  get(id: string): TableRecord {
    const table = this.tables.find((table) => table.id === id);
    if (!table) {
      throw new TableError(
        404,
        "ERR_TABLE_NOT_FOUND",
        "Cette table n'existe pas."
      );
    }
    return table;
  }

  /** Trouve aussi par une ancienne adresse. */
  findBySlug(slug: string): TableRecord | null {
    return (
      this.tables.find((table) => table.slug === slug) ??
      this.tables.find((table) => table.formerSlugs.includes(slug)) ??
      null
    );
  }

  getDirectory(table: TableRecord): string {
    return path.resolve(this.dataDirectory, table.directory);
  }

  private checkSlug(slug: string, ownerId: string | null) {
    if (!SLUG.test(slug) || slug.length > MAX_SLUG_LENGTH) {
      throw new TableError(
        422,
        "ERR_TABLE_SLUG",
        "L'adresse ne peut contenir que des lettres sans accent, des chiffres et des tirets."
      );
    }
    const owner = this.findBySlug(slug);
    if (owner && owner.id !== ownerId) {
      throw new TableError(
        409,
        "ERR_TABLE_SLUG_TAKEN",
        `L'adresse « table-${slug} » est déjà prise par « ${owner.name} ».`
      );
    }
  }

  async create(details: {
    name: string;
    slug?: string;
    gameMaster?: string;
    description?: string;
    isListed?: boolean;
    dmPassword: string;
    pcPassword: string;
  }): Promise<TableRecord> {
    const name = cleanName(details.name);
    const slug = details.slug || toSlug(name);
    checkPassword(details.dmPassword);
    checkPassword(details.pcPassword);
    this.checkDifferent(details.dmPassword === details.pcPassword);
    const hash = await hashPassword(details.dmPassword);
    // après l'attente : une autre création a pu prendre la même adresse
    this.checkSlug(slug, null);
    const id = randomUUID();
    const table: TableRecord = {
      id,
      slug,
      formerSlugs: [],
      name,
      gameMaster: cleanText(details.gameMaster ?? "", 60),
      description: cleanText(details.description ?? "", 200),
      directory: path.posix.join(TABLES_DIRECTORY, id),
      isListed: details.isListed ?? true,
      isArchived: false,
      createdAt: Date.now(),
      lastPlayedAt: null,
      access: {
        dm: { hash, version: 1 },
        pc: { secret: this.secrets.encrypt(details.pcPassword), version: 1 },
      },
      outline: null,
      nextcloud: null,
    };
    fs.mkdirpSync(this.getDirectory(table));
    this.tables.push(table);
    this.save();
    return table;
  }

  update(id: string, patch: Partial<TableDetails>): TableRecord {
    const table = this.get(id);
    const next: Partial<TableRecord> = {};
    if (patch.name !== undefined) next.name = cleanName(patch.name);
    if (patch.gameMaster !== undefined) {
      next.gameMaster = cleanText(patch.gameMaster, 60);
    }
    if (patch.description !== undefined) {
      next.description = cleanText(patch.description, 200);
    }
    if (patch.isListed !== undefined) next.isListed = patch.isListed;
    if (patch.isArchived !== undefined) {
      if (patch.isArchived && table.directory === ".") {
        throw new TableError(
          422,
          "ERR_DEFAULT_TABLE",
          "La table d'origine ne peut pas être archivée : les anciennes adresses y mènent."
        );
      }
      next.isArchived = patch.isArchived;
    }
    if (patch.slug !== undefined && patch.slug !== table.slug) {
      this.checkSlug(patch.slug, id);
      next.slug = patch.slug;
      next.formerSlugs = [
        ...table.formerSlugs.filter((slug) => slug !== patch.slug),
        table.slug,
      ];
    }
    Object.assign(table, next);
    this.save();
    return table;
  }

  /** Le même pour les deux ouvrirait l'écran du MJ à tous les joueurs. */
  private checkDifferent(isSame: boolean) {
    if (isSame) {
      throw new TableError(
        422,
        "ERR_SAME_PASSWORDS",
        "Choisissez deux mots de passe différents : celui des joueurs ouvrirait l'écran du MJ."
      );
    }
  }

  getPcPassword(table: TableRecord): string | null {
    const { secret } = table.access.pc;
    return secret === null ? null : this.secrets.decrypt(secret);
  }

  /** Les écrans ouverts avec l'ancien mot de passe devront se reconnecter. */
  async setPassword(
    id: string,
    role: "dm" | "pc",
    password: string
  ): Promise<TableRecord> {
    checkPassword(password);
    const table = this.get(id);
    if (role === "dm") {
      const hash = await hashPassword(password);
      const pcPassword = this.getPcPassword(table);
      this.checkDifferent(
        pcPassword !== null && isSameText(password, pcPassword)
      );
      table.access.dm = { hash, version: table.access.dm.version + 1 };
    } else {
      const { hash } = table.access.dm;
      this.checkDifferent(
        hash !== null && (await verifyPassword(password, hash))
      );
      table.access.pc = {
        secret: this.secrets.encrypt(password),
        version: table.access.pc.version + 1,
      };
    }
    this.save();
    return table;
  }

  setOutline(id: string, outline: OutlineSettings | null): TableRecord {
    const table = this.get(id);
    table.outline = outline;
    this.save();
    return table;
  }

  setNextcloud(id: string, nextcloud: NextcloudSettings | null): TableRecord {
    const table = this.get(id);
    table.nextcloud = nextcloud;
    this.save();
    return table;
  }

  touch(id: string, date: number) {
    const table = this.get(id);
    table.lastPlayedAt = date;
    this.save();
  }
}
