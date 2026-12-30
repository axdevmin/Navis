import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import { getPublicRequestOptions } from "./public-address";

export type NextcloudConfig = {
  url: string;
  user: string;
  password: string;
  /** Refuser une adresse interne au serveur. */
  isPublicOnly?: boolean;
};

type DavResponse = { status: number };

/**
 * Le strict nécessaire de WebDAV pour déposer une séance dans Nextcloud.
 *
 * On passe par WebDAV et non par le disque : Nextcloud sert ce que dit sa
 * base, un fichier copié à la main lui resterait invisible.
 */
export class NextcloudClient {
  private config: NextcloudConfig;

  constructor(config: NextcloudConfig) {
    this.config = config;
  }

  private urlOf(remotePath: string) {
    const encoded = remotePath.split("/").map(encodeURIComponent).join("/");
    return (
      this.config.url.replace(/\/+$/, "") +
      `/remote.php/dav/files/${encodeURIComponent(this.config.user)}/${encoded}`
    );
  }

  private request(
    method: string,
    remotePath: string,
    options: {
      headers?: Record<string, string | number>;
      filePath?: string;
      body?: string;
    } = {}
  ): Promise<DavResponse> {
    const url = new URL(this.urlOf(remotePath));
    const { request } = url.protocol === "https:" ? https : http;
    const credentials = Buffer.from(
      `${this.config.user}:${this.config.password}`
    ).toString("base64");

    return new Promise((resolve, reject) => {
      const guard = this.config.isPublicOnly
        ? getPublicRequestOptions(url)
        : {};
      const req = request(
        url,
        {
          ...guard,
          method,
          headers: {
            Authorization: `Basic ${credentials}`,
            ...options.headers,
          },
        },
        (res) => {
          res.resume();
          res.once("end", () => resolve({ status: res.statusCode ?? 0 }));
          res.once("error", reject);
        }
      );
      // Inactivité, pas durée totale : un envoi long mais vivant continue.
      req.setTimeout(5 * 60 * 1000, () =>
        req.destroy(new Error("Nextcloud ne répond plus."))
      );
      req.once("error", reject);

      if (options.filePath) {
        const stream = fs.createReadStream(options.filePath);
        stream.once("error", (err) => req.destroy(err));
        stream.pipe(req);
      } else {
        req.end(options.body);
      }
    });
  }

  private fail(action: string, status: number): never {
    if (status === 401 || status === 403) {
      throw new Error(
        `Nextcloud refuse l'accès (${status}) : vérifier l'utilisateur et le mot de passe d'application.`
      );
    }
    if (status === 507) {
      throw new Error("Nextcloud n'a plus assez de place (507).");
    }
    throw new Error(`${action} : Nextcloud a répondu ${status}.`);
  }

  async exists(remotePath: string): Promise<boolean> {
    const { status } = await this.request("PROPFIND", remotePath, {
      headers: { Depth: 0 },
    });
    if (status === 207) return true;
    if (status === 404) return false;
    return this.fail(`Lecture de « ${remotePath} »`, status);
  }

  /** Crée le dossier et ses parents ; sans effet s'ils existent déjà. */
  async ensureDirectory(remotePath: string): Promise<void> {
    const parts = remotePath.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const current = parts.slice(0, i).join("/");
      const { status } = await this.request("MKCOL", current);
      // 405 : le dossier existe déjà
      if (status !== 201 && status !== 405) {
        this.fail(`Création de « ${current} »`, status);
      }
    }
  }

  async putFile(remotePath: string, filePath: string): Promise<void> {
    const { size } = await fs.promises.stat(filePath);
    const { status } = await this.request("PUT", remotePath, {
      headers: { "Content-Length": size },
      filePath,
    });
    if (status !== 201 && status !== 204) {
      this.fail(`Envoi de « ${remotePath} »`, status);
    }
  }

  async putText(remotePath: string, body: string): Promise<void> {
    const { status } = await this.request("PUT", remotePath, {
      headers: { "Content-Length": Buffer.byteLength(body) },
      body,
    });
    if (status !== 201 && status !== 204) {
      this.fail(`Envoi de « ${remotePath} »`, status);
    }
  }

  async remove(remotePath: string): Promise<void> {
    const { status } = await this.request("DELETE", remotePath);
    if (status !== 204 && status !== 404) {
      this.fail(`Nettoyage de « ${remotePath} »`, status);
    }
  }

  /** Déplace sans jamais écraser ; rend `false` si la cible existe déjà. */
  async move(source: string, target: string): Promise<boolean> {
    const { status } = await this.request("MOVE", source, {
      headers: { Destination: this.urlOf(target), Overwrite: "F" },
    });
    if (status === 201 || status === 204) return true;
    if (status === 412) return false;
    return this.fail(`Dépôt dans « ${target} »`, status);
  }
}
