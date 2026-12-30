import { createHash } from "crypto";
import { promises as fs } from "fs";
import * as path from "path";

/** Un simple fichier texte, à ouvrir quand on prépare la suite de Navis. */
export const IDEAS_FILE = "idees.txt";
export const MAX_IDEA_LENGTH = 1000;
const MAX_AUTHOR_LENGTH = 40;
/** L'accueil est ouvert à tous : le fichier ne doit pas remplir le disque. */
const MAX_FILE_BYTES = 256 * 1024;

export class IdeaError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Retire ce qui n'est pas du texte, comme les caractères de contrôle. */
const clean = (value: unknown): string =>
  typeof value === "string"
    ? value
        .replace(/\r\n?/g, "\n")
        // eslint-disable-next-line no-control-regex
        .replace(
          /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
          " "
        )
        .trim()
    : "";

const getVersion = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const getDay = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

/** Boîte à idées de l'accueil, commune à toutes les tables. */
export class IdeaBox {
  private filePath: string;
  /** Une écriture à la fois : deux idées envoyées ensemble sont gardées. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor({ dataDirectory }: { dataDirectory: string }) {
    this.filePath = path.join(dataDirectory, IDEAS_FILE);
  }

  private run<T>(process: () => Promise<T>): Promise<T> {
    const result = this.queue.then(process);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async load(): Promise<string> {
    try {
      return await fs.readFile(this.filePath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return "";
      throw err;
    }
  }

  async read() {
    const text = await this.load();
    return { text, version: getVersion(text) };
  }

  add(input: { text?: unknown; author?: unknown }, date = new Date()) {
    const text = clean(input.text).replace(/\n{3,}/g, "\n\n");
    const author = clean(input.author).replace(/\s+/g, " ");
    if (text === "") {
      throw new IdeaError(422, "ERR_EMPTY_IDEA", "Écrivez d'abord votre idée.");
    }
    if (text.length > MAX_IDEA_LENGTH) {
      throw new IdeaError(
        422,
        "ERR_LONG_IDEA",
        `Une idée tient en ${MAX_IDEA_LENGTH} caractères.`
      );
    }
    const name = author.slice(0, MAX_AUTHOR_LENGTH).trim();
    // les lignes suivantes sont décalées : une idée ne peut pas en imiter une
    // autre, signée d'un autre nom
    const entry = `- ${getDay(date)}${name && `, ${name}`} : ${text.replace(
      /\n/g,
      "\n  "
    )}\n`;
    return this.run(async () => {
      const current = await this.load();
      const next =
        current +
        (current === "" || current.endsWith("\n") ? "" : "\n") +
        entry;
      this.checkSize(next);
      await this.write(next);
      return { text: next, version: getVersion(next) };
    });
  }

  /** Pour l'administrateur : trier, corriger ou effacer. */
  replace(input: { text?: unknown; version?: unknown }) {
    if (typeof input.text !== "string") {
      throw new IdeaError(422, "ERR_EMPTY_IDEA", "Le texte manque.");
    }
    const text = input.text.replace(/\r\n?/g, "\n");
    this.checkSize(text);
    return this.run(async () => {
      if (getVersion(await this.load()) !== input.version) {
        throw new IdeaError(
          409,
          "ERR_IDEAS_CHANGED",
          "Une idée est arrivée entre-temps. Rechargez avant d'enregistrer."
        );
      }
      await this.write(text);
      return { text, version: getVersion(text) };
    });
  }

  private checkSize(text: string) {
    if (Buffer.byteLength(text) > MAX_FILE_BYTES) {
      throw new IdeaError(
        413,
        "ERR_IDEAS_FULL",
        "La boîte à idées est pleine. L'administrateur doit y faire le tri."
      );
    }
  }

  private async write(text: string) {
    const temporary = `${this.filePath}.tmp`;
    await fs.writeFile(temporary, text);
    await fs.rename(temporary, this.filePath);
  }
}
