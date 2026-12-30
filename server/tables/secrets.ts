import * as crypto from "crypto";
import * as path from "path";
import * as fs from "fs-extra";
import { promisify } from "util";

const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  length: number
) => Promise<Buffer>;

const FILE = "navis-secret";
const PREFIX = "v1:";

/** Une clé par usage : lire l'une ne donne pas l'autre. */
const derive = (master: string, usage: string) =>
  Buffer.from(
    crypto.hkdfSync("sha256", master, "navis", usage, 32) as ArrayBuffer
  );

/**
 * Ce que Navis garde pour lui : chiffre les clés d'accès aux autres services et
 * signe les jetons. Le secret vit à côté des données, jamais dans une
 * sauvegarde : une archive téléchargée ne donne accès à rien.
 */
export class Secrets {
  private encryptionKey: Buffer;
  private signingKey: Buffer;

  constructor(master: string) {
    this.encryptionKey = derive(master, "chiffrement");
    this.signingKey = derive(master, "signature");
  }

  static load(dataDirectory: string): Secrets {
    const filePath = path.join(dataDirectory, FILE);
    if (!fs.pathExistsSync(filePath)) {
      fs.writeFileSync(filePath, crypto.randomBytes(32).toString("hex"), {
        mode: 0o600,
        // deux démarrages en même temps : le second lit le secret du premier
        flag: "wx",
      });
    }
    const master = fs.readFileSync(filePath, "utf8").trim();
    if (master.length < 32) {
      throw new Error(`Le fichier « ${filePath} » est abîmé.`);
    }
    return new Secrets(master);
  }

  encrypt(text: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.encryptionKey, iv);
    const content = Buffer.concat([
      cipher.update(text, "utf8"),
      cipher.final(),
    ]);
    return (
      PREFIX +
      Buffer.concat([iv, cipher.getAuthTag(), content]).toString("base64")
    );
  }

  /** `null` si le secret de Navis a changé depuis : la valeur est à ressaisir. */
  decrypt(value: string): string | null {
    if (!value.startsWith(PREFIX)) return null;
    try {
      const bytes = Buffer.from(value.slice(PREFIX.length), "base64");
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        this.encryptionKey,
        bytes.subarray(0, 12)
      );
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([
        decipher.update(bytes.subarray(28)),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      return null;
    }
  }

  sign(payload: string): string {
    return crypto
      .createHmac("sha256", this.signingKey)
      .update(payload)
      .digest("base64url");
  }
}

/** Compare sans que le temps de réponse renseigne sur le contenu. */
export const isSameText = (a: string, b: string): boolean => {
  const digest = (text: string) =>
    crypto.createHash("sha256").update(text).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
};

export const hashPassword = async (password: string): Promise<string> => {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize("NFC"), salt, 32);
  return `scrypt:${salt.toString("base64")}:${hash.toString("base64")}`;
};

export const verifyPassword = async (
  password: string,
  stored: string
): Promise<boolean> => {
  const [kind, salt, hash] = stored.split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const given = await scrypt(
    password.normalize("NFC"),
    Buffer.from(salt, "base64"),
    expected.length
  );
  return crypto.timingSafeEqual(given, expected);
};
