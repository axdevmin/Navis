/** Sans accent ni lettre double : on les dicte à une table sans épeler. */
const WORDS =
  "ambre ancre arbre aube balise barde bois brume cairn canot carte cerf chardon chemin cime corbeau dragon druide dune faucon fer flamme fougere givre golem griffon grotte hache herbe hibou ile lande lanterne loup lune lynx marais mage menhir mousse nain ombre onde orage orme ours pirate plume pont rempart renard rive roc rune sable saule sentier torche tour troll vague vent voile"
    .split(" ")
    .filter(Boolean);

const pick = (count: number) => {
  // au-delà du dernier multiple, les premiers mots sortiraient plus souvent
  const limit = Math.floor(0x100000000 / count) * count;
  const values = new Uint32Array(1);
  do {
    window.crypto.getRandomValues(values);
  } while (values[0] >= limit);
  return values[0] % count;
};

/** « brume-cairn-loup-47 » : facile à dire, long à deviner. */
export const suggestPassword = (): string => {
  const words: Array<string> = [];
  while (words.length < 3) {
    const word = WORDS[pick(WORDS.length)];
    if (!words.includes(word)) words.push(word);
  }
  return `${words.join("-")}-${10 + pick(90)}`;
};
