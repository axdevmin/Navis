import { wrapText } from "./wrap-text";

const wrap = (text: string) => wrapText(text, 10, (part) => part.length);

describe("texte d'une bulle", () => {
  it("coupe aux espaces", () => {
    expect(wrap("halte qui va là")).toEqual(["halte qui", "va là"]);
  });
  it("ne laisse pas la ponctuation seule en ligne", () => {
    expect(wrap("chez moi va ?")).toEqual(["chez moi", "va\u00a0?"]);
  });
  it("coupe un mot trop long pour une ligne", () => {
    expect(wrap("a anticonstitutionnel")).toEqual([
      "a",
      "anticonsti",
      "tutionnel",
    ]);
  });
});
