export type WikiPart = {
  /** Titre de la section, ou début en gras du paragraphe. */
  title: string | null;
  markdown: string;
  isSection: boolean;
  /** Ce qu'on projette : le paragraphe, ou la section entière. */
  projected: string;
};

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
/** « **Le pacte infernal** Le portail dépose… », forme des résumés. */
const LEAD = /^\*\*([^*\n]+)\*\*\s+(\S[\s\S]*)$/;

const toPlain = (text: string) =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\\(.)/g, "$1")
    .trim();

/** Retire les notations propres à Outline, inconnues du Markdown courant. */
export const cleanMarkdown = (markdown: string): string =>
  markdown
    .replace(/\r\n/g, "\n")
    // @[Nom](mention://…)
    .replace(/@\[([^\]]+)\]\(mention:\/\/[^)]*\)/g, "$1")
    // encadrés :::info … :::
    .replace(/^:::.*$/gm, "")
    .replace(/==([^=\n]+)==/g, "$1")
    // ligne vide notée « \ »
    .replace(/^\\$/gm, "");

const getBlocks = (markdown: string): string[] => {
  const blocks: string[] = [];
  let current: string[] = [];
  let isInCode = false;
  const flush = () => {
    if (current.length > 0) blocks.push(current.join("\n"));
    current = [];
  };
  for (const line of markdown.split("\n")) {
    if (/^\s*```/.test(line)) isInCode = !isInCode;
    if (!isInCode && line.trim() === "") {
      flush();
    } else if (!isInCode && HEADING.test(line)) {
      flush();
      blocks.push(line);
    } else {
      current.push(line);
    }
  }
  flush();
  return blocks;
};

/**
 * Découpe une page en morceaux que le MJ peut projeter un par un : ses
 * sections, et dans chacune les paragraphes qui commencent par un titre en gras.
 */
export const getWikiParts = (markdown: string): WikiPart[] => {
  const parts: WikiPart[] = [];
  const add = (title: string | null, text: string, isSection: boolean) =>
    parts.push({ title, markdown: text, isSection, projected: "" });

  for (const block of getBlocks(cleanMarkdown(markdown))) {
    const heading = HEADING.exec(block);
    const lead = heading ? null : LEAD.exec(block);
    const last = parts[parts.length - 1];
    if (heading) {
      add(toPlain(heading[1]), "", true);
    } else if (lead) {
      add(toPlain(lead[1]), lead[2], false);
    } else if (last) {
      last.markdown += (last.markdown === "" ? "" : "\n\n") + block;
    } else {
      add(null, block, true);
    }
  }

  parts.forEach((part, index) => {
    part.projected = part.markdown;
    if (!part.isSection) return;
    for (const next of parts.slice(index + 1)) {
      if (next.isSection) break;
      part.projected += `\n\n**${next.title}**\n\n${next.markdown}`;
    }
    part.projected = part.projected.trim();
  });
  return parts;
};

const IMAGE = /!\[([^\]]*)\]\((\/outline\/images\/[^)\s]+)[^)]*\)/g;

/** Images d'une page, dans l'ordre et sans répétition. */
export const getWikiImages = (
  markdown: string
): Array<{ src: string; title: string }> => {
  const images = new Map<string, string>();
  for (const [, title, src] of Array.from(markdown.matchAll(IMAGE))) {
    if (!images.has(src)) images.set(src, title.trim());
  }
  return Array.from(images).map(([src, title]) => ({ src, title }));
};

/** Les résumés s'appellent tous « Resumes » : c'est la séance qui les nomme. */
export const getWikiHeading = (page: {
  title: string;
  parentTitle: string | null;
}) =>
  page.title === "Resumes" && page.parentTitle
    ? { main: page.parentTitle, sub: "Résumés" }
    : { main: page.title, sub: page.parentTitle };
