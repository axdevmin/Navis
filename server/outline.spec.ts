/**
 * @jest-environment node
 */
import * as http from "http";
import { AddressInfo } from "net";
import { Outline } from "./outline";

const IMAGE = "11111111-2222-3333-4444-555555555555";
const SVG = "11111111-2222-3333-4444-666666666666";

const STORY_IMAGE = "99999999-2222-3333-4444-555555555555";

const session = (n: number, title = "Resumes") => ({
  id: `resume-${n}`,
  title,
  parentDocumentId: `seance-${n}`,
  createdAt: `2026-12-0${n}T10:00:00.000Z`,
});

let server: http.Server;
let storage: http.Server;
let calls: Array<{ url: string; token?: string }>;
let storageTokens: Array<string | undefined>;
let url: string;
let stories: unknown[] | null;

const listen = (server: http.Server) =>
  new Promise<string>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
    )
  );

beforeEach(async () => {
  calls = [];
  storageTokens = [];
  stories = [];
  storage = http.createServer((req, res) => {
    storageTokens.push(req.headers.authorization);
    const isSvg = req.url!.includes(SVG);
    res.setHeader("Content-Type", isSvg ? "image/svg+xml" : "image/png");
    res.end("image");
  });
  const storageUrl = await listen(storage);
  server = http.createServer(async (req, res) => {
    calls.push({ url: req.url!, token: req.headers.authorization });
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const send = (data: unknown) => res.end(JSON.stringify({ data }));
    if (req.headers.authorization !== "Bearer cle") {
      res.statusCode = 401;
      return res.end("{}");
    }
    if (req.url!.startsWith("/api/attachments.redirect")) {
      res.statusCode = 302;
      res.setHeader("Location", `${storageUrl}/${req.url!.split("id=")[1]}`);
      return res.end();
    }
    switch (req.url) {
      case "/api/documents.search_titles":
        if (body.query === "Recit d'aventure") {
          if (stories === null) {
            res.statusCode = 500;
            return res.end();
          }
          return send(stories);
        }
        return send([session(1), session(3), session(2, "Resumes bis")]);
      case "/api/documents.list":
        if (body.parentDocumentId !== "seance-1") return send([]);
        return send([
          { ...session(1), text: "" },
          {
            id: "banque",
            title: "Artworks",
            text: [SVG, IMAGE]
              .map((id) => `![a](/api/attachments.redirect?id=${id})`)
              .join(" "),
          },
          {
            id: "recit",
            title: "Recit d'aventure",
            text: `![](/api/attachments.redirect?id=${STORY_IMAGE})`,
          },
        ]);
      case "/api/collections.list":
        return send([
          { id: "autre", name: "Lieux" },
          { id: "perso", name: "Personnages" },
        ]);
      case "/api/collections.documents":
        return send([
          {
            id: "dossier",
            title: "Antagonistes",
            children: [
              { id: "p1", title: "Alatari (mort)", children: [] },
              { id: "p2", title: "Roi Kroll", children: [] },
            ],
          },
          { id: "p3", title: "Mortimer", children: [] },
        ]);
      case "/api/documents.search":
        return send([
          {
            document: {
              ...session(1),
              text: `![](/api/attachments.redirect?id=${IMAGE}) ![Carte](/api/attachments.redirect?id=${IMAGE} "=9x9")`,
            },
            context: `le <b>${body.query}</b> attaque`,
          },
        ]);
      case "/api/documents.info":
        if (body.id === "absente") {
          res.statusCode = 404;
          return res.end("{}");
        }
        return send({
          ...session(1),
          id: body.id,
          url: "/doc/resume-abc123",
          title: body.id.replace("seance-", "Session "),
          text: `![Carte](/api/attachments.redirect?id=${IMAGE} "=100x20")\n\nTexte`,
        });
    }
    res.statusCode = 500;
    res.end();
  });
  url = await listen(server);
});

afterEach(async () => {
  await Promise.all(
    [server, storage].map((s) => new Promise((resolve) => s.close(resolve)))
  );
});

const readImagePath = async (outline: Outline) => {
  const { markdown } = await outline.getDocument("page");
  const [, id, signature] = /\/outline\/images\/([^?]+)\?s=(\w+)/.exec(
    markdown
  )!;
  return { markdown, id, signature };
};

it("propose les derniers résumés, avec le nom de leur séance", async () => {
  const results = await new Outline({ url, token: "cle" }).search("  ");
  expect(results.map((r) => r.parentTitle)).toEqual(["Session 3", "Session 1"]);
});

it("donne les liens vers Outline même sans clé", async () => {
  const outline = new Outline({ url: "https://wiki.test/", token: null });
  expect(outline.address).toBe("https://wiki.test");
  expect(outline.isConfigured).toBe(false);
  expect(new Outline(null).address).toBeNull();
  const page = await new Outline({ url, token: "cle" }).getDocument("page");
  expect(page.url).toBe(`${url}/doc/resume-abc123`);
});

it("range les personnages par camp, sans prendre les dossiers", async () => {
  const outline = new Outline({ url, token: "cle" });
  const characters = await outline.getCharacters();
  expect(
    characters.map((c) => [c.name, c.isAlive, c.faction, c.group])
  ).toEqual([
    ["Alatari", false, "enemy", "Antagonistes"],
    ["Roi Kroll", true, "enemy", "Antagonistes"],
    ["Mortimer", true, "neutral", "Personnages"],
  ]);
});

it("cherche dans les pages et nettoie l'extrait", async () => {
  const outline = new Outline({ url, token: "cle" });
  const [result] = await outline.search("dragon");
  expect(result).toMatchObject({
    id: "resume-1",
    parentTitle: "Session 1",
    excerpt: "le dragon attaque",
    // celle de la page, puis celles de la séance, sans répétition
    imageCount: 3,
  });
  expect(result.images.map(({ src }) => src.split("?")[0])).toEqual(
    [IMAGE, STORY_IMAGE, SVG].map((id) => `/outline/images/${id}`)
  );
});

it("rattache au résumé les images de sa séance, le récit d'abord", async () => {
  const outline = new Outline({ url, token: "cle" });
  const [first, second] = (await outline.search("")).reverse();
  expect(first.imageCount).toBe(3);
  expect(first.images.map(({ title }) => title)).toEqual([
    "Recit d'aventure",
    "a",
    "a",
  ]);
  expect(first.images[0].src).toContain(STORY_IMAGE);
  expect(second.imageCount).toBe(0);
});

describe("souvenirs de l'écran d'attente", () => {
  const story = (date: string, createdAt: string, text?: string) => ({
    id: `recit-${date}`,
    title: "Recit d'aventure",
    // la page parente s'appelle « Session <date> » (voir documents.info)
    parentDocumentId: `seance-${date}`,
    createdAt: `${createdAt}T10:00:00.000Z`,
    text,
  });
  const image = (id: string) =>
    `![](/api/attachments.redirect?id=${id} "=9x9")`;

  it("réunit les scènes de tous les récits, avec leur date", async () => {
    stories = [
      story(
        "du 14/11/2026",
        "2026-11-15",
        [
          `Une image avant toute scène ${image(SVG)}`,
          "### **Dans les ténèbres du labyrinthe**",
          `Il fait noir. ${image(STORY_IMAGE)}`,
          "### L'énigme du miroir",
          `${image(IMAGE)} ${image(STORY_IMAGE)}`,
        ].join("\n\n")
      ),
      story("du 02/05/2026", "2026-08-11", `## Le réveil\n${image(IMAGE)}`),
      // pas encore illustré
      story("du 16/12/2026", "2026-12-16", "### Les murmures\n\nTexte"),
      // on ne saurait pas dire de quelle séance il s'agit
      story("sans date", "2026-12-17", `### Une scène\n${image(IMAGE)}`),
      // pas un récit : ce que le MJ prépare reste chez lui
      { ...story("du 20/12/2026", "2026-12-20", image(SVG)), title: "Images" },
    ];
    const memories = await new Outline({ url, token: "cle" }).getMemories();
    expect(
      memories.map(({ src, title, date }) => [
        src.split(/[/?]/)[3],
        title,
        date,
      ])
    ).toEqual([
      [STORY_IMAGE, "Dans les ténèbres du labyrinthe", "2026-11-14"],
      [IMAGE, "L'énigme du miroir", "2026-11-14"],
      [IMAGE, "Le réveil", "2026-05-02"],
    ]);
  });

  it("lit la page quand la recherche n'en donne pas le texte", async () => {
    stories = [story("du 14/11/2026", "2026-11-15")];
    const memories = await new Outline({ url, token: "cle" }).getMemories();
    expect(memories).toMatchObject([{ title: "Carte", date: "2026-11-14" }]);
  });

  it("ne relit pas le wiki à chaque écran, mais réessaie après une panne", async () => {
    const outline = new Outline({ url, token: "cle" });
    stories = null;
    await expect(outline.getMemories()).rejects.toMatchObject({ status: 502 });
    stories = [];
    await expect(outline.getMemories()).resolves.toEqual([]);
    const count = calls.length;
    await Promise.all([outline.getMemories(), outline.getMemories()]);
    expect(calls).toHaveLength(count);
  });
});

it("signe l'adresse des images et refuse toute autre adresse", async () => {
  const outline = new Outline({ url, token: "cle" });
  const { markdown, id, signature } = await readImagePath(outline);
  expect(markdown).not.toContain("attachments.redirect");
  expect(id).toBe(IMAGE);

  const { type, stream } = await outline.getImage(id, signature);
  stream.resume();
  expect(type).toBe("image/png");
  // le stockage externe ne reçoit pas la clé d'Outline
  expect(storageTokens).toEqual([undefined]);

  await expect(outline.getImage(id, "")).rejects.toMatchObject({ status: 404 });
  await expect(outline.getImage(SVG, signature)).rejects.toMatchObject({
    status: 404,
  });
});

it("explique les pannes sans jamais montrer la clé", async () => {
  await expect(
    new Outline({ url, token: "fausse" }).search("dragon")
  ).rejects.toMatchObject({ status: 502, code: "ERR_OUTLINE_FORBIDDEN" });
  await expect(
    new Outline({ url: "http://127.0.0.1:1", token: "cle" }).search("dragon")
  ).rejects.toMatchObject({ status: 502, code: "ERR_OUTLINE_UNREACHABLE" });
  await expect(
    new Outline({ url, token: "cle" }).getDocument("absente")
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    new Outline({ url, token: "cle" }).getDocument("../secret")
  ).rejects.toMatchObject({ status: 422 });
  await expect(new Outline(null).search("dragon")).rejects.toMatchObject({
    status: 503,
  });
});
