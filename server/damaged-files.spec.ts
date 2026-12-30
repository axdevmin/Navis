import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { Maps } from "./maps";
import { Settings } from "./settings";
import { createResourceTaskProcessor } from "./util";
import { replaceFile, writeFileSafely } from "./write-file";

let directory: string;
let logged: jest.SpyInstance;
const openMaps = () =>
  new Maps({
    dataDirectory: directory,
    processTask: createResourceTaskProcessor() as any,
  });
const openSettings = () => new Settings({ dataDirectory: directory });
const createMap = async (maps: Maps, title = "Auberge") => {
  const filePath = path.join(directory, "envoi.png");
  await fs.writeFile(filePath, "carte");
  return maps.createMap({ title, filePath, fileExtension: "png" });
};
const settingsOf = (id: string) =>
  path.join(directory, "maps", id, "settings.json");

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-damaged-"));
  logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  logged.mockRestore();
  return fs.remove(directory);
});

test("des réglages illisibles sont mis de côté, jamais écrasés", () => {
  const file = path.join(directory, "settings.json");
  openSettings().set("currentMapId", "carte");
  const half = fs.readFileSync(file, "utf8").slice(0, 60);
  fs.writeFileSync(file, half);

  const settings = openSettings();
  expect(settings.get("currentMapId")).toBeNull();
  settings.set("currentMapId", "autre");

  const kept = fs
    .readdirSync(directory)
    .filter((name) => name.includes("illisible"));
  expect(kept).toHaveLength(1);
  expect(fs.readFileSync(path.join(directory, kept[0]), "utf8")).toBe(half);
  expect(openSettings().get("currentMapId")).toBe("autre");
});

test.each(["", "null", "[", '"texte"'])(
  "des réglages réduits à « %s » n'empêchent pas la table d'ouvrir",
  (content) => {
    fs.writeFileSync(path.join(directory, "settings.json"), content);
    expect(openSettings().get("pastSessions")).toEqual([]);
  }
);

test("une carte abîmée est laissée de côté, les autres s'ouvrent", async () => {
  const maps = openMaps();
  const ids = [];
  for (const title of ["a", "b", "c", "d", "saine"]) {
    ids.push((await createMap(maps, title)).id);
  }
  const saved = await fs.readJson(settingsOf(ids[1]));
  await fs.writeFile(settingsOf(ids[0]), '{ "id": "tronq');
  await fs.writeJson(settingsOf(ids[1]), { ...saved, tokens: { a: 1 } });
  await fs.writeFile(settingsOf(ids[2]), "null");
  await fs.writeFile(settingsOf(ids[3]), "{}");

  const titles = openMaps()
    .getAll()
    .map(({ title }) => title)
    .sort();
  // des tokens illisibles ne font pas perdre la carte
  expect(titles).toEqual(["b", "saine"]);
  expect(await fs.readFile(settingsOf(ids[0]), "utf8")).toBe('{ "id": "tronq');
});

test("un token abîmé est réparé à l'ouverture", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  await maps.addTokens(id, [{ x: 10, y: 20, label: "Élya" }]);
  const saved = await fs.readJson(settingsOf(id));
  await fs.writeJson(settingsOf(id), {
    ...saved,
    tokens: [
      null,
      { ...saved.tokens[0], x: "abc", y: null, radius: null, rotation: "a" },
    ],
  });
  expect(openMaps().get(id)!.tokens).toEqual([
    expect.objectContaining({ x: 0, y: 0, radius: 25, rotation: 0 }),
  ]);
});

test("une position qui n'est pas un nombre ne change rien", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  await maps.addTokens(id, [{ x: 10, y: 20 }]);
  const [token] = maps.get(id)!.tokens;
  for (const value of ["abc", null, NaN, Infinity, {}, [1], true]) {
    await maps.updateToken(id, token.id, {
      x: value,
      y: value,
      radius: value,
      rotation: value,
    } as any);
  }
  expect(maps.get(id)!.tokens[0]).toMatchObject({ x: 10, y: 20 });
  await maps.updateToken(id, token.id, { x: 1e300, y: -5.5 });
  expect(maps.get(id)!.tokens[0]).toMatchObject({ x: 1e6, y: -5.5 });
});

test("une écriture interrompue laisse l'ancien fichier entier", async () => {
  const file = path.join(directory, "a.json");
  await writeFileSafely(file, "ancien");
  // coupée avant le renommage : il ne reste que la copie d'à côté
  await fs.writeFile(`${file}.tmp`, "nouv");
  expect(await fs.readFile(file, "utf8")).toBe("ancien");
  await writeFileSafely(file, "nouveau");
  expect(await fs.readFile(file, "utf8")).toBe("nouveau");
  expect(await fs.pathExists(`${file}.tmp`)).toBe(false);
});

test("un envoi prend la place du fichier sans qu'il manque jamais", async () => {
  const from = path.join(directory, "envoi.png");
  const to = path.join(directory, "fog.png");
  await fs.writeFile(to, "ancien");
  await fs.writeFile(from, "nouveau");
  let isMissing = false;
  const watcher = setInterval(() => {
    isMissing = isMissing || !fs.existsSync(to);
  }, 0);
  await replaceFile(from, to);
  clearInterval(watcher);
  expect(isMissing).toBe(false);
  expect(await fs.readFile(to, "utf8")).toBe("nouveau");
  expect(await fs.pathExists(from)).toBe(false);
});

test("changer l'image d'une carte retire l'ancienne", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  const filePath = path.join(directory, "autre.webp");
  await fs.writeFile(filePath, "nouvelle");
  await maps.updateMapImage(id, { filePath, fileExtension: "webp" });
  const folder = path.join(directory, "maps", id);
  expect(await fs.readFile(path.join(folder, "map.webp"), "utf8")).toBe(
    "nouvelle"
  );
  expect(await fs.pathExists(path.join(folder, "map.png"))).toBe(false);
});

test("une grille sans taille de case est retirée : la dessiner ne finirait jamais", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  const saved = await fs.readJson(settingsOf(id));
  const grid = { color: "red", offsetX: 3, offsetY: 4 };
  const load = async (sizes: object) => {
    await fs.writeJson(settingsOf(id), {
      ...saved,
      grid: { ...grid, ...sizes },
    });
    return openMaps().get(id)!.grid;
  };
  expect(await load({ columnWidth: 0, columnHeight: 50 })).toBeNull();
  expect(await load({ columnWidth: 50, columnHeight: -8 })).toBeNull();
  expect(await load({ columnWidth: 50, columnHeight: 49.5 })).toEqual({
    ...grid,
    columnWidth: 50,
    columnHeight: 49.5,
  });
});
