import * as crypto from "crypto";
import * as http from "http";
import * as https from "https";
import { getPublicRequestOptions, PrivateAddressError } from "./public-address";

export type OutlineConfig = {
  /** Adresse publique : elle sert aussi aux liens ouverts par les navigateurs. */
  url: string;
  token: string | null;
  /** Collection où le MJ pioche ses personnages. */
  charactersCollection?: string;
  /** Dossier de cette collection qui réunit les personnages des joueurs. */
  heroesFolder?: string;
  /** Refuser une adresse interne au serveur. */
  isPublicOnly?: boolean;
};

/** Image du wiki, servie par Navis. */
export type OutlineImage = { src: string; title: string };

export type OutlineSearchResult = {
  id: string;
  title: string;
  /** Page parente : la séance, pour les résumés qui portent tous le même nom. */
  parentTitle: string | null;
  excerpt: string | null;
  createdAt: string;
  /** Premières images de la page, ou de la séance pour un résumé. */
  images: OutlineImage[];
  imageCount: number;
};

export type OutlineDocument = {
  id: string;
  title: string;
  parentTitle: string | null;
  /** Pour l'ouvrir dans Outline. */
  url: string;
  markdown: string;
  /** Pour un résumé : images des autres pages de la même séance. */
  sessionImages: OutlineImage[];
};

/** Une scène déjà jouée, que les joueurs revoient en attendant une carte. */
export type OutlineMemory = OutlineImage & {
  /** Jour de la séance, « 2026-11-14 ». */
  date: string;
};

export type OutlineCharacter = {
  id: string;
  /** Nom sans la mention « (mort) », portée par `isAlive`. */
  name: string;
  isAlive: boolean;
  /** Dossier du wiki : « La Boussole », « Antagonistes »… */
  group: string;
  faction: "hero" | "enemy" | "neutral";
};

export class OutlineError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type RawNode = { id: string; title: string; children: RawNode[] };

type RawDocument = {
  id: string;
  title: string;
  text?: string;
  parentDocumentId?: string | null;
  createdAt: string;
  collectionId?: string | null;
  /** Chemin de la page : « /doc/titre-abc123 ». */
  url?: string;
};

const TIMEOUT_MS = 10000;
const PARENT_CACHE_MS = 10 * 60 * 1000;
const RESULT_LIMIT = 20;
/** Titre donné par le pipeline à la page des résumés de chaque séance. */
const SUMMARY_TITLE = "Resumes";
/** Celui de la page du récit, que le MJ illustre lui-même. */
const STORY_TITLE = "Recit d'aventure";
const isStory = (title: string) => /^r[ée]cit/i.test(title);
/** « Session du 14/11/2026 (191 min) » */
const SESSION_DATE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;

const CHARACTERS_COLLECTION = "Personnages";
const DEAD = /\s*\((?:mort|morte|morts|mortes)\)\s*$/i;

const getFaction = (
  group: string,
  heroesFolder: string
): OutlineCharacter["faction"] =>
  (heroesFolder !== "" &&
    group.trim().toLowerCase() === heroesFolder.trim().toLowerCase()) ||
  /compagnie|joueurs|h[ée]ros/i.test(group)
    ? "hero"
    : /antagonist|ennemi/i.test(group)
    ? "enemy"
    : "neutral";

const withoutRepeats = (images: OutlineImage[]) =>
  images.filter(
    ({ src }, index) => images.findIndex((other) => other.src === src) === index
  );

const DOCUMENT_ID = /^[\w-]{1,200}$/;
const ATTACHMENT_ID = /^[0-9a-f-]{36}$/i;
const IMAGE =
  /!\[([^\]]*)\]\((?:https?:\/\/[^/\s)]+)?\/api\/attachments\.redirect\?id=([0-9a-f-]{36})/gi;
/** Durée pendant laquelle les images d'une séance ne sont pas relues. */
const SESSION_IMAGES_MS = 2 * 60 * 1000;
/** Vignettes montrées sous un résultat. */
const RESULT_IMAGES = 8;
const MEMORIES_MS = 30 * 60 * 1000;

const ATTACHMENT_LINK =
  /\]\((?:https?:\/\/[^/\s)]+)?\/api\/attachments\.redirect\?id=([0-9a-f-]{36})[^)]*\)/gi;

/**
 * Accès en lecture au wiki, pour le MJ. La clé ne quitte jamais le serveur :
 * le navigateur ne parle qu'à Navis.
 */
export class Outline {
  private config: OutlineConfig | null;
  private sessionImages = new Map<
    string,
    { images: Promise<OutlineImage[]>; expiresAt: number }
  >();
  private memories: {
    result: Promise<OutlineMemory[]>;
    expiresAt: number;
  } | null = null;
  private parents = new Map<
    string,
    { title: Promise<string | null>; expiresAt: number }
  >();
  // Les images sont servies sans mot de passe (une balise <img> n'en envoie
  // pas) : seule une adresse signée, donnée avec une page, permet de les lire.
  private imageSecret = crypto.randomBytes(32);

  constructor(config: OutlineConfig | null) {
    this.config = config;
  }

  /** Le MJ a changé de wiki ou de clé : rien de l'ancien ne doit resservir. */
  configure(config: OutlineConfig | null) {
    this.config = config;
    this.sessionImages.clear();
    this.parents.clear();
    this.memories = null;
  }

  get isConfigured() {
    return this.config !== null && this.config.token !== null;
  }

  /** Accueil du wiki ; chacun s'y connecte avec son propre compte. */
  get address(): string | null {
    return this.config ? this.config.url.replace(/\/+$/, "") : null;
  }

  private getConfig(): { url: string; token: string } {
    if (this.config === null || this.config.token === null) {
      throw new OutlineError(
        503,
        "ERR_OUTLINE_NOT_CONFIGURED",
        "Le wiki n'est pas relié à Navis."
      );
    }
    return { url: this.config.url, token: this.config.token };
  }

  private send(
    url: URL,
    options: {
      method: "GET" | "POST";
      body?: string | Buffer;
      contentType?: string;
      withToken: boolean;
      timeoutMs?: number;
    }
  ): Promise<http.IncomingMessage> {
    const { token } = this.getConfig();
    const { request } = url.protocol === "https:" ? https : http;
    return new Promise((resolve, reject) => {
      const fail = (err: Error) => {
        console.error("Outline:", err.message);
        reject(
          new OutlineError(
            502,
            "ERR_OUTLINE_UNREACHABLE",
            err instanceof PrivateAddressError
              ? err.message
              : "Le wiki ne répond pas."
          )
        );
      };
      let guard = {};
      try {
        if (this.config?.isPublicOnly) guard = getPublicRequestOptions(url);
      } catch (err) {
        fail(err as Error);
        return;
      }
      const req = request(
        url,
        {
          ...guard,
          method: options.method,
          headers: {
            "User-Agent": "navis",
            ...(options.withToken ? { Authorization: `Bearer ${token}` } : {}),
            ...(options.body === undefined
              ? {}
              : {
                  "Content-Type": options.contentType ?? "application/json",
                  "Content-Length": Buffer.byteLength(options.body),
                }),
          },
        },
        resolve
      );
      req.setTimeout(options.timeoutMs ?? TIMEOUT_MS, () =>
        req.destroy(new Error("timeout"))
      );
      req.on("error", fail);
      req.end(options.body);
    });
  }

  private urlOf(path: string) {
    return new URL(this.getConfig().url.replace(/\/+$/, "") + path);
  }

  private async call<T>(route: string, body: unknown, attempt = 1): Promise<T> {
    const res = await this.send(this.urlOf(`/api/${route}`), {
      method: "POST",
      body: JSON.stringify(body),
      withToken: true,
    });
    if (res.statusCode === 429 && attempt < 4) {
      // Outline limite le rythme des créations : on attend ce qu'il demande
      res.resume();
      const seconds = Number(res.headers["retry-after"]) || 5;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(seconds, 60) * 1000)
      );
      return this.call(route, body, attempt + 1);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of res) chunks.push(chunk as Buffer);

    const status = res.statusCode ?? 500;
    if (status === 401 || status === 403) {
      throw new OutlineError(
        502,
        "ERR_OUTLINE_FORBIDDEN",
        "Le wiki refuse la clé d'accès de Navis, ou elle n'a pas accès à cette page."
      );
    }
    if (status === 404) {
      throw new OutlineError(
        404,
        "ERR_OUTLINE_NOT_FOUND",
        "Cette page n'existe plus dans le wiki."
      );
    }
    try {
      if (status !== 200) throw new Error(`statut ${status}`);
      return JSON.parse(Buffer.concat(chunks).toString("utf-8")).data;
    } catch (err) {
      console.error(`Outline ${route}:`, (err as Error).message);
      throw new OutlineError(
        502,
        "ERR_OUTLINE_RESPONSE",
        "Le wiki a renvoyé une réponse inattendue."
      );
    }
  }

  private getParentTitle(document: RawDocument): Promise<string | null> {
    const id = document.parentDocumentId;
    if (!id) return Promise.resolve(null);
    const cached = this.parents.get(id);
    if (cached && cached.expiresAt > Date.now()) return cached.title;
    const title = this.call<RawDocument>("documents.info", { id }).then(
      (parent) => parent.title,
      () => {
        // un parent illisible ne doit pas faire échouer toute la recherche
        this.parents.delete(id);
        return null;
      }
    );
    this.parents.set(id, { title, expiresAt: Date.now() + PARENT_CACHE_MS });
    return title;
  }

  private getImages(text: string): OutlineImage[] {
    // une même image peut revenir plusieurs fois dans la page
    const titles = new Map<string, string>();
    for (const [, title, id] of Array.from(text.matchAll(IMAGE))) {
      if (!titles.has(id)) titles.set(id, title.trim());
    }
    return Array.from(titles).map(([id, title]) => ({
      src: this.getImagePath(id),
      title,
    }));
  }

  /**
   * Les résumés n'ont pas d'image : elles sont dans les pages voisines de la
   * séance, d'abord le récit, puis les plus grosses collections en dernier.
   */
  private getSessionImages(document: RawDocument): Promise<OutlineImage[]> {
    const sessionId = document.parentDocumentId;
    if (document.title !== SUMMARY_TITLE || !sessionId) {
      return Promise.resolve([]);
    }
    const cached = this.sessionImages.get(sessionId);
    if (cached && cached.expiresAt > Date.now()) return cached.images;

    const images = this.call<RawDocument[]>("documents.list", {
      parentDocumentId: sessionId,
      limit: 100,
    }).then((pages) => {
      return withoutRepeats(
        pages
          .filter((page) => page.id !== document.id)
          .map((page) => ({
            title: page.title,
            images: this.getImages(page.text ?? ""),
          }))
          .sort(
            (a, b) =>
              Number(isStory(b.title)) - Number(isStory(a.title)) ||
              a.images.length - b.images.length
          )
          .flatMap((page) =>
            page.images.map(({ src, title }) => ({
              src,
              title: title || page.title,
            }))
          )
      );
    });
    this.sessionImages.set(sessionId, {
      images,
      expiresAt: Date.now() + SESSION_IMAGES_MS,
    });
    // un échec ne doit ni rester en mémoire, ni cacher le résumé lui-même
    return images.catch(() => {
      this.sessionImages.delete(sessionId);
      return [];
    });
  }

  private toResults(
    items: Array<{ document: RawDocument; context: string | null }>
  ): Promise<OutlineSearchResult[]> {
    return Promise.all(
      items.map(async ({ document, context }) => {
        const [parentTitle, sessionImages] = await Promise.all([
          this.getParentTitle(document),
          this.getSessionImages(document),
        ]);
        const images = withoutRepeats([
          ...this.getImages(document.text ?? ""),
          ...sessionImages,
        ]);
        return {
          id: document.id,
          title: document.title,
          parentTitle,
          // Outline entoure les mots trouvés de balises <b>
          excerpt: context ? context.replace(/<\/?b>/g, "") : null,
          createdAt: document.createdAt,
          images: images.slice(0, RESULT_IMAGES),
          imageCount: images.length,
        };
      })
    );
  }

  /** Pages contenant `query` ; sans rien chercher, les derniers résumés. */
  async search(query: string): Promise<OutlineSearchResult[]> {
    const trimmed = query.trim().slice(0, 200);
    if (trimmed === "") {
      const documents = await this.call<RawDocument[]>(
        "documents.search_titles",
        { query: SUMMARY_TITLE, limit: 100 }
      );
      return this.toResults(
        documents
          .filter((document) => document.title === SUMMARY_TITLE)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, RESULT_LIMIT)
          .map((document) => ({ document, context: null }))
      );
    }
    return this.toResults(
      await this.call<Array<{ document: RawDocument; context: string }>>(
        "documents.search",
        { query: trimmed, limit: RESULT_LIMIT }
      )
    );
  }

  /**
   * Images de tous les récits, pour l'écran d'attente : seulement celles dont
   * on connaît la séance et la scène. Seul le récit est lu : il raconte ce que
   * les joueurs ont vécu, alors que les pages voisines peuvent montrer ce que
   * le MJ leur réserve.
   */
  getMemories(): Promise<OutlineMemory[]> {
    if (this.memories && this.memories.expiresAt > Date.now()) {
      return this.memories.result;
    }
    const memories = {
      result: this.findMemories(),
      expiresAt: Date.now() + MEMORIES_MS,
    };
    this.memories = memories;
    memories.result.catch(() => {
      if (this.memories === memories) this.memories = null;
    });
    return memories.result;
  }

  private async findMemories(): Promise<OutlineMemory[]> {
    const documents = await this.call<RawDocument[]>(
      "documents.search_titles",
      { query: STORY_TITLE, limit: 100 }
    );
    const memories: OutlineMemory[] = [];
    // une page après l'autre : rien ne presse, et le wiki sert aussi à table
    for (const document of documents) {
      if (!isStory(document.title)) continue;
      const parentTitle = await this.getParentTitle(document);
      const [, day, month, year] = SESSION_DATE.exec(parentTitle ?? "") ?? [];
      if (!year) continue;
      const { text = "" } =
        document.text === undefined
          ? await this.call<RawDocument>("documents.info", { id: document.id })
          : document;
      const date = `${year}-${month}-${day}`;
      memories.push(
        ...this.getScenes(text).map((scene) => ({ ...scene, date }))
      );
    }
    return memories;
  }

  /** Images d'un récit, chacune avec le titre de la scène où elle est placée. */
  private getScenes(text: string): OutlineImage[] {
    let scene = "";
    return withoutRepeats(
      text.split(/\r?\n/).flatMap((line) => {
        const heading = HEADING.exec(line.trim());
        if (heading) scene = heading[1].replace(/[*_`~\\]/g, "").trim();
        return this.getImages(line).map(({ src, title }) => ({
          src,
          title: scene || title,
        }));
      })
    ).filter(({ title }) => title !== "");
  }

  /** Nom des collections que la clé permet de lire. */
  async getCollectionNames(): Promise<string[]> {
    const collections = await this.call<Array<{ name: string }>>(
      "collections.list",
      { limit: 100 }
    );
    return collections.map(({ name }) => name.trim());
  }

  /** Fiches de la collection des personnages, rangées par dossier. */
  async getCharacters(): Promise<OutlineCharacter[]> {
    const collectionName =
      this.config?.charactersCollection?.trim() || CHARACTERS_COLLECTION;
    const heroesFolder = this.config?.heroesFolder ?? "";
    const collections = await this.call<Array<{ id: string; name: string }>>(
      "collections.list",
      { limit: 100 }
    );
    const collection = collections.find(
      ({ name }) => name.trim().toLowerCase() === collectionName.toLowerCase()
    );
    if (!collection) return [];
    const tree = await this.call<RawNode[]>("collections.documents", {
      id: collection.id,
    });

    const characters: OutlineCharacter[] = [];
    const visit = (nodes: RawNode[], group: string) => {
      for (const node of nodes) {
        // une page qui en contient d'autres est un dossier, pas une fiche
        if (node.children?.length > 0) {
          visit(node.children, node.title);
          continue;
        }
        characters.push({
          id: node.id,
          name: node.title.replace(DEAD, "").trim(),
          isAlive: !DEAD.test(node.title),
          group,
          faction: getFaction(group, heroesFolder),
        });
      }
    };
    visit(tree, collectionName);
    return characters;
  }

  async getDocument(id: string): Promise<OutlineDocument> {
    if (!DOCUMENT_ID.test(id)) {
      throw new OutlineError(422, "ERR_INVALID_ID", "Page invalide.");
    }
    const document = await this.call<RawDocument>("documents.info", { id });
    return {
      id: document.id,
      title: document.title,
      parentTitle: await this.getParentTitle(document),
      sessionImages: await this.getSessionImages(document),
      url: `${this.address}/doc/${encodeURIComponent(
        /\/doc\/([\w-]+)$/.exec(document.url ?? "")?.[1] ?? document.id
      )}`,
      markdown: (document.text ?? "").replace(
        ATTACHMENT_LINK,
        (_, imageId: string) => `](${this.getImagePath(imageId)})`
      ),
    };
  }

  // --- Écriture, réservée à l'espace Navis (voir outline-space) ------------

  private async write<T>(route: string, body: unknown): Promise<T> {
    try {
      return await this.call<T>(route, body);
    } catch (err) {
      if (err instanceof OutlineError && err.code === "ERR_OUTLINE_FORBIDDEN") {
        throw new OutlineError(
          502,
          "ERR_OUTLINE_READ_ONLY",
          "La clé d'accès de Navis n'a pas le droit d'écrire dans le wiki."
        );
      }
      throw err;
    }
  }

  async collectionExists(id: string): Promise<boolean> {
    try {
      const collection = await this.call<{ deletedAt?: string | null }>(
        "collections.info",
        { id }
      );
      return !collection.deletedAt;
    } catch (err) {
      if (err instanceof OutlineError && err.status === 404) return false;
      throw err;
    }
  }

  /** Visible de son seul créateur, jusqu'à ce qu'il la partage dans Outline. */
  async createPrivateCollection(collection: {
    name: string;
    description: string;
  }): Promise<string> {
    const { id } = await this.write<{ id: string }>("collections.create", {
      ...collection,
      permission: null,
      sharing: false,
    });
    return id;
  }

  async createDocument(document: {
    collectionId: string;
    parentId: string | null;
    title: string;
    text: string;
  }): Promise<string> {
    const { id } = await this.write<{ id: string }>("documents.create", {
      collectionId: document.collectionId,
      ...(document.parentId ? { parentDocumentId: document.parentId } : {}),
      title: document.title,
      text: document.text,
      publish: true,
    });
    return id;
  }

  /** Rend `false` si la page a été supprimée dans Outline. */
  async updateDocument(
    id: string,
    { title, text }: { title: string; text: string }
  ): Promise<boolean> {
    try {
      await this.write("documents.update", { id, title, text });
      return true;
    } catch (err) {
      if (err instanceof OutlineError && err.status === 404) return false;
      throw err;
    }
  }

  async appendToDocument(id: string, text: string): Promise<void> {
    // `append` jusqu'en 1.x, `editMode` ensuite
    await this.write("documents.update", {
      id,
      text,
      append: true,
      editMode: "append",
    });
  }

  /** Pages du wiki portant exactement ce titre, hors de la collection donnée. */
  async findPagesByTitle(
    title: string,
    ignoredCollectionId: string | null = null
  ): Promise<Array<{ title: string; url: string }>> {
    const query = title.trim();
    if (query === "") return [];
    const documents = await this.call<RawDocument[]>(
      "documents.search_titles",
      { query, limit: 25 }
    );
    return documents
      .filter(
        (document) =>
          document.title.trim().toLowerCase() === query.toLowerCase() &&
          (ignoredCollectionId === null ||
            document.collectionId !== ignoredCollectionId)
      )
      .slice(0, 3)
      .map((document) => ({
        title: document.title,
        url: document.url ?? `/doc/${document.id}`,
      }));
  }

  /** Envoie une image et rend l'adresse à écrire dans la page. */
  async uploadImage(image: {
    documentId: string;
    name: string;
    type: string;
    content: Buffer;
  }): Promise<string> {
    const upload = await this.write<{
      uploadUrl: string;
      form: Record<string, string>;
      attachment: { url: string };
    }>("attachments.create", {
      name: image.name,
      contentType: image.type,
      size: image.content.length,
      documentId: image.documentId,
    });

    const boundary = `----navis${crypto.randomBytes(12).toString("hex")}`;
    const fields = Object.entries(upload.form)
      .map(
        ([name, value]) =>
          `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
      )
      .join("");
    const base = this.urlOf("/");
    const target = new URL(upload.uploadUrl, base);
    const res = await this.send(target, {
      method: "POST",
      // le fichier en dernier : les stockages compatibles S3 l'exigent
      body: Buffer.concat([
        Buffer.from(
          `${fields}--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${image.name.replace(
            /["\r\n]/g,
            ""
          )}"\r\nContent-Type: ${image.type}\r\n\r\n`
        ),
        image.content,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
      contentType: `multipart/form-data; boundary=${boundary}`,
      withToken: target.origin === base.origin,
      timeoutMs: 120000,
    });
    res.resume();
    if (!res.statusCode || res.statusCode >= 300) {
      throw new OutlineError(
        502,
        "ERR_OUTLINE_UPLOAD",
        "Le wiki a refusé une image."
      );
    }
    return upload.attachment.url;
  }

  private sign(imageId: string) {
    return crypto
      .createHmac("sha256", this.imageSecret)
      .update(imageId.toLowerCase())
      .digest("hex");
  }

  private getImagePath(imageId: string) {
    return `/outline/images/${imageId}?s=${this.sign(imageId)}`;
  }

  async getImage(
    imageId: string,
    signature: string
  ): Promise<{ type: string; stream: http.IncomingMessage }> {
    const notFound = () =>
      new OutlineError(404, "ERR_IMAGE_NOT_FOUND", "Image introuvable.");
    const expected = Buffer.from(this.sign(imageId));
    const given = Buffer.from(signature);
    if (
      !ATTACHMENT_ID.test(imageId) ||
      given.length !== expected.length ||
      !crypto.timingSafeEqual(given, expected)
    ) {
      throw notFound();
    }

    const base = this.urlOf(`/api/attachments.redirect?id=${imageId}`);
    let res = await this.send(base, { method: "GET", withToken: true });
    if (
      res.statusCode &&
      res.statusCode >= 300 &&
      res.statusCode < 400 &&
      res.headers.location
    ) {
      res.resume();
      const target = new URL(res.headers.location, base);
      // la clé n'est jamais envoyée à un stockage externe
      res = await this.send(target, {
        method: "GET",
        withToken: target.origin === base.origin,
      });
    }
    const type = (res.headers["content-type"] ?? "").split(";")[0].trim();
    // pas de SVG : il peut contenir du script
    if (
      res.statusCode !== 200 ||
      !/^image\/(png|jpeg|gif|webp|avif)$/.test(type)
    ) {
      res.resume();
      throw notFound();
    }
    return { type, stream: res };
  }
}
