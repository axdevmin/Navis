import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as RT from "fp-ts/lib/ReaderTask";
import * as lib from "./map-lib";
import { MapEffect, MAX_MAP_EFFECTS, prepareEffects } from "./map-effects";
import { Maps } from "./maps";
import { TokenBubbles } from "./token-bubbles";
import { createResourceTaskProcessor } from "./util";

const fire: MapEffect = {
  id: "a",
  type: "fire",
  x: 10,
  y: 20,
  radius: 30,
  intensity: 0.5,
  color: "#ff0000",
  isVisibleForPlayers: true,
};

test("écarte ce qu'un écran ne saurait pas dessiner, borne le reste", () => {
  expect(prepareEffects(undefined)).toEqual([]);
  expect(
    prepareEffects([
      fire,
      null,
      { ...fire, type: "tornade" },
      { ...fire, radius: 0 },
      { ...fire, x: "10" },
      { ...fire, id: "b", intensity: 9, color: "rouge" },
    ])
  ).toEqual([fire, { ...fire, id: "b", intensity: 1, color: "#a970ff" }]);
  expect(prepareEffects(Array(90).fill(fire))).toHaveLength(MAX_MAP_EFFECTS);
});

describe("avec la carte", () => {
  let directory: string;
  const createMaps = () =>
    new Maps({
      dataDirectory: directory,
      processTask: createResourceTaskProcessor() as any,
    });
  beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-effects-"));
  });
  afterEach(() => fs.remove(directory));

  test("survivent à un redémarrage et reviennent avec la préparation", async () => {
    const maps = createMaps();
    const filePath = path.join(directory, "image.png");
    await fs.writeFile(filePath, "x");
    const { id } = await maps.createMap({
      title: "Forge",
      filePath,
      fileExtension: "png",
    });
    const update = (effects: Array<MapEffect>, role = "admin") =>
      RT.run(lib.mapUpdateEffects({ mapId: id, effects }), {
        session: { id: "moi", role },
        maps,
        liveQueryStore: { invalidate: () => undefined },
      } as any);
    await update([fire]);
    await expect(update([], "user")).rejects.toThrow();
    expect(createMaps().get(id)?.effects).toEqual([fire]);

    await maps.savePreparation(id);
    await update([fire, { ...fire, id: "en jeu" }]);
    await maps.resetToPreparation(id, false);
    expect(maps.get(id)?.effects).toEqual([fire]);
  });
});

describe("bulles", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("une par token, retirée à l'heure", () => {
    const bubbles = new TokenBubbles();
    bubbles.onChange = jest.fn();
    const say = (text: string, seconds: number, tokenId = "t") =>
      bubbles.say({ mapId: "m", tokenId, text, seconds });
    const texts = () => bubbles.list("m").map(({ text }) => text);
    say(" Halte ! ", 5);
    say("Qui va là ?", 10);
    expect(texts()).toEqual(["Qui va là ?"]);
    expect(bubbles.list("autre")).toEqual([]);
    // l'échéance de la première ne coupe pas la seconde
    jest.advanceTimersByTime(6000);
    expect(texts()).toEqual(["Qui va là ?"]);
    jest.advanceTimersByTime(5000);
    expect(texts()).toEqual([]);
    expect(bubbles.onChange).toHaveBeenCalledTimes(3);

    say("Toujours là", 0);
    jest.advanceTimersByTime(3_600_000);
    expect(texts()).toEqual(["Toujours là"]);
    say("", 5);
    expect(texts()).toEqual([]);
  });
});
