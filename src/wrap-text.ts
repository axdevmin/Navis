/** Coupe aux espaces, et dans un mot seulement s'il ne tient pas seul. */
export const wrapText = (
  text: string,
  maxWidth: number,
  measure: (text: string) => number
): Array<string> => {
  const lines: Array<string> = [];
  let line = "";
  // l'espace qui précède « ? » ou « ! » ne doit pas les laisser seuls en ligne
  const words = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ (?=[?!:;»])/g, "\u00a0")
    .replace(/« /g, "«\u00a0")
    .split(" ");
  for (const word of words) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (measure(longer) <= maxWidth) {
      line = longer;
      continue;
    }
    if (line !== "") lines.push(line);
    line = "";
    for (const letter of Array.from(word)) {
      if (line !== "" && measure(line + letter) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
};
