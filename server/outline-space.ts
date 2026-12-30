import * as crypto from "crypto";
import * as fs from "fs-extra";
import * as path from "path";
import { Outline, OutlineError } from "./outline";

export type SpaceImage = { filePath: string; name: string };

type GalleryItem = { id: string; title: string; image: SpaceImage };

export type SpaceSource = {
  maps: Array<{
    id: string;
    title: string;
    notes: string;
    tokens: Array<{ name: string; type: string; isAlive: boolean }>;
    image: SpaceImage | null;
  }>;
  characters: Array<{
    id: string;
    name: string;
    faction: string;
    image: SpaceImage | null;
  }>;
  tokens: GalleryItem[];
  images: GalleryItem[];
};

/** Page tenue à jour par Navis. */
type MirrorPage = {
  pageId: string;
  /** Sous-page « Mes notes » : créée une fois, jamais modifiée ensuite. */
  notesPageId?: string;
  /** Contenu de Navis recopié en dernier ; absent si la copie a échoué. */
  hash?: string;
  imageHash?: string;
  /** Image déjà envoyée, telle qu'écrite dans la page. */
  imageMarkdown?: string | null;
};

type PageKind = "maps" | "characters";
type GalleryKind = "tokens" | "images";
type SectionKey =
  | "mapsPageId"
  | "charactersPageId"
  | "tokensPageId"
  | "imagesPageId";

type State = Record<SectionKey, string | null> &
  Record<PageKind, Record<string, MirrorPage>> &
  Record<GalleryKind, Record<string, true>> & {
    version: 2;
    /** Adresse du wiki où est l'espace. */
    url: string | null;
    collectionId: string | null;
    /** Le MJ a supprimé l'espace : il ne revient que s'il le demande. */
    isPaused: boolean;
    lastSyncAt: string | null;
  };

export type SpaceStatus = {
  isAutomatic: boolean;
  isCreated: boolean;
  isRunning: boolean;
  done: number;
  total: number;
  /** Éléments de Navis absents de l'espace, ou modifiés depuis. */
  pending: number;
  lastSyncAt: string | null;
  error: string | null;
  /** Images trop lourdes ou illisibles, laissées de côté. */
  skippedImages: number;
};

const EMPTY: State = {
  version: 2,
  url: null,
  collectionId: null,
  mapsPageId: null,
  charactersPageId: null,
  tokensPageId: null,
  imagesPageId: null,
  maps: {},
  characters: {},
  tokens: {},
  images: {},
  isPaused: false,
  lastSyncAt: null,
};

export const SPACE_STATE = "outline-space.json";

/** L'espace du wiki que suit un dossier de données, s'il en suit un. */
export const readCollectionId = (dataDirectory: string): string | null => {
  try {
    const state = fs.readJsonSync(path.join(dataDirectory, SPACE_STATE));
    return typeof state.collectionId === "string" ? state.collectionId : null;
  } catch {
    return null;
  }
};

/** Limite d'Outline sur le serveur : 25 Mo. */
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const FACTIONS: Record<string, string> = {
  hero: "Héros",
  enemy: "Ennemi",
  neutral: "Neutre",
};

const BEINGS = ["character", "creature"];

const MAP_NOTICE =
  "*Page tenue à jour par Navis : ce qui est écrit ici sera remplacé. Écrivez dans la sous-page « Mes notes ».*";
const CHARACTER_NOTICE =
  "*Page tenue à jour par Navis : ce qui est écrit ici sera remplacé. Écrivez dans une sous-page.*";

const toTitle = (title: string, fallback: string) =>
  title.trim().slice(0, 100) || fallback;

const escapeAlt = (text: string) => text.replace(/[[\]\n]/g, " ").trim();

const hashOf = (value: unknown) =>
  crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** « - Gobelin × 3 », « - Lidda (mort) ». */
const listTokens = (tokens: SpaceSource["maps"][number]["tokens"]) => {
  const counts = new Map<string, number>();
  for (const { name, isAlive } of tokens) {
    if (name === "") continue;
    const label = `${escapeAlt(name)}${isAlive ? "" : " (mort)"}`;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts)
    .sort(([a], [b]) => a.localeCompare(b, "fr"))
    .map(([label, count]) => `- ${label}${count > 1 ? ` × ${count}` : ""}`)
    .join("\n");
};

const getMapText = (map: SpaceSource["maps"][number]) => {
  const beings = listTokens(
    map.tokens.filter(({ type }) => BEINGS.includes(type))
  );
  const objects = listTokens(
    map.tokens.filter(({ type }) => !BEINGS.includes(type))
  );
  return [
    MAP_NOTICE,
    ...(map.notes.trim() ? ["## Notes", map.notes.trim()] : []),
    ...(beings ? ["## Personnages et créatures", beings] : []),
    ...(objects ? ["## Objets et décor", objects] : []),
  ].join("\n\n");
};

/**
 * Espace « Navis » du wiki, copie lisible des données de jeu : une page par
 * carte et par personnage, tenues à jour, et deux galeries d'images.
 *
 * Rien n'y est jamais supprimé : la page d'une carte effacée de Navis reste,
 * et les sous-pages appartiennent au MJ.
 */
export class OutlineSpace {
  private outline: Outline;
  private filePath: string;
  private getSource: () => Promise<SpaceSource>;
  private isAllowed: boolean;
  private name: string;
  private state: State;
  private timer: ReturnType<typeof setInterval> | null = null;
  private isStopped = false;
  private current: Promise<void> = Promise.resolve();
  private isRunning = false;
  private done = 0;
  private total = 0;
  private error: string | null = null;
  private skippedImages = 0;

  constructor(deps: {
    outline: Outline;
    dataDirectory: string;
    isAutomatic?: boolean;
    /** Nom de l'espace : deux tables peuvent partager le même wiki. */
    name?: string;
    getSource: () => Promise<SpaceSource>;
  }) {
    this.outline = deps.outline;
    this.filePath = path.join(deps.dataDirectory, SPACE_STATE);
    this.getSource = deps.getSource;
    this.isAllowed = deps.isAutomatic ?? false;
    this.name = deps.name ?? "Navis";
    const saved = fs.pathExistsSync(this.filePath)
      ? fs.readJsonSync(this.filePath)
      : null;
    this.state = {
      ...EMPTY,
      // absente des suivis plus anciens : c'est le wiki déjà relié
      url: this.outline.address,
      ...(saved?.version === 2 ? saved : {}),
    };
  }

  /** Le MJ a changé l'adresse du wiki depuis la dernière copie. */
  private get hasMoved() {
    const { url } = this.state;
    const { address } = this.outline;
    return url !== null && address !== null && url !== address;
  }

  /**
   * Après un changement d'adresse : le même wiki a encore l'espace ; un autre
   * n'en a rien, et on y repart de zéro.
   */
  private async followWiki() {
    const url = this.outline.address;
    if (url === null || this.state.url === url) return;
    const { collectionId } = this.state;
    const isSameWiki =
      !this.hasMoved ||
      collectionId === null ||
      (await this.outline.collectionExists(collectionId));
    await this.save(isSameWiki ? { url } : { ...EMPTY, url });
  }

  private get isAutomatic() {
    return this.isAllowed && this.outline.isConfigured;
  }

  configure({ isAutomatic, name }: { isAutomatic: boolean; name: string }) {
    this.isAllowed = isAutomatic;
    this.name = name;
  }

  private async save(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    // renommage atomique : un arrêt en pleine écriture ferait tout recréer
    const temporary = `${this.filePath}.tmp`;
    await fs.writeJson(temporary, this.state, { spaces: 2 });
    await fs.rename(temporary, this.filePath);
  }

  private assertRunning() {
    if (this.isStopped) throw new Error("Navis s'arrête.");
    // la suite irait dans un wiki avec les pages d'un autre
    if (this.hasMoved) throw new Error("Le wiki a changé pendant la copie.");
  }

  getMapPageId(mapId: string): string | null {
    if (this.hasMoved) return null;
    return this.state.maps[mapId]?.pageId ?? null;
  }

  /** Vérifie régulièrement s'il y a du nouveau ; n'appelle le wiki que si oui. */
  startAutomatic({ firstDelayMs = 15_000, intervalMs = 5 * 60_000 } = {}) {
    const tick = () => this.syncAutomatically().catch(() => undefined);
    const first = setTimeout(() => {
      tick();
      this.timer = setInterval(tick, intervalMs);
      this.timer.unref();
    }, firstDelayMs);
    first.unref();
    this.timer = first as unknown as ReturnType<typeof setInterval>;
  }

  /**
   * N'entame plus rien, et laisse finir l'étape en cours : sinon la page
   * qu'Outline vient de créer serait oubliée, puis créée une seconde fois.
   */
  async stop(): Promise<void> {
    this.isStopped = true;
    if (this.timer !== null) clearInterval(this.timer);
    await Promise.race([
      this.current,
      new Promise<void>((resolve) => setTimeout(resolve, 20_000).unref()),
    ]);
  }

  async syncAutomatically(): Promise<void> {
    // relu à chaque passage : le MJ relie ou coupe son wiki sans redémarrage
    if (!this.isAutomatic) return;
    if (this.isStopped || this.isRunning) return;
    if (this.hasMoved) await this.followWiki();
    if (this.state.isPaused) return;
    const pending = await this.getPending(await this.getSource());
    if (pending.count === 0) return;
    const { collectionId } = this.state;
    if (
      collectionId !== null &&
      !(await this.outline.collectionExists(collectionId))
    ) {
      await this.save({ isPaused: true });
      return;
    }
    await this.sync();
  }

  private async getImageHash(image: SpaceImage | null) {
    if (image === null) return "";
    const stat = await fs.stat(image.filePath).catch(() => null);
    return stat === null
      ? "absente"
      : hashOf([
          path.basename(image.filePath),
          stat.size,
          Math.floor(stat.mtimeMs / 1000),
        ]);
  }

  /** Compare Navis à ce qui a été recopié, sans appeler le wiki. */
  private async getPending(source: SpaceSource) {
    const compare = async <T extends { id: string; image: SpaceImage | null }>(
      kind: PageKind,
      items: T[]
    ) => {
      const hashed = await Promise.all(
        items.map(async (item) => {
          const imageHash = await this.getImageHash(item.image);
          const { image, ...content } = item;
          return { item, imageHash, hash: hashOf([content, imageHash]) };
        })
      );
      return hashed.filter(
        ({ item, hash }) => this.state[kind][item.id]?.hash !== hash
      );
    };
    const pending = {
      maps: await compare("maps", source.maps),
      characters: await compare("characters", source.characters),
      tokens: source.tokens.filter(({ id }) => !this.state.tokens[id]),
      images: source.images.filter(({ id }) => !this.state.images[id]),
    };
    return {
      ...pending,
      count:
        pending.maps.length +
        pending.characters.length +
        pending.tokens.length +
        pending.images.length,
    };
  }

  async getStatus(): Promise<SpaceStatus> {
    const pending = await this.getPending(await this.getSource());
    return {
      isAutomatic: this.isAutomatic && (!this.state.isPaused || this.hasMoved),
      isCreated:
        this.state.collectionId !== null &&
        !this.state.isPaused &&
        !this.hasMoved,
      isRunning: this.isRunning,
      done: this.done,
      total: this.total,
      pending: pending.count,
      lastSyncAt: this.state.lastSyncAt,
      error: this.error,
      skippedImages: this.skippedImages,
    };
  }

  /** Lance la mise à jour ; l'avancement se lit avec `getStatus`. */
  start(): void {
    if (this.isRunning) return;
    this.sync().catch(() => undefined);
  }

  sync(): Promise<void> {
    if (this.isRunning || this.isStopped) return Promise.resolve();
    const result = this.runSync();
    this.current = result.catch(() => undefined);
    return result;
  }

  private async runSync(): Promise<void> {
    this.isRunning = true;
    this.done = 0;
    this.total = 0;
    this.skippedImages = 0;
    try {
      await this.copy();
      await this.save({ lastSyncAt: new Date().toISOString() });
      this.error = null;
    } catch (err) {
      if (this.isStopped) return;
      const message =
        err instanceof OutlineError
          ? err.message
          : "La mise à jour de l'espace a échoué.";
      // en automatique, la même panne ne remplit pas le journal
      if (message !== this.error) console.error("Espace Outline:", err);
      this.error = message;
      throw err;
    } finally {
      this.isRunning = false;
    }
  }

  private async copy() {
    await this.followWiki();
    const { collectionId } = this.state;
    if (
      collectionId !== null &&
      !(await this.outline.collectionExists(collectionId))
    ) {
      // espace supprimé dans Outline : ses pages le sont aussi, on repart à zéro
      await this.save({ ...EMPTY, url: this.state.url });
    } else if (this.state.isPaused) {
      await this.save({ isPaused: false });
    }

    const pending = await this.getPending(await this.getSource());
    this.total = pending.count;

    if (this.state.collectionId === null) {
      await this.save({
        collectionId: await this.outline.createPrivateCollection({
          name: this.name,
          description:
            "Copie lisible des données de Navis : cartes, personnages, tokens et images. Espace privé du MJ : les notes de carte y contiennent des secrets.",
        }),
      });
    }

    const mapsPageId = await this.getSection("mapsPageId", "Cartes");
    for (const { item, hash, imageHash } of pending.maps) {
      await this.copyPage("maps", mapsPageId, {
        id: item.id,
        title: toTitle(item.title, "Carte"),
        text: getMapText(item),
        image: item.image,
        hash,
        imageHash,
      });
      this.done++;
    }

    const charactersPageId = await this.getSection(
      "charactersPageId",
      "Personnages"
    );
    for (const { item, hash, imageHash } of pending.characters) {
      const related = await this.outline.findPagesByTitle(
        item.name,
        this.state.collectionId
      );
      await this.copyPage("characters", charactersPageId, {
        id: item.id,
        title: toTitle(item.name, "Personnage"),
        text: [
          CHARACTER_NOTICE,
          `**Camp :** ${FACTIONS[item.faction] ?? item.faction}`,
          ...related.map(
            (page) =>
              `**Dans le wiki :** [${escapeAlt(page.title)}](${page.url})`
          ),
        ].join("\n\n"),
        image: item.image,
        hash,
        imageHash,
      });
      this.done++;
    }

    await this.copyGallery("tokens", "tokensPageId", "Tokens", pending.tokens);
    await this.copyGallery("images", "imagesPageId", "Images", pending.images);
  }

  private async copyPage(
    kind: PageKind,
    parentId: string,
    page: {
      id: string;
      title: string;
      text: string;
      image: SpaceImage | null;
      hash: string;
      imageHash: string;
    }
  ): Promise<void> {
    // chaque étape est notée : après une panne on reprend, sans doublon
    const note = (patch: Partial<MirrorPage>) =>
      this.save({
        [kind]: {
          ...this.state[kind],
          [page.id]: { ...this.state[kind][page.id], ...patch },
        },
      });

    let pageId = this.state[kind][page.id]?.pageId;
    if (pageId === undefined) {
      pageId = await this.createPage(parentId, page.title, page.text);
      await note({ pageId });
    }
    if (kind === "maps" && !this.state.maps[page.id].notesPageId) {
      await note({
        notesPageId: await this.createPage(pageId, "Mes notes", ""),
      });
    }
    if (this.state[kind][page.id].imageHash !== page.imageHash) {
      await note({
        imageMarkdown: page.image
          ? await this.upload(pageId, page.image)
          : null,
        imageHash: page.imageHash,
      });
    }
    const { imageMarkdown } = this.state[kind][page.id];
    this.assertRunning();
    const isUpdated = await this.outline.updateDocument(pageId, {
      title: page.title,
      text: imageMarkdown ? `${imageMarkdown}\n\n${page.text}` : page.text,
    });
    if (!isUpdated) {
      // page supprimée dans Outline : on la refait
      const { [page.id]: _, ...others } = this.state[kind];
      await this.save({ [kind]: others });
      return this.copyPage(kind, parentId, page);
    }
    await note({ hash: page.hash });
  }

  private async copyGallery(
    kind: GalleryKind,
    sectionKey: SectionKey,
    title: string,
    items: GalleryItem[]
  ) {
    if (items.length === 0) return;
    const pageId = await this.getSection(sectionKey, title);
    for (const item of items) {
      const image = await this.upload(pageId, item.image);
      if (image !== null) {
        await this.outline.appendToDocument(
          pageId,
          `\n\n### ${escapeAlt(item.title) || "Sans titre"}\n\n${image}\n`
        );
      }
      await this.save({ [kind]: { ...this.state[kind], [item.id]: true } });
      this.done++;
    }
  }

  private async getSection(key: SectionKey, title: string): Promise<string> {
    const existing = this.state[key];
    if (existing !== null) return existing;
    const id = await this.createPage(null, title, "");
    await this.save({ [key]: id });
    return id;
  }

  private createPage(parentId: string | null, title: string, text: string) {
    this.assertRunning();
    return this.outline.createDocument({
      collectionId: this.state.collectionId!,
      parentId,
      title,
      text,
    });
  }

  private async upload(
    documentId: string,
    image: SpaceImage
  ): Promise<string | null> {
    this.assertRunning();
    const extension = path.extname(image.filePath).slice(1).toLowerCase();
    const type = IMAGE_TYPES[extension];
    const size = await fs.stat(image.filePath).then(
      (stat) => stat.size,
      () => null
    );
    if (!type || size === null || size > MAX_IMAGE_BYTES) {
      this.skippedImages++;
      return null;
    }
    const alt = escapeAlt(image.name);
    const url = await this.outline.uploadImage({
      documentId,
      name: `${alt || "image"}.${extension}`,
      type,
      content: await fs.readFile(image.filePath),
    });
    return `![${alt}](${url})`;
  }
}
