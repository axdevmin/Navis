import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as RT from "fp-ts/lib/ReaderTask";
import {
  Maps,
  NO_HIT_POINTS,
  applyHitPoints,
  getCombatWithHitPoints,
  getPlayerCombat,
  getPlayerTokens,
  getTokens,
} from "./maps";
import { Settings } from "./settings";
import * as lib from "./map-lib";

let directory: string;
let maps: Maps;

const participant = (name: string, faction: any, extra = {}) => ({
  name,
  faction,
  initiative: 10,
  color: "red",
  imageUrl: null,
  tokenId: null,
  isVisibleForPlayers: true,
  ...extra,
});

const createMap = async () => {
  const filePath = path.join(directory, "image.png");
  await fs.writeFile(filePath, "x");
  return maps.createMap({ title: "Carte", filePath, fileExtension: "png" });
};

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-hp-"));
  maps = new Maps({
    dataDirectory: directory,
    processTask: async (_, process) => (await process()) as any,
  });
});
afterEach(() => fs.remove(directory));

test("fixer un maximum met en pleine forme, le retirer arrête le suivi", () => {
  expect(applyHitPoints(NO_HIT_POINTS, { hpMax: 30 })).toEqual({
    hp: 30,
    hpMax: 30,
  });
  expect(applyHitPoints({ hp: 12, hpMax: 30 }, { hp: -4 }).hp).toBe(0);
  expect(applyHitPoints({ hp: 12, hpMax: 30 }, { hp: 99 }).hp).toBe(30);
  expect(applyHitPoints({ hp: 12, hpMax: 30 }, { hpMax: null })).toEqual(
    NO_HIT_POINTS
  );
  expect(applyHitPoints({ hp: 12, hpMax: 30 }, { hp: 12, hpMax: 0 })).toEqual(
    NO_HIT_POINTS
  );
  expect(applyHitPoints(NO_HIT_POINTS, { hp: 5 })).toEqual(NO_HIT_POINTS);
});

test("à zéro le token et son participant tombent, soigné ils se relèvent", async () => {
  const map = await createMap();
  const { tokens } = await maps.addTokens(map.id, [
    { label: "Orc", hpMax: 15 },
  ]);
  const tokenId = tokens[0].id;
  await maps.combatStart(map.id, [participant("Orc", "enemy", { tokenId })]);
  const id = map.combat.participants[0].id;

  await maps.combatUpdateParticipant(map.id, id, { hp: 0 });
  expect(map.tokens[0]).toMatchObject({ hp: 0, hpMax: 15, isAlive: false });
  expect(map.combat.participants[0].isDown).toBe(true);

  await maps.updateToken(map.id, tokenId, { hp: 4 });
  expect(map.tokens[0].isAlive).toBe(true);
  expect(map.combat.participants[0].isDown).toBe(false);
});

test("les ennemis à terre sont passés, pas les héros", async () => {
  const map = await createMap();
  await maps.combatStart(map.id, [
    participant("Lysa", "hero"),
    participant("Orc", "enemy"),
    participant("Borin", "hero"),
  ]);
  const [lysa, orc, borin] = map.combat.participants.map((p) => p.id);
  await maps.combatUpdateParticipant(map.id, orc, { isDown: true });
  await maps.combatUpdateParticipant(map.id, borin, { isDown: true });
  await maps.combatNextTurn(map.id);
  expect(map.combat.currentParticipantId).toBe(borin);
  await maps.combatNextTurn(map.id);
  expect(map.combat).toMatchObject({ currentParticipantId: lysa, round: 2 });
  await maps.combatPreviousTurn(map.id);
  expect(map.combat).toMatchObject({ currentParticipantId: borin, round: 1 });
  // deux appuis simultanés ne passent qu'un tour
  await maps.combatNextTurn(map.id, borin);
  await maps.combatNextTurn(map.id, borin);
  expect(map.combat.currentParticipantId).toBe(lysa);
});

test("une initiative saisie replace dans l'ordre", async () => {
  const map = await createMap();
  await maps.combatStart(map.id, [
    participant("A", "hero", { initiative: 15 }),
    participant("B", "hero", { initiative: 10 }),
  ]);
  await maps.combatUpdateParticipant(map.id, map.combat.participants[1].id, {
    initiative: 20,
  });
  expect(map.combat.participants.map((p) => p.name)).toEqual(["B", "A"]);
});

const context = (role: string, characterName: string | null = null): any => ({
  maps,
  session: { id: "u", role },
  user: { get: () => ({ id: "u", name: "Zoé", characterName }) },
  liveQueryStore: { invalidate: () => undefined },
  sounds: { followMap: () => undefined },
  settings: new Settings({ dataDirectory: directory }),
});

test("seul celui dont c'est le tour peut passer la main", async () => {
  const map = await createMap();
  await maps.combatStart(map.id, [
    participant("Élya", "hero"),
    participant("Dragon", "enemy"),
  ]);
  const end = (name: string) =>
    RT.run(lib.combatEndMyTurn({ mapId: map.id }), context("user", name));
  await expect(end("Borin")).rejects.toThrow("votre tour");
  await end("elya");
  expect(map.combat.participants[1].id).toBe(map.combat.currentParticipantId);
  // se faire passer pour le dragon ne donne pas la main
  await expect(end("Dragon")).rejects.toThrow("votre tour");
});

test("les joueurs ne reçoivent les PV ennemis que si le MJ les montre", async () => {
  const map = await createMap();
  const { tokens } = await maps.addTokens(map.id, [
    {
      label: "Lysa",
      hpMax: 20,
      tokenType: "character",
      isVisibleForPlayers: true,
    },
    {
      label: "Orc",
      hpMax: 15,
      tokenType: "creature",
      isVisibleForPlayers: true,
    },
  ]);
  await maps.combatStart(map.id, [
    participant("Lysa", "hero", { tokenId: tokens[0].id }),
    participant("Orc", "enemy", { tokenId: tokens[1].id }),
  ]);
  const read = () => [
    getPlayerTokens(map).map((token) => token.hp),
    getPlayerCombat(map).participants.map((participant) => participant.hp),
  ];
  expect(read()).toEqual([
    [20, null],
    [20, null],
  ]);
  // le MJ, lui, voit tout
  expect(
    getCombatWithHitPoints(map).participants.map(
      (participant) => participant.hp
    )
  ).toEqual([20, 15]);
  await maps.updateToken(map.id, tokens[1].id, { showHpToPlayers: true });
  expect(read()).toEqual([
    [20, 15],
    [20, 15],
  ]);
  // montré depuis le combat : le token suit
  await maps.combatUpdateParticipant(map.id, map.combat.participants[1].id, {
    showHpToPlayers: false,
  });
  expect(read()[0]).toEqual([20, null]);
});

test("le MJ peut cacher les PV d'un héros, et les remontrer", async () => {
  const map = await createMap();
  const { tokens } = await maps.addTokens(map.id, [
    {
      label: "Lysa",
      hpMax: 20,
      tokenType: "character",
      isVisibleForPlayers: true,
    },
  ]);
  const tokenId = tokens[0].id;
  const read = () => [
    getTokens(map)[0].showHpToPlayers,
    getPlayerTokens(map)[0].hp,
    ...getPlayerCombat(map).participants.map((participant) => participant.hp),
  ];
  expect(read()).toEqual([true, 20]);
  await maps.updateToken(map.id, tokenId, { showHpToPlayers: false });
  expect(read()).toEqual([false, null]);

  // le combat reprend ce choix, et le change aussi
  await maps.combatStart(map.id, [
    participant("Lysa", "hero", { tokenId }),
    participant("Borin", "hero", { hpMax: 9 }),
  ]);
  const [lysa, borin] = map.combat.participants.map(({ id }) => id);
  expect(read()).toEqual([false, null, null, 9]);
  await maps.combatUpdateParticipant(map.id, lysa, { hp: 12 });
  await maps.combatUpdateParticipant(map.id, borin, { showHpToPlayers: false });
  expect(read()).toEqual([false, null, null, null]);
  await maps.combatUpdateParticipant(map.id, lysa, { showHpToPlayers: true });
  expect(read()).toEqual([true, 12, 12, null]);

  // remis comme d'habitude, il ne se dévoile pas en changeant de camp
  await maps.combatUpdateParticipant(map.id, lysa, { faction: "enemy" });
  expect(read()).toEqual([false, null, null, null]);
});

test("un token copié garde ce que les joueurs voient de ses PV", async () => {
  const map = await createMap();
  const add = async (tokenType: "character" | "creature", shown: boolean) => {
    const { tokens } = await maps.addTokens(map.id, [
      { label: "X", tokenType, showHpToPlayers: shown },
    ]);
    return getTokens(map).find(({ id }) => id === tokens[0].id);
  };
  for (const type of ["character", "creature"] as const) {
    for (const shown of [true, false]) {
      expect((await add(type, shown)).showHpToPlayers).toBe(shown);
    }
  }
});

test("les PV déjà montrés le restent, ceux des héros aussi", async () => {
  const map = await createMap();
  await maps.addTokens(map.id, [
    { label: "Lysa", hpMax: 20, tokenType: "character" },
    { label: "Orc", hpMax: 15, tokenType: "creature" },
    { label: "Ogre", hpMax: 40, tokenType: "creature" },
  ]);
  await maps.combatStart(map.id, [
    participant("Piège", "enemy", { hpMax: 5 }),
    participant("Borin", "hero", { hpMax: 9 }),
  ]);
  // comme l'enregistraient les versions d'avant
  const file = path.join(maps.getBasePath(map), "settings.json");
  const stored = await fs.readJson(file);
  const toFormer = ({ isHpShown, ...rest }: any) => ({
    ...rest,
    showHpToPlayers: ["Ogre", "Piège"].includes(rest.label ?? rest.name),
  });
  stored.tokens = stored.tokens.map(toFormer);
  stored.combat.participants = stored.combat.participants.map(toFormer);
  await fs.writeJson(file, stored);

  const reloaded = new Maps({
    dataDirectory: directory,
    processTask: async (_, process) => (await process()) as any,
  }).get(map.id)!;
  expect(
    getTokens(reloaded).map(({ label, showHpToPlayers }) => [
      label,
      showHpToPlayers,
    ])
  ).toEqual([
    ["Lysa", true],
    ["Orc", false],
    ["Ogre", true],
  ]);
  expect(
    getPlayerCombat(reloaded).participants.map(({ name, hp }) => [name, hp])
  ).toEqual([
    ["Piège", 5],
    ["Borin", 9],
  ]);
});

test("le tour d'un participant caché n'est pas dévoilé", async () => {
  const map = await createMap();
  await maps.combatStart(map.id, [
    participant("Assassin", "enemy", { isVisibleForPlayers: false }),
    participant("Lysa", "hero"),
  ]);
  expect(getPlayerCombat(map).currentParticipantId).toBeNull();
  expect(getPlayerCombat(map).participants).toHaveLength(1);
});

test("un personnage engagé comme ennemi garde ses PV secrets", async () => {
  const map = await createMap();
  const { tokens } = await maps.addTokens(map.id, [
    {
      label: "Traître",
      hpMax: 20,
      tokenType: "character",
      isVisibleForPlayers: true,
    },
  ]);
  expect(getPlayerTokens(map)[0].hp).toBe(20);
  await maps.combatStart(map.id, [
    participant("Traître", "enemy", { tokenId: tokens[0].id }),
  ]);
  expect(getPlayerTokens(map)[0].hp).toBeNull();
});

test("les scènes de séance gardent leur ordre et leurs cartes existantes", async () => {
  const a = await createMap();
  const b = await createMap();
  const ctx = context("admin");
  const scenes = await RT.run(
    lib.updateSessionScenes({ mapIds: [b.id, "inconnue", a.id, b.id] }),
    ctx
  );
  expect(scenes.map((map) => map.id)).toEqual([b.id, a.id]);
  await expect(
    RT.run(lib.getSessionScenes(), context("user"))
  ).rejects.toThrow();
});

test("lancer une carte montre le brouillard enregistré, jamais un ancien", async () => {
  const map = await createMap();
  const folder = maps.getBasePath(map);
  const saveFog = async (content: string) => {
    const file = path.join(directory, "fog.png");
    await fs.writeFile(file, content);
    await maps.updateFogProgressImage(map.id, file);
  };
  await saveFog("ancien");
  await RT.run(lib.launchMap({ mapId: map.id }), context("admin"));
  await saveFog("nouveau");
  const ctx = context("admin");
  await RT.run(lib.launchMap({ mapId: map.id }), ctx);
  expect(await fs.readFile(path.join(folder, "fog.live.png"), "utf8")).toBe(
    "nouveau"
  );
  expect(await fs.readFile(path.join(folder, "fog.progress.png"), "utf8")).toBe(
    "nouveau"
  );
  expect(ctx.settings.get("currentMapId")).toBe(map.id);
  await expect(
    RT.run(lib.launchMap({ mapId: map.id }), context("user"))
  ).rejects.toThrow();
});

test("un personnage du combat et son token se relient par leur nom", async () => {
  const map = await createMap();
  const token = (label: string) =>
    map.tokens.find((token) => token.label === label);
  const fighter = (name: string) =>
    map.combat.participants.find((participant) => participant.name === name)!;
  await maps.addTokens(map.id, [
    { label: "Élya", hpMax: 30 },
    { label: "Garde" },
    { label: "Garde" },
  ]);
  await maps.updateToken(map.id, token("Élya").id, { conditions: ["burning"] });

  // au lancement, puis en cours de combat, puis token posé après coup
  await maps.combatStart(map.id, [participant("elya", "hero")]);
  expect(fighter("elya").tokenId).toBe(token("Élya").id);
  expect(token("Élya")).toMatchObject({ hpMax: 30, conditions: ["burning"] });

  await maps.combatAddParticipant(map.id, participant("Garde", "enemy"));
  // deux tokens portent ce nom : impossible de choisir
  expect(fighter("Garde").tokenId).toBeNull();

  await maps.combatAddParticipant(map.id, participant("Ogre", "enemy"));
  await maps.combatUpdateParticipant(map.id, fighter("Ogre").id, {
    hpMax: 50,
    hp: 12,
    conditions: ["frozen"],
  });
  await maps.addTokens(map.id, [{ label: "Ogre" }]);
  expect(fighter("Ogre").tokenId).toBe(token("Ogre").id);
  expect(token("Ogre")).toMatchObject({
    hp: 12,
    hpMax: 50,
    conditions: ["frozen"],
  });

  // token retiré : le combat garde ses états, un nouveau token les reprend
  await maps.updateToken(map.id, token("Ogre").id, {
    conditions: ["frozen", "blinded"],
    hp: 0,
  });
  await maps.removeTokensById(map.id, new Set([token("Ogre").id]));
  expect(fighter("Ogre")).toMatchObject({
    tokenId: null,
    hp: 0,
    isDown: true,
    conditions: ["frozen", "blinded"],
  });
  await maps.addTokens(map.id, [{ label: "Ogre" }]);
  expect(token("Ogre")).toMatchObject({
    hp: 0,
    hpMax: 50,
    isAlive: false,
    conditions: ["frozen", "blinded"],
  });
});

test("quatre gobelins engagés, puis posés : chacun retrouve le sien", async () => {
  const map = await createMap();
  await maps.combatStart(map.id, [participant("Élya", "hero")]);
  await maps.combatAddParticipant(map.id, participant("Gobelin", "enemy"), 4);
  await maps.addTokens(map.id, [{ label: "Gobelin", copies: 4 }]);
  const labels = map.combat.participants
    .filter(({ faction }) => faction === "enemy")
    .map(({ name, tokenId }) => [
      name,
      map.tokens.find((token) => token.id === tokenId)?.label,
    ]);
  expect(labels).toEqual(
    [1, 2, 3, 4].map((i) => Array(2).fill(`Gobelin ${i}`))
  );
});

test("un token supprimé puis rendu garde ses PV, ses états et sa vision", async () => {
  const map = await createMap();
  const details = {
    label: "Orc",
    x: 12,
    y: 34,
    hp: 4,
    hpMax: 15,
    isAlive: true,
    conditions: ["poisoned"],
    lightType: "torch",
    lightRadius: 6,
    visionRadius: 3,
    visionMemory: false,
  };
  const { tokens } = await maps.addTokens(map.id, [details]);
  expect(tokens[0]).toMatchObject(details);
  expect(
    (await maps.addTokens(map.id, [{ label: "Neuf" }])).tokens[0]
  ).toMatchObject({
    conditions: [],
    visionRadius: 0,
    visionMemory: true,
    isHpShown: null,
    ...NO_HIT_POINTS,
  });
});
