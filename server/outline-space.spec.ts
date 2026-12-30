/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as http from "http";
import * as os from "os";
import * as path from "path";
import { AddressInfo } from "net";
import { Outline } from "./outline";
import { OutlineSpace, SpaceSource } from "./outline-space";

type Doc = {
  id: string;
  title: string;
  text: string;
  parentDocumentId?: string;
  /** L'adresse par laquelle la demande est arrivée. */
  host?: string;
};

let directory: string;
let server: http.Server;
let outline: Outline;
let source: SpaceSource;
let docs: Doc[];
let collections: Array<Record<string, unknown>>;
let uploads: string[];
let isReadOnly: boolean;
let failOn: string | null;
let updates: number;
let requests: number;

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "navis-space-"));
  docs = [];
  collections = [];
  uploads = [];
  isReadOnly = false;
  failOn = null;
  updates = 0;
  requests = 0;
  const image = path.join(directory, "image.png");
  fs.writeFileSync(image, "PNG-CONTENU");
  source = {
    maps: [
      {
        id: "m1",
        title: "Crypte",
        notes: "Piège au nord.",
        tokens: [
          { name: "Gobelin", type: "creature", isAlive: true },
          { name: "Gobelin", type: "creature", isAlive: true },
          { name: "Alatari", type: "character", isAlive: false },
          { name: "Porte", type: "object", isAlive: true },
        ],
        image: { filePath: image, name: "Crypte" },
      },
    ],
    characters: [{ id: "c1", name: "Lidda", faction: "hero", image: null }],
    tokens: [
      { id: "1", title: "Loup", image: { filePath: image, name: "Loup" } },
    ],
    images: [
      { id: "i1", title: "Tour", image: { filePath: image, name: "Tour" } },
    ],
  };
  let limited = false;
  server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    requests++;
    const raw = Buffer.concat(chunks).toString();
    const send = (data: unknown) => res.end(JSON.stringify({ data }));
    const fail = (status: number) => {
      res.statusCode = status;
      res.end("{}");
    };
    if (req.url === "/api/files.create") {
      uploads.push(raw);
      return res.end("{}");
    }
    const body = JSON.parse(raw);
    const isWrite = /create|update/.test(req.url!);
    if (isReadOnly && isWrite) return fail(403);
    if (failOn !== null && body.title === failOn) return fail(500);
    switch (req.url) {
      case "/api/collections.create":
        if (!limited) {
          limited = true;
          res.setHeader("Retry-After", "0.01");
          return fail(429);
        }
        collections.push(body);
        return send({ id: `col${collections.length}` });
      case "/api/collections.info":
        return collections.some((_, i) => body.id === `col${i + 1}`)
          ? send({ id: body.id })
          : fail(404);
      case "/api/documents.create": {
        const doc = {
          ...body,
          id: `d${docs.length + 1}`,
          host: req.headers.host,
        };
        docs.push(doc);
        return send(doc);
      }
      case "/api/documents.update": {
        const doc = docs.find((d) => d.id === body.id);
        if (!doc) return fail(404);
        updates++;
        doc.text = body.append ? doc.text + body.text : body.text;
        doc.title = body.title ?? doc.title;
        return send(doc);
      }
      case "/api/documents.search_titles":
        return send([
          { id: "n1", title: "Lidda", url: "/doc/navis", collectionId: "col1" },
          { id: "w1", title: "Lidda", url: "/doc/lidda-abc" },
          { id: "w2", title: "Lidda la rousse", url: "/doc/autre" },
        ]);
      case "/api/attachments.create":
        return send({
          uploadUrl: "/api/files.create",
          form: { key: "cle-s3" },
          attachment: { url: `/api/attachments.redirect?id=${body.name}` },
        });
    }
    return fail(500);
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve())
  );
  const { port } = server.address() as AddressInfo;
  outline = new Outline({ url: `http://127.0.0.1:${port}`, token: "cle" });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(directory, { recursive: true });
});

const createSpace = (isAutomatic = false) =>
  new OutlineSpace({
    outline,
    dataDirectory: directory,
    isAutomatic,
    getSource: async () => source,
  });

const getDoc = (title: string) => docs.find((doc) => doc.title === title)!;

it("range les données par carte dans un espace privé", async () => {
  const space = createSpace();
  await space.sync();

  expect(collections).toHaveLength(1);
  expect(collections[0]).toMatchObject({ permission: null, sharing: false });
  const map = getDoc("Crypte");
  expect(map.parentDocumentId).toBe(getDoc("Cartes").id);
  expect(map.text).toMatch(/^!\[Crypte\]\(.*\)\n\n\*Page tenue à jour/);
  expect(map.text).toContain("## Notes\n\nPiège au nord.");
  expect(map.text).toContain("- Alatari (mort)\n- Gobelin × 2");
  expect(map.text).toContain("## Objets et décor\n\n- Porte");
  expect(getDoc("Mes notes").parentDocumentId).toBe(map.id);
  expect(getDoc("Lidda").text).toContain("**Camp :** Héros");
  expect(getDoc("Lidda").text).toContain("[Lidda](/doc/lidda-abc)");
  expect(getDoc("Lidda").text).not.toMatch(/rousse|\/doc\/navis/);
  expect(getDoc("Tokens").text).toContain("### Loup");
  expect(getDoc("Images").text).toContain("### Tour");
  expect(uploads[0]).toContain("PNG-CONTENU");
  expect(space.getMapPageId("m1")).toBe(map.id);
  expect(await space.getStatus()).toMatchObject({
    isCreated: true,
    pending: 0,
  });
});

it("recopie les changements sans toucher à « Mes notes »", async () => {
  await createSpace().sync();
  const count = docs.length;
  const uploadCount = uploads.length;
  updates = 0;
  getDoc("Mes notes").text = "Écrit par le MJ";
  source.maps[0].notes = "Le piège est désamorcé.";
  source.maps[0].title = "Crypte vide";

  // nouvel objet : l'état doit survivre à un redémarrage
  const space = createSpace();
  expect((await space.getStatus()).pending).toBe(1);
  await space.sync();
  expect(updates).toBe(1);
  expect(docs).toHaveLength(count);
  expect(uploads).toHaveLength(uploadCount);
  expect(getDoc("Crypte vide").text).toContain("désamorcé");
  expect(getDoc("Crypte vide").text).toMatch(/^!\[/);
  expect(getDoc("Mes notes").text).toBe("Écrit par le MJ");
});

it("garde la page d'une carte supprimée de Navis", async () => {
  await createSpace().sync();
  source.maps = [];
  const space = createSpace();
  expect((await space.getStatus()).pending).toBe(0);
  await space.sync();
  expect(getDoc("Crypte")).toBeDefined();
});

it("refait une page supprimée dans Outline quand la carte change", async () => {
  await createSpace().sync();
  docs = docs.filter((doc) => doc.title !== "Crypte");
  source.maps[0].notes = "Autre";
  await createSpace().sync();
  expect(getDoc("Crypte").text).toContain("Autre");
});

it("en automatique, n'appelle le wiki que s'il y a du nouveau", async () => {
  const space = createSpace(true);
  await space.syncAutomatically();
  expect(collections).toHaveLength(1);
  requests = 0;
  await space.syncAutomatically();
  expect(requests).toBe(0);
});

it("ne recrée pas seul un espace que le MJ a supprimé", async () => {
  await createSpace(true).syncAutomatically();
  collections = [];
  docs = [];
  source.maps[0].notes = "Autre";
  const space = createSpace(true);
  await space.syncAutomatically();
  await space.syncAutomatically();
  expect(collections).toHaveLength(0);
  expect(await space.getStatus()).toMatchObject({
    isAutomatic: false,
    isCreated: false,
  });

  await space.sync();
  expect(collections).toHaveLength(1);
  expect(getDoc("Crypte")).toBeDefined();
  expect((await space.getStatus()).isAutomatic).toBe(true);
});

it("reprend après une panne sans créer de doublon", async () => {
  failOn = "Lidda";
  const space = createSpace();
  await expect(space.sync()).rejects.toBeDefined();
  expect((await space.getStatus()).error).not.toBeNull();
  failOn = null;
  await space.sync();
  const titles = docs.map((doc) => doc.title);
  expect(new Set(titles).size).toBe(titles.length);
  expect(await space.getStatus()).toMatchObject({ pending: 0, error: null });
});

it("explique qu'une clé en lecture seule ne suffit pas", async () => {
  isReadOnly = true;
  const space = createSpace();
  await expect(space.sync()).rejects.toMatchObject({
    code: "ERR_OUTLINE_READ_ONLY",
  });
  expect((await space.getStatus()).isCreated).toBe(false);
});

it("laisse de côté une image absente ou d'un type inconnu", async () => {
  source.maps[0].image = { filePath: "/absente.png", name: "x" };
  source.tokens[0].image = { filePath: "/video.mp4", name: "x" };
  const space = createSpace();
  await space.sync();
  expect(getDoc("Crypte").text).toContain("Piège au nord.");
  expect((await space.getStatus()).skippedImages).toBe(2);
});

it("arrêté en pleine copie, reprend ensuite sans page en double", async () => {
  const space = createSpace();
  const syncing = space.sync();
  while (!getDoc("Crypte")) await new Promise((r) => setTimeout(r, 1));
  await space.stop();
  await syncing;
  expect(getDoc("Lidda")).toBeUndefined();

  await createSpace().sync();
  const titles = docs.map((doc) => doc.title);
  expect(new Set(titles).size).toBe(titles.length);
  expect(titles).toContain("Lidda");
});

describe("quand l'adresse du wiki change", () => {
  const url = "http://localhost";
  const moveTo = (host: string) => {
    const { port } = server.address() as AddressInfo;
    outline.configure({ url: `${host}:${port}`, token: "cle" });
  };

  it("crée l'espace dans le nouveau wiki, même sans rien de neuf", async () => {
    const space = createSpace(true);
    await space.syncAutomatically();
    expect(space.getMapPageId("m1")).not.toBeNull();
    // un autre wiki, vide
    collections = [];
    docs = [];
    moveTo(url);
    expect(await space.getStatus()).toMatchObject({ isCreated: false });
    expect(space.getMapPageId("m1")).toBeNull();
    await space.syncAutomatically();
    expect(collections).toHaveLength(1);
    expect(getDoc("Crypte")).toBeDefined();
    expect(await space.getStatus()).toMatchObject({
      isAutomatic: true,
      isCreated: true,
      pending: 0,
    });
  });

  it("garde l'espace si c'est le même wiki", async () => {
    const space = createSpace(true);
    await space.syncAutomatically();
    const count = docs.length;
    moveTo(url);
    await space.syncAutomatically();
    expect(collections).toHaveLength(1);
    expect(docs).toHaveLength(count);
    expect((await space.getStatus()).isCreated).toBe(true);
  });

  it("ne mélange pas deux wikis si l'adresse change en pleine copie", async () => {
    const space = createSpace(true);
    const syncing = space.sync();
    while (!getDoc("Crypte")) await new Promise((r) => setTimeout(r, 1));
    collections = [];
    docs = [];
    moveTo(url);
    await expect(syncing).rejects.toBeDefined();
    // la dernière demande faite à l'ancien wiki peut encore arriver ici
    expect(docs.filter(({ host }) => host?.startsWith("localhost"))).toEqual(
      []
    );
    await space.syncAutomatically();
    expect(collections).toHaveLength(1);
    expect(getDoc("Lidda")).toBeDefined();
  });
});
