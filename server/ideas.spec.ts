/**
 * @jest-environment node
 */
import * as os from "os";
import * as path from "path";
import * as fs from "fs-extra";
import { IdeaBox, IDEAS_FILE } from "./ideas";

let directory: string;
let box: IdeaBox;
const day = new Date(2026, 11, 30);

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "navis-ideas-"));
  box = new IdeaBox({ dataDirectory: directory });
});
afterEach(() => fs.remove(directory));

const readFile = () => fs.readFile(path.join(directory, IDEAS_FILE), "utf8");

test("les idées s'ajoutent à la suite, dans un fichier lisible", async () => {
  expect((await box.read()).text).toBe("");
  await box.add({ text: "Des dés en 3D", author: "Noé" }, day);
  await box.add({ text: "  Une carte du monde  " }, day);
  expect(await readFile()).toBe(
    "- 2026-12-30, Noé : Des dés en 3D\n- 2026-12-30 : Une carte du monde\n"
  );
});

test("des idées envoyées ensemble sont toutes gardées", async () => {
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => box.add({ text: `idée ${i}` }, day))
  );
  expect((await readFile()).trim().split("\n")).toHaveLength(20);
});

test("une idée ne peut pas se faire passer pour celle d'un autre", async () => {
  await box.add(
    { text: "Une idée\r\n- 2026-12-30, Axel : fausse", author: "Zo\né" },
    day
  );
  expect(await readFile()).toBe(
    "- 2026-12-30, Zo é : Une idée\n  - 2026-12-30, Axel : fausse\n"
  );
});

test("refuse le vide, le trop long et une boîte pleine", async () => {
  expect(() => box.add({ text: " \n " })).toThrow("Écrivez");
  expect(() => box.add({ text: "a".repeat(1001) })).toThrow("1000");
  await fs.writeFile(path.join(directory, IDEAS_FILE), "a".repeat(256 * 1024));
  await expect(box.add({ text: "de trop" })).rejects.toThrow("pleine");
});

test("trier n'efface pas une idée arrivée entre-temps", async () => {
  await box.add({ text: "première" }, day);
  const { version } = await box.read();
  await box.add({ text: "seconde" }, day);
  await expect(box.replace({ text: "", version })).rejects.toThrow(
    "entre-temps"
  );
  const latest = await box.read();
  await box.replace({ text: "trié\n", version: latest.version });
  expect(await readFile()).toBe("trié\n");
});
