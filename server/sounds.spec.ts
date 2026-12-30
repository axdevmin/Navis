import { DEFAULT_MOODS } from "./sound-moods";
import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import { Settings } from "./settings";
import { Sounds } from "./sounds";
import { parseYouTubeLink } from "./youtube-links";
import type { AudioStatus, Track, YouTubeAudioListener } from "./youtube-audio";

/** Le serveur sans YouTube : les pistes sont prêtes quand le test le dit. */
class FakeYouTube {
  statuses = new Map<string, AudioStatus>();
  tracks: Array<Track> = [{ id: "dQw4w9WgXcQ", title: "Taverne", duration: 0 }];
  prepared: Array<string> = [];
  areReady = true;
  listeners = new Set<YouTubeAudioListener>();
  listen = (listener: YouTubeAudioListener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getKept = () =>
    Array.from(this.listeners).flatMap(({ getKept }) => getKept?.() ?? []);
  listTracks = async () => this.tracks;
  getStatus = (id: string): AudioStatus =>
    this.statuses.get(id) ??
    (this.areReady ? { type: "ready" } : { type: "missing" });
  getFilePath = (id: string) => `/cache/${id}.m4a`;
  prepare = (id: string) => {
    this.prepared.push(id);
  };
  settle(id: string, status: AudioStatus) {
    this.statuses.set(id, status);
    this.listeners.forEach(({ onChange }) => onChange?.(id));
  }
}
let youTube: FakeYouTube;

let directory: string;
let now: number;
let answer: { status: number; title?: string };
let sounds: Sounds;
let settings: Settings;

const createSounds = () => {
  settings = new Settings({ dataDirectory: directory });
  return new Sounds({
    settings,
    dataDirectory: directory,
    youTube: youTube as any,
    now: () => now,
    fetch: async () => ({
      ok: answer.status === 200,
      status: answer.status,
      json: async () => ({ title: answer.title }),
    }),
  });
};

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-sounds-"));
  now = 1_000_000;
  answer = { status: 200, title: "Taverne" };
  youTube = new FakeYouTube();
  sounds = createSounds();
});
afterEach(() => {
  sounds.close();
  return fs.remove(directory);
});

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

test("un bruitage trop long s'arrête, sans toucher aux autres", () => {
  const getStopped = () =>
    sounds
      .getState()
      .effects.filter(({ isStopped }) => isStopped)
      .map(({ id }) => id);
  sounds.change({ effect: "howl" });
  sounds.change({ effect: "bell" });
  sounds.change({ effect: "howl" });
  sounds.change({ stopEffect: "howl" });
  expect(getStopped()).toEqual([1, 3]);
  // relancé, il joue de nouveau
  sounds.change({ effect: "howl" });
  expect(getStopped()).toEqual([1, 3]);
  sounds.change({ silence: true });
  expect(getStopped()).toEqual([1, 2, 3, 4]);
  sounds.change({ effect: "door" });
  sounds.change({ output: "board" });
  expect(getStopped()).toEqual([1, 2, 3, 4, 5]);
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

const TRACKS: Array<Track> = [
  { id: "aaaaaaaaaaa", title: "Route", duration: 100 },
  { id: "bbbbbbbbbbb", title: "Auberge", duration: 200 },
  { id: "ccccccccccc", title: "Donjon", duration: 300 },
];
const addPlaylist = async () => {
  youTube.tracks = TRACKS;
  const { id } = await sounds.addYouTube(
    `https://www.youtube.com/playlist?list=${LIST}`,
    "playlist"
  );
  await sounds.loadTracks(id);
  return id;
};
const getTrack = () => sounds.getPlaying()?.track?.title;

test("une playlist montre ses titres et commence à celui qu'on choisit", async () => {
  const id = await addPlaylist();
  expect(sounds.get(id)!.tracks).toEqual(TRACKS);
  sounds.change({ play: id });
  expect(getTrack()).toBe("Route");
  // le suivant est préparé d'avance
  expect(youTube.prepared).toEqual(["aaaaaaaaaaa", "bbbbbbbbbbb"]);
  sounds.change({ play: id, track: "ccccccccccc" });
  expect(getTrack()).toBe("Donjon");
});

test("le serveur enchaîne les titres et revient au premier", async () => {
  sounds.change({ play: await addPlaylist() });
  now += 99_000;
  sounds.tick();
  expect(getTrack()).toBe("Route");
  now += 1_000;
  sounds.tick();
  expect([getTrack(), sounds.getPosition()]).toEqual(["Auberge", 0]);
  sounds.change({ skip: 1 });
  sounds.change({ skip: 1 });
  expect(getTrack()).toBe("Route");
});

test("« précédent » reprend un titre entamé, ou revient en arrière", async () => {
  sounds.change({ play: await addPlaylist(), track: "bbbbbbbbbbb" });
  now += 30_000;
  sounds.change({ skip: -1 });
  expect([getTrack(), sounds.getPosition()]).toEqual(["Auberge", 0]);
  sounds.change({ skip: -1 });
  expect(getTrack()).toBe("Route");
});

test("la musique part sans attendre que le serveur ait gardé la piste", async () => {
  youTube.areReady = false;
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.change({ play: id });
  now += 20_000;
  expect(sounds.getPosition()).toBe(20);
  // l'écran qui passe de la vidéo à la piste reste au même endroit
  youTube.settle("dQw4w9WgXcQ", { type: "ready" });
  now += 3_000;
  expect(sounds.getPosition()).toBe(23);
});

test("la durée lue par la vidéo du MJ est retenue, sans changer celles connues", async () => {
  youTube.tracks = [
    { id: "aaaaaaaaaaa", title: "Route", duration: 0 },
    { id: "bbbbbbbbbbb", title: "Auberge", duration: 200 },
  ];
  const { id } = await sounds.addYouTube(
    `https://www.youtube.com/playlist?list=${LIST}`,
    "playlist"
  );
  await sounds.loadTracks(id);
  sounds.change({ play: id });
  sounds.setTrackDuration("bbbbbbbbbbb", 5);
  sounds.setTrackDuration("aaaaaaaaaaa", NaN);
  sounds.setTrackDuration("aaaaaaaaaaa", 90);
  sounds.setTrackDuration("aaaaaaaaaaa", 7);
  expect(sounds.get(id)!.tracks!.map((track) => track.duration)).toEqual([
    90, 200,
  ]);
  // le serveur sait maintenant quand passer à la suivante
  now += 90_000;
  sounds.tick();
  expect(getTrack()).toBe("Auberge");
});

test("une vidéo retirée n'arrête pas la playlist, une panne du serveur si", async () => {
  const id = await addPlaylist();
  sounds.change({ play: id });
  const fault = { type: "error", message: "x" } as const;
  youTube.settle("aaaaaaaaaaa", { ...fault, isTrackFault: true });
  await new Promise((resolve) => setImmediate(resolve));
  expect(getTrack()).toBe("Auberge");
  youTube.settle("bbbbbbbbbbb", { ...fault, isTrackFault: false });
  await new Promise((resolve) => setImmediate(resolve));
  expect(getTrack()).toBe("Auberge");
});

test("se déplacer dans un titre relance les écrans à cet endroit", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  const before = sounds.change({ play: id }).musicRevision;
  const after = sounds.change({ seek: 42 });
  now += 1_000;
  expect(sounds.getPosition()).toBe(43);
  expect(after.musicRevision).toBe(before + 1);
});

test("la piste d'une vidéo n'est donnée qu'avec le son qui la contient", async () => {
  const id = await addPlaylist();
  expect(sounds.getTrackPath(id, "aaaaaaaaaaa")).not.toBeNull();
  expect(sounds.getTrackPath(id, "dQw4w9WgXcQ")).toBeNull();
  expect(sounds.getTrackPath("inconnu", "aaaaaaaaaaa")).toBeNull();
});

test("un titre mis deux fois ne fait pas tourner la playlist en rond", async () => {
  const [a, b, c] = TRACKS;
  const id = await addPlaylist();
  youTube.tracks = [a, b, a, c];
  await sounds.refreshTracks(id);
  sounds.change({ play: id });
  const heard = [];
  for (let i = 0; i < 4; i++) {
    heard.push(getTrack());
    now += 300_000;
    sounds.tick();
  }
  expect(heard).toEqual(["Route", "Auberge", "Donjon", "Route"]);
});

test("un titre retiré pendant qu'il joue va au bout, puis on enchaîne", async () => {
  const id = await addPlaylist();
  const before = sounds.change({ play: id }).musicRevision;
  youTube.tracks = TRACKS.slice(1);
  await sounds.refreshTracks(id);
  expect(getTrack()).toBe("Route");
  expect(sounds.getState().musicRevision).toBe(before);
  // les écrans n'ont pas fini de le lire
  expect(sounds.getTrackPath(id, "aaaaaaaaaaa")).not.toBeNull();
  now += 100_000;
  sounds.tick();
  expect(getTrack()).toBe("Auberge");
  expect(sounds.getTrackPath(id, "aaaaaaaaaaa")).toBeNull();
});

test("une ambiance prête remplace les ambiances et garde la musique", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.change({ play: id, ambience: { sound: "sea", isOn: true } });
  const revision = sounds.getState().musicRevision;
  const on = sounds.change({ mood: { id: "tavern", isOn: true } });
  expect(on.ambiences).toEqual(["crowd", "fire"]);
  expect(on.music?.itemId).toBe(id);
  expect(on.musicRevision).toBe(revision);
  const off = sounds.change({ mood: { id: "tavern", isOn: false } });
  expect(off.ambiences).toEqual([]);
  expect(off.music?.itemId).toBe(id);
});

test("garder ce qui joue, le relancer, puis supprimer sa musique", async () => {
  expect(() => sounds.saveMood({ name: "Vide" })).toThrow("Rien ne joue");
  const { id } = await sounds.addYouTube(VIDEO, "video");
  sounds.change({ play: id, ambience: { sound: "rain", isOn: true } });
  expect(() => sounds.saveMood({ name: "  " })).toThrow("nom");
  const mood = sounds.saveMood({ name: " Adieux " });
  expect(mood).toMatchObject({
    name: "Adieux",
    musicId: id,
    ambiences: ["rain"],
  });
  sounds.change({ silence: true });
  const again = sounds.change({ mood: { id: mood.id, isOn: true } });
  expect(again.music).toMatchObject({ itemId: id, isPlaying: true });
  // en pause, elle reprend où elle en était
  now += 20_000;
  sounds.change({ isPlaying: false });
  now += 50_000;
  sounds.change({ mood: { id: mood.id, isOn: true } });
  expect(sounds.getPosition()).toBe(20);
  // renommer ne change pas son contenu
  sounds.change({ silence: true });
  expect(sounds.saveMood({ id: mood.id, name: "Départ" })).toEqual({
    ...mood,
    name: "Départ",
  });
  await sounds.delete(id);
  expect(sounds.listMoods().find((it) => it.id === mood.id)).toMatchObject({
    musicId: null,
    ambiences: ["rain"],
  });
  sounds.deleteMood(mood.id);
  sounds.deleteMood("tavern");
  expect(sounds.listMoods()).toHaveLength(DEFAULT_MOODS.length - 1);
});

test("le volume d'une ambiance suit la séance, l'ambiance prête et l'oubli", async () => {
  const getVolume = (sound: string) => sounds.getState().ambienceVolumes[sound];
  sounds.change({ ambience: { sound: "rain", isOn: true } });
  sounds.change({ ambienceVolume: { sound: "rain", volume: 0.3 } });
  expect(getVolume("rain")).toBe(0.3);
  // le curseur parle encore après l'arrêt : le son ne repart pas
  sounds.change({ ambience: { sound: "rain", isOn: false } });
  const after = sounds.change({
    ambienceVolume: { sound: "rain", volume: 0.9 },
  });
  expect(after.ambiences).toEqual([]);
  expect(getVolume("rain")).toBe(0.3);
  // baissé à zéro puis relancé : c'est pour l'entendre
  sounds.change({ ambience: { sound: "wind", isOn: true } });
  sounds.change({ ambienceVolume: { sound: "wind", volume: 0 } });
  sounds.change({ ambience: { sound: "wind", isOn: false } });
  sounds.change({ ambience: { sound: "wind", isOn: true } });
  expect(getVolume("wind")).toBeUndefined();
  sounds.change({ ambience: { sound: "wind", isOn: false } });
  // relancé, il retrouve son volume ; hors bornes, il est ramené dedans
  sounds.change({ ambience: { sound: "rain", isOn: true } });
  sounds.change({ ambience: { sound: "sea", isOn: true } });
  sounds.change({ ambienceVolume: { sound: "sea", volume: 7 } });
  const mood = sounds.saveMood({ name: "Rivage" });
  expect(mood.volumes).toEqual({ rain: 0.3, sea: 1 });
  // l'ambiance prête revient telle qu'elle a été gardée
  sounds.change({ ambienceVolume: { sound: "rain", volume: 0.8 } });
  sounds.change({ mood: { id: mood.id, isOn: true } });
  expect(getVolume("rain")).toBe(0.3);
  // renommée, elle garde ses volumes
  expect(sounds.saveMood({ id: mood.id, name: "Côte" }).volumes).toEqual(
    mood.volumes
  );
  // sans volume gardé, le volume habituel
  sounds.change({ ambience: { sound: "crowd", isOn: true } });
  sounds.change({ ambienceVolume: { sound: "crowd", volume: 0.1 } });
  sounds.change({ mood: { id: "tavern", isOn: true } });
  expect(getVolume("crowd")).toBeUndefined();
});

test("un son retiré de Navis est remplacé dans ce que le MJ avait gardé", () => {
  const settings = new Settings({ dataDirectory: directory });
  settings.set("soundMoods", [
    {
      id: "peur",
      name: "Peur",
      musicId: null,
      ambiences: ["racing-heart", "heartbeat", "rumble", "rain", "chains"],
      volumes: { "racing-heart": 0.9, heartbeat: 0.4, rumble: 0.2, chains: 1 },
    },
    // il n'en resterait rien : elle disparaît
    { id: "pas", name: "Pas", musicId: null, ambiences: ["footsteps"] },
  ]);
  settings.set("soundState", {
    ...sounds.getState(),
    ambiences: ["next-room"],
    ambienceVolumes: { "next-room": 0.3 },
    changedAt: now,
  });
  sounds.close();
  sounds = createSounds();
  expect(sounds.listMoods()).toEqual([
    {
      id: "peur",
      name: "Peur",
      musicId: null,
      ambiences: ["heartbeat", "dread", "rain"],
      // le volume choisi pour le cœur l'emporte sur celui du son retiré
      volumes: { heartbeat: 0.4, dread: 0.2 },
    },
  ]);
  expect(sounds.getState()).toMatchObject({
    ambiences: ["conversation"],
    ambienceVolumes: { conversation: 0.3 },
  });
});

/** Ce que fait le serveur quand le MJ projette une autre carte. */
const project = (mapId: string | null) => {
  const previousMapId = settings.get("currentMapId");
  settings.set("currentMapId", mapId);
  sounds.followMap(mapId, previousMapId);
};
const press = (sound: string, isOn = true) =>
  sounds.change({ ambience: { sound, isOn } });
const heard = () => sounds.getState().ambiences;

test("chaque carte retrouve ses ambiances et leurs volumes, la musique continue", async () => {
  const { id } = await sounds.addYouTube(VIDEO, "video");
  project("taverne");
  press("tavern");
  press("fire");
  sounds.change({ ambienceVolume: { sound: "fire", volume: 0.2 } });
  sounds.change({ play: id });

  project("foret");
  expect(heard()).toEqual([]);
  expect(sounds.getState().music?.itemId).toBe(id);
  press("fire");
  sounds.change({ ambienceVolume: { sound: "fire", volume: 0.9 } });

  project("taverne");
  expect(heard()).toEqual(["tavern", "fire"]);
  expect(sounds.getState().ambienceVolumes["fire"]).toBe(0.2);
  project("foret");
  expect(heard()).toEqual(["fire"]);
  expect(sounds.getState().ambienceVolumes["fire"]).toBe(0.9);

  // arrêtées une à une, elles ne reviennent pas
  press("fire", false);
  project("taverne");
  project("foret");
  expect(heard()).toEqual([]);
});

test("projeter de nouveau la même carte ne touche pas au son", () => {
  project("taverne");
  press("tavern");
  sounds.change({ silence: true });
  project("taverne");
  expect(heard()).toEqual([]);
});

test("une ambiance lancée avant de projeter est pour la première carte", () => {
  press("rain");
  project("foret");
  expect(heard()).toEqual(["rain"]);
  // carte retirée : la table se tait, puis la carte la retrouve
  project(null);
  expect(heard()).toEqual([]);
  project("foret");
  expect(heard()).toEqual(["rain"]);
  // une carte qui a les siennes les joue, quoi qu'on ait lancé entre-temps
  project(null);
  press("wind");
  project("foret");
  expect(heard()).toEqual(["rain"]);
});

test("« Tout arrêter » n'efface pas les ambiances de la carte, ni la nuit", () => {
  project("foret");
  press("rain");
  sounds.change({ silence: true });
  expect(heard()).toEqual([]);
  expect(sounds.getMapAmbience("foret")?.ambiences).toEqual(["rain"]);
  sounds.change({ resumeMap: true });
  expect(heard()).toEqual(["rain"]);

  now += 24 * 60 * 60 * 1000;
  expect(heard()).toEqual([]);
  // le MJ touche à autre chose d'abord
  sounds.change({ isDucking: false });
  project("taverne");
  project("foret");
  expect(heard()).toEqual(["rain"]);
});

test("ce qui tournait avant la mise à jour revient à sa carte", () => {
  press("rain");
  settings.set("currentMapId", "foret");
  project("taverne");
  expect(heard()).toEqual([]);
  project("foret");
  expect(heard()).toEqual(["rain"]);
});

test("un son supprimé ne revient pas avec la carte", async () => {
  const { id } = await addFile("ambience");
  project("foret");
  press(id);
  project("taverne");
  await sounds.delete(id);
  project("foret");
  expect(heard()).toEqual([]);
});
