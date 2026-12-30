/**
 * @jest-environment node
 */
import * as fs from "fs-extra";
import * as os from "os";
import * as path from "path";
import * as tar from "tar";
import type { Database } from "sqlite";
import { Backups, recoverInterruptedRestore } from "./backups";
import { initialize } from "./database";

let root: string;
let data: string;
let db: Database;
let cloud: { [K in "ensureDirectory" | "putFile" | "remove"]: jest.Mock };

const createBackups = (
  deps: Partial<ConstructorParameters<typeof Backups>[0]> = {}
) =>
  new Backups({
    db,
    dataDirectory: data,
    nextcloud: cloud as any,
    isAutomatic: true,
    ...deps,
  });

const addCharacter = (id: string) =>
  db.run(
    `INSERT INTO "libraryCharacters" ("id", "name", "faction", "color", "createdAt") VALUES (?, ?, 'hero', '#fff', 1)`,
    id,
    id
  );

const readNotes = () =>
  fs.readFileSync(path.join(data, "maps/m1/notes"), "utf8");

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "navis-backups-"));
  data = path.join(root, "data");
  fs.outputFileSync(path.join(data, "maps/m1/notes"), "avant");
  fs.outputFileSync(path.join(data, "files/image.png"), "PNG");
  fs.outputJsonSync(path.join(data, "settings.json"), { currentMapId: "m1" });
  fs.outputFileSync(path.join(data, "session-recordings/s/audio"), "LOURD");
  db = await initialize({ dataPath: data });
  await addCharacter("Lidda");
  cloud = {
    ensureDirectory: jest.fn(async () => undefined),
    putFile: jest.fn(async () => undefined),
    remove: jest.fn(async () => undefined),
  };
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await db.close().catch(() => undefined);
  fs.removeSync(root);
});

it("sauvegarde les données de jeu, sans l'audio, et les copie au loin", async () => {
  const backups = createBackups();
  const backup = await backups.create("manuelle");
  const entries: string[] = [];
  await tar.list({
    file: backups.getPath(backup.name),
    onReadEntry: (entry) => void entries.push(entry.path),
  });
  expect(entries).toEqual(
    expect.arrayContaining(["maps/m1/notes", "files/image.png", "db.sqlite"])
  );
  expect(entries.join()).not.toMatch(/session-recordings|backups/);
  await settle();
  expect(cloud.putFile).toHaveBeenCalledWith(
    `Sauvegardes/Navis/${backup.name}`,
    expect.any(String)
  );
  expect(backups.list()[0].isInCloud).toBe(true);
  // rien ne traîne après l'opération
  expect(
    fs.readdirSync(path.join(data, "backups")).filter((n) => n.startsWith("."))
  ).toEqual([]);
});

it("remet cartes, réglages et base, et garde l'état d'avant", async () => {
  const backups = createBackups();
  const { name } = await backups.create("manuelle");
  fs.writeFileSync(path.join(data, "maps/m1/notes"), "après");
  fs.outputFileSync(path.join(data, "maps/m2/notes"), "nouvelle");
  await addCharacter("Mialyë");

  const swap = await backups.prepareRestore(name);
  await db.close();
  await swap.apply();
  db = await initialize({ dataPath: data });
  await swap.commit();

  expect(readNotes()).toBe("avant");
  expect(fs.existsSync(path.join(data, "maps/m2"))).toBe(false);
  expect(await db.all(`SELECT "name" FROM "libraryCharacters"`)).toEqual([
    { name: "Lidda" },
  ]);
  expect(fs.existsSync(path.join(data, "session-recordings/s/audio"))).toBe(
    true
  );
  const restarted = createBackups();
  const safety = restarted.list().find((b) => b.kind === "avant-restauration")!;

  // et on peut défaire la restauration
  const undo = await restarted.prepareRestore(safety.name);
  await db.close();
  await undo.apply();
  await undo.commit();
  db = await initialize({ dataPath: data });
  expect(readNotes()).toBe("après");
  expect(await db.all(`SELECT * FROM "libraryCharacters"`)).toHaveLength(2);
});

it("retrouve les données si l'arrêt survient en pleine restauration", async () => {
  const backups = createBackups();
  const { name } = await backups.create("manuelle");
  fs.writeFileSync(path.join(data, "maps/m1/notes"), "après");
  const swap = await backups.prepareRestore(name);
  await db.close();
  await swap.apply();
  expect(readNotes()).toBe("avant");
  // pas de commit : c'est ce que fait un nouveau démarrage
  recoverInterruptedRestore(data);
  expect(readNotes()).toBe("après");
  db = await initialize({ dataPath: data });
  expect(await db.all(`SELECT * FROM "libraryCharacters"`)).toHaveLength(1);
});

it("refuse ce qui n'est pas une sauvegarde, sans rien toucher", async () => {
  const backups = createBackups();
  const fake = path.join(root, "faux.tar.gz");
  fs.writeFileSync(fake, "pas une archive");
  await expect(backups.import(fake)).rejects.toMatchObject({ status: 422 });

  // une vraie sauvegarde, dont une carte est remplacée par un lien
  const { name } = await backups.create("manuelle");
  const work = path.join(root, "piege");
  fs.mkdirSync(work);
  await tar.extract({ file: backups.getPath(name), cwd: work });
  fs.outputFileSync(path.join(root, "secret"), "SECRET");
  fs.symlinkSync(path.join(root, "secret"), path.join(work, "maps/lien"));
  fs.writeFileSync(path.join(work, "intrus"), "x");
  const trapped = path.join(root, "piege.tar.gz");
  await tar.create(
    { gzip: true, cwd: work, file: trapped },
    fs.readdirSync(work)
  );
  const imported = await backups.import(trapped);
  const swap = await backups.prepareRestore(imported.name);
  await db.close();
  await swap.apply();
  await swap.commit();
  expect(fs.existsSync(path.join(data, "maps/lien"))).toBe(false);
  expect(fs.existsSync(path.join(data, "intrus"))).toBe(false);
  expect(() => backups.getPath("../settings.json")).toThrow();
});

it("sauvegarde une fois par nuit et ne garde que les dix dernières", async () => {
  const backups = createBackups();
  await backups.create("manuelle");
  for (let day = 1; day <= 12; day++) {
    const night = new Date(2026, 0, day, 4, 10);
    expect(await backups.runAutomatic(night)).not.toBeNull();
    await settle();
    expect(
      await backups.runAutomatic(new Date(2026, 0, day, 4, 40))
    ).toBeNull();
    expect(
      await backups.runAutomatic(new Date(2026, 0, day, 20, 0))
    ).toBeNull();
  }
  const kinds = backups.list().map(({ kind }) => kind);
  expect(kinds.filter((kind) => kind === "auto")).toHaveLength(10);
  expect(kinds).toContain("manuelle");
  expect(cloud.remove).toHaveBeenCalledTimes(2);
});

it("garde la sauvegarde locale si Nextcloud échoue", async () => {
  cloud.putFile.mockRejectedValue(new Error("Nextcloud a répondu 500."));
  const backups = createBackups();
  await backups.create("manuelle");
  await settle();
  expect(backups.getStatus()).toMatchObject({
    cloudError: expect.stringContaining("500"),
    backups: [{ isInCloud: false }],
  });
});

it("n'oublie les copies envoyées que si le Nextcloud change", async () => {
  const configure = (backups: Backups, cloudKey: string | null) =>
    backups.configure({
      nextcloud: cloudKey === null ? null : (cloud as any),
      cloudDirectory: "Sauvegardes",
      cloudKey,
    });
  const first = createBackups({ cloudKey: "nuage-a" });
  await first.create("manuelle");
  await settle();
  // délié, même le temps d'un redémarrage, puis relié au même
  configure(first, null);
  const second = createBackups({ cloudKey: null, nextcloud: null });
  configure(second, "nuage-a");
  expect(second.list()[0].isInCloud).toBe(true);
  configure(second, "nuage-b");
  expect(second.list()[0].isInCloud).toBe(false);
});

it("ne reprend l'espace du wiki que si aucune autre table ne le suit", async () => {
  const state = path.join(data, "outline-space.json");
  fs.writeJsonSync(state, { version: 2, collectionId: "col1" });
  const { name } = await createBackups().create("manuelle");
  for (const isTaken of [true, false]) {
    fs.removeSync(state);
    const isSpaceTaken = jest.fn(() => isTaken);
    const swap = await createBackups({ isSpaceTaken }).prepareRestore(name);
    await db.close();
    await swap.apply();
    await swap.commit();
    db = await initialize({ dataPath: data });
    expect(isSpaceTaken).toHaveBeenCalledWith("col1");
    expect(fs.existsSync(state)).toBe(!isTaken);
  }
});
