import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { Settings } from "./settings";
import { Sounds } from "./sounds";
import { parseYouTubeLink } from "./youtube-links";

let directory: string;
let now: number;
let answer: { status: number; title?: string };
let sounds: Sounds;

const createSounds = () =>
  new Sounds({
    settings: new Settings({ dataDirectory: directory }),
    dataDirectory: directory,
    now: () => now,
    fetch: async () => ({
      ok: answer.status === 200,
      status: answer.status,
      json: async () => ({ title: answer.title }),
    }),
  });

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-sounds-"));
  now = 1_000_000;
  answer = { status: 200, title: "Taverne" };
  sounds = createSounds();
});
afterEach(() => fs.remove(directory));

const VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const LIST = "PLabcdefghijklmnop";

const addFile = (usage: string) =>
  sounds.addFile({
    title: "Son",
    extension: "MP3",
    usage,
    content: Buffer.from("x"),
  });

test.each([
  [VIDEO, "dQw4w9WgXcQ", null],
  ["youtu.be/dQw4w9WgXcQ?t=12", "dQw4w9WgXcQ", null],
  [`${VIDEO}&list=${LIST}`, "dQw4w9WgXcQ", LIST],
  [`https://music.youtube.com/playlist?list=${LIST}`, null, LIST],
  ["https://www.youtube.com/live/dQw4w9WgXcQ", "dQw4w9WgXcQ", null],
  // un « mix » n'existe que pour celui qui l'écoute
  [`${VIDEO}&list=RDdQw4w9WgXcQ`, "dQw4w9WgXcQ", null],
])("lit %s", (link, videoId, playlistId) => {
  expect(parseYouTubeLink(link)).toEqual({ videoId, playlistId });
});

test.each([
  "",
  "taverne",
  "https://example.com/watch?v=dQw4w9WgXcQ",
  "https://youtube.com.example.com/watch?v=dQw4w9WgXcQ",
  "https://www.youtube.com/@chaine",
])("refuse « %s »", (link) => {
  expect(parseYouTubeLink(link)).toBeNull();
});

test("un lien garde son titre, et n'est ajouté qu'une fois", async () => {
  const item = await sounds.addYouTube(VIDEO, "playlist");
  expect(item).toMatchObject({ kind: "video", title: "Taverne" });
  expect((await sounds.addYouTube(VIDEO, "playlist")).id).toBe(item.id);
  expect(sounds.list()).toHaveLength(1);
});

test("une vidéo que YouTube interdit ailleurs est refusée tout de suite", async () => {
  answer = { status: 401 };
  await expect(sounds.addYouTube(VIDEO, "video")).rejects.toThrow("auteur");
  expect(sounds.list()).toEqual([]);
});

test("YouTube injoignable : le son est ajouté sans titre", async () => {
  answer = { status: 500 };
  const item = await sounds.addYouTube(VIDEO, "video");
  expect(item.title).toBe("Vidéo YouTube");
});

test("la position suit le temps, et s'arrête avec la pause", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.change({ play: id });
  now += 30_000;
  expect(sounds.getPosition()).toBe(30);
  sounds.change({ isPlaying: false });
  now += 60_000;
  expect(sounds.getPosition()).toBe(30);
  sounds.change({ isPlaying: true });
  now += 5_000;
  expect(sounds.getPosition()).toBe(35);
  // reprendre deux fois ne fait pas sauter la musique
  sounds.change({ isPlaying: true });
  expect(sounds.getPosition()).toBe(35);
});

test("changer d'écran garde la musique, en la faisant reprendre là-bas", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  const before = sounds.change({ play: id }).musicRevision;
  const after = sounds.change({ output: "board" });
  expect(after.music?.itemId).toBe(id);
  expect(after.musicRevision).toBe(before + 1);
});

test("ambiances cumulées, effets numérotés, silence général", () => {
  sounds.change({ ambience: { sound: "fire", isOn: true } });
  sounds.change({ ambience: { sound: "sea", isOn: true } });
  sounds.change({ ambience: { sound: "fire", isOn: true } });
  sounds.change({ isWeatherOn: true, effect: "bell" });
  const state = sounds.change({ effect: "bell" });
  expect(state.ambiences).toEqual(["sea", "fire"]);
  expect(state.effects.map(({ id }) => id)).toEqual([1, 2]);
  expect(sounds.change({ silence: true })).toMatchObject({
    ambiences: [],
    isWeatherOn: false,
    music: null,
  });
});

test("les volumes sont bornés et retenus après un redémarrage", () => {
  sounds.change({ channel: { name: "music", volume: 4 } });
  sounds.change({ channel: { name: "weather", isMuted: true } });
  const { mixer } = createSounds().getState();
  expect(mixer.music.volume).toBe(1);
  expect(mixer.weather).toEqual({ volume: 0.5, isMuted: true });
});

test("un fichier supprimé se tait et disparaît du disque", async () => {
  const { id } = await addFile("ambience");
  const filePath = sounds.getFilePath(id)!;
  sounds.change({ ambience: { sound: id, isOn: true } });
  await sounds.delete(id);
  expect(sounds.getState().ambiences).toEqual([]);
  expect(await fs.pathExists(filePath)).toBe(false);
});

test("un effet ne peut pas être lancé comme musique, ni un fichier inconnu", async () => {
  const { id } = await addFile("effect");
  expect(() => sounds.change({ play: id })).toThrow();
  expect(() =>
    sounds.change({ effect: "00000000-0000-0000-0000-000000000000" })
  ).toThrow();
  await expect(
    sounds.addFile({
      title: "x",
      extension: "html",
      usage: "music",
      content: Buffer.from("x"),
    })
  ).rejects.toThrow();
});

test("lier un son à une carte, puis le délier", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.update(id, { map: { id: "m1", isLinked: true }, isFavorite: true });
  expect(sounds.get(id)).toMatchObject({ mapIds: ["m1"], isFavorite: true });
  sounds.update(id, { map: { id: "m1", isLinked: false } });
  expect(sounds.get(id)!.mapIds).toEqual([]);
});

test("le lendemain, Navis se rouvre en silence mais garde les volumes", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.change({ play: id, isWeatherOn: true });
  sounds.change({ channel: { name: "music", volume: 0.3 } });
  now += 7 * 3600_000;
  expect(sounds.getState().music).not.toBeNull();
  now += 2 * 3600_000;
  const state = sounds.getState();
  expect([state.music, state.isWeatherOn]).toEqual([null, false]);
  expect(state.mixer.music.volume).toBe(0.3);
});

test("supprimer un effet ne fait pas redescendre leur numéro", async () => {
  const { id } = await addFile("effect");
  sounds.change({ effect: "bell" });
  sounds.change({ effect: id });
  await sounds.delete(id);
  // un écran qui a joué le n° 2 ignorerait un nouveau n° 2
  const { effects } = sounds.change({ effect: "door" });
  expect(effects.map((effect) => effect.id)).toEqual([1, 3]);
});
