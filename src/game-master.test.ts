import {
  nameGameMaster,
  ofGameMaster,
  startWithGameMaster,
  toGameMaster,
} from "./game-master";
import { setCurrentTable, TableInfo } from "./table";

const sit = (gameMaster: string) =>
  setCurrentTable({ gameMaster } as TableInfo);

test("le MJ d'une table qui n'a pas donné son nom", () => {
  sit("");
  expect([nameGameMaster(), ofGameMaster(), toGameMaster()]).toEqual([
    "le MJ",
    "du MJ",
    "au MJ",
  ]);
  expect(startWithGameMaster({ withRole: true })).toBe("Le MJ");
});

test("son nom, avec son rôle là où il pourrait être un personnage", () => {
  sit("Marie");
  expect([nameGameMaster(), ofGameMaster(), toGameMaster()]).toEqual([
    "Marie (MJ)",
    "de Marie (MJ)",
    "à Marie (MJ)",
  ]);
  expect(startWithGameMaster({ withRole: true })).toBe("Marie (MJ)");
  expect(startWithGameMaster({ withRole: false })).toBe("Marie");
});

test.each(["Axel", "Élya", "œdipe"])("devant %s, « de » s'élide", (name) => {
  expect(ofGameMaster(name)).toBe(`d'${name} (MJ)`);
});
