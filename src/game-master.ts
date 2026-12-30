import { getCurrentTable } from "./table";

const getName = () => getCurrentTable()?.gameMaster ?? "";

/** « Axel (MJ) », ou « le MJ » d'une table qui n'a pas donné son nom. */
export const nameGameMaster = (name = getName()) =>
  name ? `${name} (MJ)` : "le MJ";

/** « d'Axel (MJ) », « de Marie (MJ) », « du MJ ». */
export const ofGameMaster = (name = getName()) => {
  if (!name) return "du MJ";
  const isVowel = /^[aeiouœæ]/i.test(
    name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  );
  return `${isVowel ? "d'" : "de "}${name} (MJ)`;
};

/** « à Axel (MJ) », « au MJ ». */
export const toGameMaster = (name = getName()) =>
  name ? `à ${name} (MJ)` : "au MJ";

/**
 * En tête de phrase. Au milieu des personnages, son nom seul passerait pour le
 * leur : « Axel (MJ) joue », mais « Axel prépare la carte ».
 */
export const startWithGameMaster = ({ withRole }: { withRole: boolean }) => {
  const name = getName();
  if (!name) return "Le MJ";
  return withRole ? nameGameMaster(name) : name;
};
