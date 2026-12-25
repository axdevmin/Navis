import { getWikiImages, cleanMarkdown, getWikiParts } from "./wiki-parts";

const summary = `### En bref

Le groupe bat le nécromancien.

### Detaille

**L'approche** Le groupe avance.

**Le combat** Il est rude.

Une suite.`;

it("découpe un résumé en sections et en paragraphes titrés", () => {
  const parts = getWikiParts(summary);
  expect(parts.map((p) => [p.title, p.isSection])).toEqual([
    ["En bref", true],
    ["Detaille", true],
    ["L'approche", false],
    ["Le combat", false],
  ]);
  expect(parts[0].projected).toBe("Le groupe bat le nécromancien.");
  expect(parts[3].projected).toBe("Il est rude.\n\nUne suite.");
});

it("une section projetée n'emporte rien de la suivante", () => {
  const [brief, detail] = getWikiParts(summary);
  expect(brief.projected).not.toContain("L'approche");
  expect(detail.projected).toContain("**L'approche**\n\nLe groupe avance.");
  expect(detail.projected).toContain("Une suite.");
});

it("garde une page sans titre et ne coupe pas un bloc de code", () => {
  const [part, ...rest] = getWikiParts(
    "Intro\n\n```\n# pas un titre\n\nfin\n```"
  );
  expect(rest).toHaveLength(0);
  expect(part).toMatchObject({ title: null, isSection: true });
  expect(part.markdown).toContain("# pas un titre");
});

it("retire les notations propres à Outline", () => {
  expect(
    cleanMarkdown("@[Lidda](mention://user/1) voit\n:::info\n==ceci==\n:::")
  ).toBe("Lidda voit\n\nceci\n");
});

it("liste les images d'une page, sans doublon ni image extérieure", () => {
  expect(
    getWikiImages(
      '![Tour](/outline/images/a?s=1 "=9x9") ![](/outline/images/b?s=2)\n![Tour](/outline/images/a?s=1) ![x](https://ailleurs.fr/c.png)'
    )
  ).toEqual([
    { src: "/outline/images/a?s=1", title: "Tour" },
    { src: "/outline/images/b?s=2", title: "" },
  ]);
});
