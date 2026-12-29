import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { Maps } from "./maps";
import { createResourceTaskProcessor } from "./util";

let directory: string;
const openMaps = () =>
  new Maps({
    dataDirectory: directory,
    processTask: createResourceTaskProcessor() as any,
  });
const writeTmp = async (name: string, content: string) => {
  const file = path.join(directory, name);
  await fs.writeFile(file, content);
  return file;
};
const createMap = async (maps: Maps) =>
  maps.createMap({
    title: "Auberge",
    filePath: await writeTmp("map.png", "carte"),
    fileExtension: "png",
  });
const isSent = (maps: Maps, id: string) => maps.get(id)!.isFogSent;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-fog-"));
});
afterEach(() => fs.remove(directory));

test("retient si les joueurs ont le dernier brouillard, même après un redémarrage", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  expect(isSent(maps, id)).toBe(true);

  await maps.updateFogProgressImage(id, await writeTmp("a.png", "brouillard"));
  expect(isSent(maps, id)).toBe(false);
  expect(isSent(openMaps(), id)).toBe(false);

  await maps.updateFogLiveImage(id, await writeTmp("b.png", "brouillard"));
  expect(isSent(maps, id)).toBe(true);
  expect(isSent(openMaps(), id)).toBe(true);

  await maps.updateFogProgressImage(id, await writeTmp("c.png", "autre"));
  await maps.publishSavedFog(id);
  expect(isSent(maps, id)).toBe(true);
});

test("compare les deux images pour une carte d'avant", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  const folder = maps.getBasePath({ id });
  await maps.updateFogLiveImage(id, await writeTmp("a.png", "brouillard"));
  const forget = async () => {
    const file = path.join(folder, "settings.json");
    const { isFogSent, ...settings } = await fs.readJson(file);
    await fs.writeJson(file, settings);
  };

  await forget();
  expect(isSent(openMaps(), id)).toBe(true);

  await fs.writeFile(path.join(folder, "fog.progress.png"), "modifié");
  expect(isSent(openMaps(), id)).toBe(false);
});

test("une carte remise à zéro chez les joueurs est à jour", async () => {
  const maps = openMaps();
  const { id } = await createMap(maps);
  await maps.updateFogLiveImage(id, await writeTmp("a.png", "brouillard"));
  await maps.updateFogProgressImage(id, await writeTmp("b.png", "modifié"));
  await maps.resetToPreparation(id, true);
  expect(isSent(maps, id)).toBe(true);
  await maps.resetToPreparation(id, false);
  expect(isSent(maps, id)).toBe(false);
});
