import * as fs from "fs-extra";

/**
 * Écrit à côté puis renomme : un arrêt en pleine écriture laisse l'ancien
 * fichier entier, jamais la moitié du nouveau. Les écritures d'un même fichier
 * doivent se suivre.
 */
export const writeFileSafely = async (filePath: string, content: string) => {
  const temporary = `${filePath}.tmp`;
  await fs.writeFile(temporary, content);
  await fs.rename(temporary, filePath);
};

export const writeFileSafelySync = (filePath: string, content: string) => {
  const temporary = `${filePath}.tmp`;
  fs.writeFileSync(temporary, content);
  fs.renameSync(temporary, filePath);
};

/**
 * Met un fichier envoyé à la place d'un autre. Il arrive souvent d'un autre
 * disque : copié sous son nom, il serait un moment incomplet.
 */
export const replaceFile = async (from: string, to: string) => {
  const temporary = `${to}.tmp`;
  await fs.move(from, temporary, { overwrite: true });
  await fs.rename(temporary, to);
};

export const toJson = (value: unknown) => JSON.stringify(value, undefined, 2);

/** Met de côté un fichier illisible, au lieu d'écrire par-dessus. */
export const setAsideSync = (filePath: string): string => {
  const aside = `${filePath}.illisible-${Date.now()}`;
  fs.renameSync(filePath, aside);
  return aside;
};
