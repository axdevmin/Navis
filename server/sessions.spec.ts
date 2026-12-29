import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as RT from "fp-ts/lib/ReaderTask";
import * as lib from "./map-lib";
import { Maps, getPlayerCombat, isWaitingInitiative } from "./maps";
import { Settings } from "./settings";
import {
  closeCurrentSession,
  getCurrentSession,
  updateCurrentSession,
} from "./sessions";
import { createResourceTaskProcessor } from "./util";

let directory: string;
let maps: Maps;
let settings: Settings;

const createMaps = () =>
  new Maps({
    dataDirectory: directory,
    // la vraie file d'attente : une tâche qui en attend une autre se bloque
    processTask: createResourceTaskProcessor() as any,
  });

const createMap = async (title: string) => {
  const filePath = path.join(directory, "image.png");
  await fs.writeFile(filePath, "x");
  return maps.createMap({ title, filePath, fileExtension: "png" });
};

const saveFog = async (mapId: string, content: string) => {
  const file = path.join(directory, "fog.png");
  await fs.writeFile(file, content);
  await maps.updateFogProgressImage(mapId, file);
};

const readFog = (mapId: string, name: string) =>
  fs.readFile(path.join(maps.getBasePath({ id: mapId }), name), "utf8");

const context = (characterName: string | null = null) =>
  ({
    session: { id: "moi", role: characterName === null ? "admin" : "user" },
    user: { get: () => ({ characterName }) },
    maps,
    settings,
    liveQueryStore: { invalidate: () => undefined },
    sounds: { followMap: () => undefined },
  } as any);

const launch = (mapId: string) => RT.run(lib.launchMap({ mapId }), context());

const hero = { label: "Élya", tokenType: "character" as const };
const heroOf = (mapId: string) =>
  maps.get(mapId)!.tokens.find((token) => /lya/i.test(token.label));

const participant = (name: string, faction: any, extra = {}) => ({
  name,
  faction,
  color: "red",
  imageUrl: null,
  tokenId: null,
  isVisibleForPlayers: true,
  ...extra,
});

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-session-"));
  maps = createMaps();
  settings = new Settings({ dataDirectory: directory });
});
afterEach(() => fs.remove(directory));

test("une carte jouée revient à sa préparation, sans guérir les héros", async () => {
  const map = await createMap("Ferme");
  await maps.updateMapSettings(map.id, {
    description: "Le piège est à gauche",
  });
  await maps.addTokens(map.id, [
    { ...hero, hpMax: 30 },
    { label: "Ogre", tokenType: "creature", hpMax: 50 },
  ]);
  await saveFog(map.id, "préparé");
  await launch(map.id);
  expect(map.preparedAt).not.toBeNull();

  const [elya, ogre] = map.tokens;
  await maps.updateToken(map.id, ogre.id, { hp: 0 });
  await maps.updateToken(map.id, elya.id, { hp: 12, x: 400 });
  await maps.updateMapSettings(map.id, { description: "Ils ont fui" });
  await saveFog(map.id, "exploré");

  await RT.run(lib.mapResetToPreparation({ mapId: map.id }), context());
  expect(map.description).toBe("Le piège est à gauche");
  expect(map.tokens.find((t) => t.label === "Ogre")).toMatchObject({
    hp: 50,
    isAlive: true,
  });
  expect(heroOf(map.id)).toMatchObject({ hp: 12, x: 0 });
  // elle est chez les joueurs : ils reçoivent aussi le brouillard d'avant
  expect(await readFog(map.id, "fog.live.png")).toBe("préparé");
  expect(await readFog(map.id, "fog.progress.png")).toBe("préparé");
  expect(map.resetRevision).toBe(1);
});

test("remise à zéro hors projection, la suite de la préparation compte", async () => {
  const map = await createMap("Ferme");
  await launch(map.id);
  settings.set("currentMapId", null);
  await RT.run(lib.mapResetToPreparation({ mapId: map.id }), context());
  await maps.updateMapSettings(map.id, { description: "ajout" });
  await launch(map.id);
  await maps.updateMapSettings(map.id, { description: "jouée" });
  await RT.run(lib.mapResetToPreparation({ mapId: map.id }), context());
  expect(map.description).toBe("ajout");
});

test("une carte jouée avant cette version n'invente pas de préparation", async () => {
  const map = await createMap("Ferme");
  await saveFog(map.id, "exploré");
  await maps.updateMapSettings(map.id, { fogLivePath: "fog.live.png" });
  await launch(map.id);
  expect(map.preparedAt).toBeNull();
  await expect(
    RT.run(lib.mapResetToPreparation({ mapId: map.id }), context())
  ).rejects.toThrow("préparation");
  await RT.run(lib.mapSavePreparation({ mapId: map.id }), context());
  expect(map.preparedAt).not.toBeNull();
});

test("les blessures d'un héros le suivent d'une carte à l'autre", async () => {
  const a = await createMap("A");
  const b = await createMap("B");
  await maps.addTokens(a.id, [{ ...hero, hpMax: 30 }]);
  await maps.addTokens(b.id, [{ ...hero, label: "elya" }]);
  await maps.updateToken(a.id, heroOf(a.id).id, {
    hp: 0,
    conditions: ["poisoned"],
  });
  expect(heroOf(b.id)).toMatchObject({
    hp: 0,
    hpMax: 30,
    isAlive: false,
    conditions: ["poisoned"],
  });

  // un token posé plus tard, et après un redémarrage
  maps = createMaps();
  const c = await createMap("C");
  await maps.addTokens(c.id, [hero]);
  expect(heroOf(c.id)).toMatchObject({ hp: 0, hpMax: 30 });

  await RT.run(lib.restHeroes({ mapId: c.id }), context());
  for (const map of [a, b, c]) {
    expect(heroOf(map.id)).toMatchObject({
      hp: 30,
      isAlive: true,
      conditions: [],
    });
  }
});

test("les blessures notées avant cette version partent de la carte en cours", async () => {
  const a = await createMap("A");
  const b = await createMap("B");
  await maps.addTokens(a.id, [{ ...hero, hp: 7, hpMax: 30 }]);
  await maps.addTokens(b.id, [{ ...hero, hp: 30, hpMax: 30 }]);
  settings.set("currentMapId", a.id);
  await launch(b.id);
  expect(heroOf(b.id).hp).toBe(7);
});

test("deux tokens du même nom ne sont pas pris pour un héros", async () => {
  const a = await createMap("A");
  const b = await createMap("B");
  const guard = { label: "Garde", tokenType: "character" as const, hpMax: 10 };
  await maps.addTokens(a.id, [guard, guard]);
  await maps.addTokens(b.id, [guard]);
  await maps.updateToken(a.id, a.tokens[0].id, { hp: 1 });
  expect(b.tokens[0].hp).toBe(10);
});

test("la séance terminée garde ses cartes, ses notes et ses enregistrements", async () => {
  const played = await createMap("Ferme");
  const skipped = await createMap("Donjon");
  const improvised = await createMap("Auberge");
  settings.set("sessionSceneIds", [played.id, skipped.id]);
  updateCurrentSession(settings, { notes: "Le duc ment" });
  const { createdAt } = getCurrentSession(settings);
  await launch(played.id);
  await launch(improvised.id);

  const past = closeCurrentSession(
    { settings, maps },
    {
      title: " Le duc ",
      recordings: [
        { id: "ancien", createdAt: createdAt - 1 },
        { id: "ce soir", createdAt: createdAt + 1 },
      ],
    }
  );
  expect(past).toMatchObject({
    title: "Le duc",
    notes: "Le duc ment",
    recordingIds: ["ce soir"],
  });
  expect(past.scenes.map((s) => [s.title, s.isPlayed])).toEqual([
    ["Ferme", true],
    ["Donjon", false],
    ["Auberge", true],
  ]);
  const reloaded = new Settings({ dataDirectory: directory });
  expect(reloaded.get("pastSessions")).toHaveLength(1);
  expect(reloaded.get("sessionSceneIds")).toEqual([]);
  expect(getCurrentSession(reloaded)).toMatchObject({
    notes: "",
    playedMapIds: [],
  });
});

test("le combat attend l'initiative des joueurs, puis commence", async () => {
  const map = await createMap("A");
  await RT.run(
    lib.combatStart({
      mapId: map.id,
      participants: [
        participant("Élya", "hero"),
        participant("Bran", "hero"),
        participant("Gobelin 1", "enemy", {
          group: "g",
          isVisibleForPlayers: false,
        }),
        participant("Gobelin 2", "enemy", { group: "g" }),
      ],
      waitForHeroes: true,
    }),
    context()
  );
  expect(map.combat.currentParticipantId).toBeNull();
  expect(getPlayerCombat(map).isWaitingInitiative).toBe(true);
  await maps.combatNextTurn(map.id);
  expect(map.combat.currentParticipantId).toBeNull();

  await RT.run(
    lib.combatSetMyInitiative({ mapId: map.id, initiative: 25 }),
    context("elya")
  );
  await expect(
    RT.run(
      lib.combatSetMyInitiative({ mapId: map.id, initiative: 3 }),
      context("elya")
    )
  ).rejects.toThrow("attendue");
  expect(isWaitingInitiative(map.combat)).toBe(true);
  await RT.run(lib.combatFinishInitiative({ mapId: map.id }), context());
  expect(isWaitingInitiative(map.combat)).toBe(false);
  expect(map.combat.participants[0].name).toBe("Élya");
  expect(map.combat.currentParticipantId).toBe(map.combat.participants[0].id);

  // le premier gobelin est caché : les joueurs voient jouer l'autre
  const [hidden, visible] = map.combat.participants.filter((p) => p.groupId);
  while (map.combat.currentParticipantId !== hidden.id) {
    await maps.combatNextTurn(map.id);
  }
  expect(getPlayerCombat(map).currentParticipantId).toBe(visible.id);
});

test("un état à durée limitée tombe, et revient si l'on recule", async () => {
  const map = await createMap("A");
  await maps.addTokens(map.id, [{ ...hero, hpMax: 30 }]);
  const token = heroOf(map.id);
  await maps.combatStart(map.id, [
    participant("Élya", "hero", { initiative: 20, tokenId: token.id }),
    participant("Ogre", "enemy", { initiative: 5 }),
  ] as any);
  const [elya] = map.combat.participants;
  await maps.updateToken(map.id, token.id, { conditions: ["poisoned"] });
  await maps.combatSetConditionTimer(map.id, elya.id, "poisoned", 2);
  const timers = () => map.combat.participants[0].conditionTimers;

  await maps.combatNextTurn(map.id);
  expect(timers()).toEqual([{ conditionId: "poisoned", remaining: 1 }]);
  await maps.combatNextTurn(map.id);
  await maps.combatNextTurn(map.id);
  expect(heroOf(map.id).conditions).toEqual([]);
  expect(map.combat.expirations).toMatchObject([
    { name: "Élya", conditionId: "poisoned" },
  ]);
  expect(getPlayerCombat(map).expirations).toEqual([]);

  await maps.combatPreviousTurn(map.id);
  expect(heroOf(map.id).conditions).toEqual(["poisoned"]);
  expect(timers()).toEqual([{ conditionId: "poisoned", remaining: 1 }]);

  // retiré à la main : sa durée disparaît avec lui
  await maps.updateToken(map.id, token.id, { conditions: [] });
  expect(timers()).toEqual([]);
});

test("les points de vie saisis au lancement vont sur le token", async () => {
  const map = await createMap("A");
  await maps.addTokens(map.id, [{ label: "Ogre", tokenType: "creature" }]);
  await maps.combatStart(map.id, [
    participant("Ogre", "enemy", {
      initiative: 5,
      tokenId: map.tokens[0].id,
      hp: 40,
      hpMax: 40,
    }),
  ] as any);
  expect(map.tokens[0]).toMatchObject({ hp: 40, hpMax: 40 });
});

test("plusieurs exemplaires d'un coup, sur la carte et dans le combat", async () => {
  const map = await createMap("A");
  await maps.addTokens(map.id, [
    { label: "Gobelin", tokenType: "creature", x: 100, y: 100, copies: 3 },
  ]);
  expect(map.tokens.map((t) => t.label)).toEqual([
    "Gobelin 1",
    "Gobelin 2",
    "Gobelin 3",
  ]);
  expect(new Set(map.tokens.map((t) => `${t.x},${t.y}`)).size).toBe(3);

  await maps.combatStart(map.id, [
    participant("Ogre", "enemy", { initiative: 12 }),
  ] as any);
  await maps.combatAddParticipant(
    map.id,
    participant("Loup", "enemy", { initiative: 5, hpMax: 11 }) as any,
    2
  );
  expect(map.combat.participants.map((p) => p.name)).toEqual([
    "Ogre",
    "Loup 1",
    "Loup 2",
  ]);
  const [, wolf] = map.combat.participants;
  await maps.combatUpdateParticipant(map.id, wolf.id, { initiative: 20 });
  expect(map.combat.participants.map((p) => p.initiative)).toEqual([
    20, 20, 12,
  ]);
  await maps.combatUpdateParticipant(map.id, wolf.id, { leaveGroup: true });
  await maps.combatNextTurn(map.id);
  await maps.combatNextTurn(map.id);
  expect(map.combat.currentParticipantId).toBe(map.combat.participants[1].id);
});
