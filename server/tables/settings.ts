import { NextcloudClient, NextcloudConfig } from "../nextcloud";
import { Outline, OutlineConfig } from "../outline";
import { INBOX_NAME } from "../session-recordings";
import type { Access } from "./access";
import { getNextcloudConfig, getOutlineConfig } from "./integrations";
import {
  DEFAULT_CHARACTERS_COLLECTION,
  NextcloudSettings,
  OutlineSettings,
  TableDetails,
  TableError,
  TableRecord,
  TableRegistry,
} from "./registry";
import type { Secrets } from "./secrets";
import type { Tables } from "./tables";

/**
 * L'administrateur règle toutes les tables ; un MJ, la sienne. Lui seul peut
 * viser une adresse interne au serveur, ou archiver une table : son MJ n'aurait
 * plus d'écran d'où la rouvrir.
 */
export type Editor = "admin" | "dm";

type Input = Record<string, unknown>;

const text = (value: unknown, maxLength = 500): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

const invalid = (message: string) =>
  new TableError(422, "ERR_INVALID_SETTINGS", message);

const parseAddress = (value: unknown, isTrusted: boolean): string => {
  const raw = text(value).replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw invalid(
      "Cette adresse n'est pas complète : elle commence par https://"
    );
  }
  if (!["https:", "http:"].includes(url.protocol) || url.username) {
    throw invalid("Cette adresse n'est pas utilisable.");
  }
  if (!isTrusted && url.protocol !== "https:") {
    throw invalid("L'adresse doit commencer par https://");
  }
  return raw;
};

/** « DnD/Ma table » : jamais hors du dossier de l'utilisateur Nextcloud. */
const parseDirectory = (value: unknown): string => {
  const parts = text(value, 200)
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.length === 0) {
    throw invalid("Indiquez le dossier où ranger les séances.");
  }
  if (parts.some((part) => /^\.+$/.test(part) || /[\\\0-\x1f]/.test(part))) {
    throw invalid("Ce nom de dossier n'est pas utilisable.");
  }
  return parts.join("/");
};

const getHint = (secret: string | null) =>
  secret !== null && secret.length >= 12 ? secret.slice(-4) : "";

/** Lit et change les réglages d'une table, pour son MJ comme pour l'admin. */
export class TableSettings {
  private deps: {
    registry: TableRegistry;
    tables: Tables;
    access: Access;
    secrets: Secrets;
    isMirrorAllowed: boolean;
  };

  constructor(deps: TableSettings["deps"]) {
    this.deps = deps;
  }

  /** Aucune clé n'en sort : seulement ses quatre derniers caractères. */
  describe(record: TableRecord) {
    const { registry, secrets, isMirrorAllowed } = this.deps;
    const { outline, nextcloud } = record;
    const outlineToken = outline?.token ? secrets.decrypt(outline.token) : null;
    const password = nextcloud ? secrets.decrypt(nextcloud.password) : null;
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      gameMaster: record.gameMaster,
      description: record.description,
      isDefault: record.directory === ".",
      isListed: record.isListed,
      isArchived: record.isArchived,
      createdAt: record.createdAt,
      lastPlayedAt: record.lastPlayedAt,
      pcPassword: registry.getPcPassword(record),
      hasPcPassword: record.access.pc.secret !== null,
      hasDmPassword: record.access.dm.hash !== null,
      canMirror: isMirrorAllowed,
      suggestedDirectory: `Navis/${record.name.replace(/[/\\]/g, " ").trim()}`,
      outline: outline && {
        url: outline.url,
        hasToken: outlineToken !== null,
        tokenHint: getHint(outlineToken),
        charactersCollection: outline.charactersCollection,
        heroesFolder: outline.heroesFolder,
        isMirrored: outline.isMirrored,
      },
      nextcloud: nextcloud && {
        url: nextcloud.url,
        user: nextcloud.user,
        hasPassword: password !== null,
        directory: nextcloud.directory,
      },
    };
  }

  async update(id: string, input: Input, editor: Editor): Promise<TableRecord> {
    const { registry, tables } = this.deps;
    const patch: Partial<TableDetails> = {};
    for (const key of ["name", "gameMaster", "description"] as const) {
      if (typeof input[key] === "string") patch[key] = input[key] as string;
    }
    if (typeof input.isListed === "boolean") patch.isListed = input.isListed;
    if (typeof input.slug === "string") patch.slug = input.slug.trim();
    if (editor === "admin" && typeof input.isArchived === "boolean") {
      patch.isArchived = input.isArchived;
    }
    const wasArchived = registry.get(id).isArchived;
    const record = registry.update(id, patch);
    if (record.isArchived && !wasArchived) {
      tables.getOpen(id)?.expel("all");
      await tables.close(id);
    } else if (!record.isArchived && wasArchived) {
      await tables.open(record);
    } else {
      tables.getOpen(id)?.configure();
    }
    return record;
  }

  /** Rend un jeton neuf : l'écran qui change son mot de passe reste ouvert. */
  async setPassword(id: string, role: "dm" | "pc", password: unknown) {
    const { registry, tables, access } = this.deps;
    const record = await registry.setPassword(
      id,
      role,
      typeof password === "string" ? password : ""
    );
    tables.getOpen(id)?.expel(role === "dm" ? "DM" : "PC");
    return access.createToken(record, "DM");
  }

  // --- Wiki Outline --------------------------------------------------------

  private parseOutline(
    record: TableRecord,
    input: Input,
    editor: Editor
  ): OutlineSettings {
    const previous = record.outline;
    const isSameUrl = previous?.url === text(input.url).replace(/\/+$/, "");
    const isTrusted =
      editor === "admin" || (isSameUrl && previous!.isTrusted === true);
    const url = parseAddress(input.url, isTrusted);
    const token = text(input.token);
    // sinon, changer l'adresse enverrait la clé gardée ici à un inconnu
    if (token === "" && previous?.token && !isSameUrl) {
      throw invalid("L'adresse a changé : saisissez de nouveau la clé d'API.");
    }
    return {
      url,
      token:
        token !== ""
          ? this.deps.secrets.encrypt(token)
          : previous?.token ?? null,
      charactersCollection:
        text(input.charactersCollection, 100) || DEFAULT_CHARACTERS_COLLECTION,
      heroesFolder: text(input.heroesFolder, 100),
      isMirrored: input.isMirrored === true,
      isTrusted,
    };
  }

  setOutline(id: string, input: Input | null, editor: Editor): TableRecord {
    const { registry, tables } = this.deps;
    const outline = input && this.parseOutline(registry.get(id), input, editor);
    const record = registry.setOutline(id, outline);
    tables.getOpen(id)?.configure();
    return record;
  }

  /** Essaie les réglages saisis, sans les enregistrer. */
  async testOutline(id: string, input: Input, editor: Editor) {
    const { registry, secrets } = this.deps;
    const outline = this.parseOutline(registry.get(id), input, editor);
    const config = getOutlineConfig({ outline }, secrets) as OutlineConfig;
    if (config.token === null) throw invalid("Collez d'abord la clé d'API.");
    const collections = await new Outline(config).getCollectionNames();
    return {
      collections,
      hasCharacters: collections.some(
        (name) =>
          name.toLowerCase() === outline.charactersCollection.toLowerCase()
      ),
    };
  }

  // --- Nextcloud -----------------------------------------------------------

  private parseNextcloud(
    record: TableRecord,
    input: Input,
    editor: Editor
  ): NextcloudSettings {
    const { registry, secrets } = this.deps;
    const previous = record.nextcloud;
    const user = text(input.user, 100);
    if (user === "") throw invalid("Indiquez l'utilisateur Nextcloud.");
    const isSameUrl = previous?.url === text(input.url).replace(/\/+$/, "");
    const isTrusted =
      editor === "admin" || (isSameUrl && previous!.isTrusted === true);
    const url = parseAddress(input.url, isTrusted);
    const password = text(input.password);
    if (password === "" && !(isSameUrl && previous!.user === user)) {
      throw invalid(
        previous
          ? "L'adresse ou l'utilisateur a changé : saisissez de nouveau le mot de passe d'application."
          : "Saisissez le mot de passe d'application."
      );
    }
    const directory = parseDirectory(input.directory);
    // la transcription traite tout ce qui arrive dans « A traiter » : deux
    // tables au même endroit mélangeraient leurs séances
    const isTaken = registry
      .list()
      .some(
        (other) =>
          other.id !== record.id &&
          other.nextcloud !== null &&
          new URL(other.nextcloud.url).host === new URL(url).host &&
          other.nextcloud.user === user &&
          (other.nextcloud.directory === directory ||
            directory.startsWith(`${other.nextcloud.directory}/${INBOX_NAME}`))
      );
    if (isTaken) {
      throw invalid("Une autre table range déjà ses séances dans ce dossier.");
    }
    return {
      url,
      user,
      password:
        password !== "" ? secrets.encrypt(password) : previous!.password,
      directory,
      backupsDirectory:
        record.directory === "."
          ? "Sauvegardes/Navis"
          : `${directory}/Sauvegardes`,
      isTrusted,
    };
  }

  setNextcloud(id: string, input: Input | null, editor: Editor): TableRecord {
    const { registry, tables } = this.deps;
    const nextcloud =
      input && this.parseNextcloud(registry.get(id), input, editor);
    const record = registry.setNextcloud(id, nextcloud);
    tables.getOpen(id)?.configure();
    return record;
  }

  async testNextcloud(id: string, input: Input, editor: Editor) {
    const { registry, secrets } = this.deps;
    const nextcloud = this.parseNextcloud(registry.get(id), input, editor);
    const config = getNextcloudConfig(
      { nextcloud },
      secrets
    ) as NextcloudConfig | null;
    if (config === null) throw invalid("Ressaisissez le mot de passe.");
    const client = new NextcloudClient(config);
    let hasDirectory: boolean;
    try {
      if (!(await client.exists(""))) throw new Error("introuvable");
      hasDirectory = await client.exists(nextcloud.directory);
    } catch (err) {
      const { message } = err as Error;
      throw new TableError(
        502,
        "ERR_NEXTCLOUD",
        /^(Nextcloud|Cette adresse)/.test(message)
          ? message
          : "Nextcloud ne répond pas à cette adresse."
      );
    }
    return { hasDirectory };
  }
}
