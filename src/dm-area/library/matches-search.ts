const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Vrai si `text` contient la recherche, sans tenir compte des accents. */
export const matchesSearch = (text: string, search: string): boolean =>
  normalize(text).includes(normalize(search.trim()));
