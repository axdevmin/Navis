const MAX_LENGTH = 60;

const compare = new Intl.Collator("fr", {
  sensitivity: "base",
  numeric: true,
}).compare;

type Filed = { folder: string | null };

/** Les dossiers qui contiennent au moins une carte, par ordre alphabétique. */
export const listMapFolders = (maps: ReadonlyArray<Filed>): Array<string> =>
  Array.from(
    new Set(maps.flatMap((map) => (map.folder ? [map.folder] : [])))
  ).sort(compare);

/**
 * Le nom sous lequel ranger une carte ; null : aucun dossier. « donjon »
 * rejoint « Donjon » au lieu d'en créer un second.
 */
export const toMapFolder = (
  name: string | null | undefined,
  existing: ReadonlyArray<string>
): string | null => {
  const folder = (name ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, MAX_LENGTH)
    .trim();
  if (folder === "") return null;
  return (
    existing.find((other) => other.toLowerCase() === folder.toLowerCase()) ??
    folder
  );
};

/** `folder` : null, toutes les cartes ; vide, celles sans dossier. */
export const selectMaps = <T extends Filed & { title: string }>(
  maps: ReadonlyArray<T>,
  filter: { titleNeedle: string | null; folder: string | null }
): Array<T> => {
  const needle = (filter.titleNeedle ?? "").toLowerCase();
  return maps
    .filter(
      (map) =>
        map.title.toLowerCase().includes(needle) &&
        (filter.folder === null || (map.folder ?? "") === filter.folder)
    )
    .sort((a, b) => compare(a.title, b.title));
};
