import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as RT from "fp-ts/lib/ReaderTask";
import * as lib from "./map-lib";
import { listMapFolders, selectMaps, toMapFolder } from "./map-folders";
import { Maps } from "./maps";
import { createResourceTaskProcessor } from "./util";

const map = (title: string, folder: string | null = null) => ({
  title,
  folder,
});
const maps = [
  map("Salle 10", "Donjon"),
  map("Salle 2", "Donjon"),
  map("Écurie", "Auberge"),
  map("Forêt"),
];
const titles = (filter: Partial<Parameters<typeof selectMaps>[1]>) =>
  selectMaps(maps, { titleNeedle: null, folder: null, ...filter }).map(
    (it) => it.title
  );

test("trie les cartes par nom, les nombres dans l'ordre", () => {
  expect(titles({})).toEqual(["Écurie", "Forêt", "Salle 2", "Salle 10"]);
});

test("filtre par dossier, sans dossier, et par nom dans un dossier", () => {
  expect(titles({ folder: "Donjon" })).toEqual(["Salle 2", "Salle 10"]);
  expect(titles({ folder: "" })).toEqual(["Forêt"]);
  expect(titles({ folder: "Donjon", titleNeedle: "10" })).toEqual(["Salle 10"]);
});

test("un nom proche rejoint le dossier existant", () => {
  const folders = listMapFolders(maps);
  expect(folders).toEqual(["Auberge", "Donjon"]);
  expect(toMapFolder("  donjon ", folders)).toBe("Donjon");
  expect(toMapFolder("Mer  du Nord", folders)).toBe("Mer du Nord");
  expect(toMapFolder("   ", folders)).toBeNull();
  expect(toMapFolder("x".repeat(80), folders)).toHaveLength(60);
});

describe("enregistrement", () => {
  let directory: string;
  const createMaps = () =>
    new Maps({
      dataDirectory: directory,
      processTask: createResourceTaskProcessor() as any,
    });
  const context = (store: Maps, role = "admin") =>
    ({
      session: { id: "moi", role },
      maps: store,
      liveQueryStore: { invalidate: () => undefined },
    } as any);

  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-folders-"));
  });
  afterEach(() => fs.remove(directory));

  test("le dossier survit à un redémarrage, et un joueur n'y touche pas", async () => {
    const store = createMaps();
    const filePath = path.join(directory, "image.png");
    await fs.writeFile(filePath, "x");
    const { id } = await store.createMap({
      title: "Crypte",
      filePath,
      fileExtension: "png",
    });
    const move = (folder: string, role?: string) =>
      RT.run(lib.mapUpdateFolder({ mapId: id, folder }), context(store, role));
    await move("Donjon");
    await expect(move("Autre", "user")).rejects.toThrow();
    expect(createMaps().get(id)?.folder).toBe("Donjon");
    await move("");
    expect(createMaps().get(id)?.folder).toBeNull();
  });
});
