import { htmlToText } from "./html-to-text";

test("ne garde que le texte", () => {
  expect(
    htmlToText('<h1 id="a">Titre</h1>\n<p>Un <b>mot</b> &amp; un autre</p>')
  ).toBe("Titre\nUn mot &amp; un autre");
});

test("ce qui ne se lit pas disparaît, même mal fermé", () => {
  expect(htmlToText("a<script>alert(1)</script>b")).toBe("ab");
  expect(htmlToText("a<STYLE type='x'>p{}</style >b")).toBe("ab");
  expect(htmlToText("a<!-- secret -->b<!-- jamais fermé")).toBe("ab");
  expect(htmlToText("a<script>alert(1)")).toBe("a");
});

test("aucune balise ne se reforme", () => {
  for (const html of [
    "<<b>script>alert(1)<</b>/script>",
    "<scr<script></script>ipt>",
    '<img src=x onerror="alert(1)"',
    "<xmp><iframe srcdoc='x'></xmp>",
  ]) {
    expect(htmlToText(html)).not.toMatch(/[<>]/);
  }
});

test("un long texte abîmé ne bloque rien", () => {
  const start = Date.now();
  htmlToText("<".repeat(200_000));
  htmlToText("<script>".repeat(50_000));
  htmlToText("<!--".repeat(50_000));
  expect(Date.now() - start).toBeLessThan(1000);
});
