import * as os from "os";
import * as path from "path";
import * as fs from "fs-extra";
import { initialize } from "./database";
import { FileStorage } from "./file-storage";

const setup = async (titles: Array<string>) => {
  const dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-"));
  const db = await initialize({
    dataPath: dataDirectory,
    databasePath: ":memory:",
  });
  const storage = new FileStorage({ dataDirectory, db });
  const items: Array<{ id: string }> = [];
  for (const fileName of titles) {
    const filePath = path.join(dataDirectory, "upload");
    await fs.writeFile(filePath, "x");
    const item = await storage.store({
      fileName,
      filePath,
      fileExtension: "png",
    });
    items.push(item!);
  }
  return { storage, items };
};

const titlesOf = (result: { list: Array<{ title: string }> }) =>
  result.list.map((item) => item.title).sort();

test("cherche sans tenir compte des accents ni des majuscules", async () => {
  const { storage } = await setup(["Épée.png", "100% or.png", "Forêt.png"]);
  expect(titlesOf(await storage.list({ search: "epee" }))).toEqual([
    "Épée.png",
  ]);
  expect(titlesOf(await storage.list({ search: "%" }))).toEqual([
    "100% or.png",
  ]);
});

test("range une image dans un dossier, puis l'en sort", async () => {
  const { storage, items } = await setup(["a.png", "b.png"]);
  await storage.updateById(items[0].id, { folder: "  Lieux " });

  const all = await storage.list();
  expect(titlesOf(all)).toEqual(["a.png", "b.png"]);
  expect(all.folders).toEqual(["Lieux"]);
  expect(titlesOf(await storage.list({ folder: "Lieux" }))).toEqual(["a.png"]);

  // renommer ne touche pas au dossier
  await storage.updateById(items[0].id, { title: "c.png" });
  expect(titlesOf(await storage.list({ folder: "Lieux" }))).toEqual(["c.png"]);

  await storage.updateById(items[0].id, { folder: "" });
  expect((await storage.list()).folders).toEqual([]);
});

test("pagine par 20 à l'intérieur d'une recherche", async () => {
  const { storage } = await setup([
    ...Array.from({ length: 23 }, (_, index) => `carte ${index}.png`),
    "autre.png",
  ]);
  expect((await storage.list({ search: "carte" })).list).toHaveLength(20);
  expect(
    (await storage.list({ search: "carte", offset: 20 })).list
  ).toHaveLength(3);
});
