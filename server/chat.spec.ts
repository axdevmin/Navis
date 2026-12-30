import { createPubSub } from "@graphql-yoga/subscription";
import { ChatPubSubConfig, createChat } from "./chat";

const createTestChat = () =>
  createChat({ pubSub: createPubSub<ChatPubSubConfig>() });

const say = (
  rawContent: string,
  variables: Record<string, string> = {},
  chat = createTestChat()
) => {
  const error = chat.addUserMessage({
    authorName: "Élya",
    rawContent,
    variables,
  });
  return { error, message: chat.getMessages()[0] as any };
};

const TOO_HEAVY = "Ce message demande trop de calculs.";
const TOO_LONG = "Ce message est trop long.";
const TOO_MANY_DICE = "Un message peut lancer 500 dés au plus.";

test("les messages ordinaires partent comme avant", () => {
  expect(say("Bonjour {{ context.authorName }}").message.content).toBe(
    "Bonjour Élya"
  );
  const { message } = say("J'attaque [1d20+5] puis [2d6]");
  expect(message.content).toBe("J'attaque {0} puis {1}");
  expect(message.diceRolls).toHaveLength(2);
});

test("un modèle garde ses variables, ses jets et ses conditions", () => {
  const { error, message } = say(
    [
      '{% assign jet = "1d20" | diceRoll %}',
      "{% renderDiceRoll jet %} contre {{ vars.ca }}",
      "{% capture suite %}fin{% endcapture %}{{ suite }}",
      "{% for i in (1..3) %}{{ i }}{% endfor %}",
    ].join(""),
    { ca: "15" }
  );
  expect(error).toBeNull();
  expect(message.content).toBe("{r0} contre 15fin123");
  expect(message.referencedDiceRolls).toHaveLength(1);
});

test.each([
  ["une boucle immense", "{% for i in (1..1000000000) %}x{% endfor %}"],
  [
    "des boucles imbriquées",
    "{% for a in (1..9000) %}{% for b in (1..9000) %}{% for c in (1..9000) %}{% endfor %}{% endfor %}{% endfor %}",
  ],
  [
    "un texte qui double",
    `{% assign x = "aaaaaaaaaa" %}${"{% assign x = x | append: x %}".repeat(
      40
    )}`,
  ],
  [
    "une capture qui double",
    `{% assign x = "aaaaaaaaaa" %}${"{% capture x %}{{ x }}{{ x }}{% endcapture %}".repeat(
      40
    )}`,
  ],
])("%s ne retient pas le serveur", (_, content) => {
  const start = Date.now();
  const { error, message } = say(content);
  expect(error).toBe(TOO_HEAVY);
  expect(message).toBeUndefined();
  expect(Date.now() - start).toBeLessThan(1500);
});

test("un texte trop long est refusé, qu'il soit tapé ou calculé", () => {
  expect(say("a".repeat(10_001)).error).toBe(TOO_LONG);
  expect(say("a", { b: "c".repeat(20_001) }).error).toBe(TOO_LONG);
  expect(
    say(`{% for i in (1..900) %}${"a".repeat(100)}{% endfor %}`).error
  ).toBe(TOO_LONG);
});

test("les dés se comptent sur tout le message, avant d'être lancés", () => {
  expect(say("[500d6]").error).toBeNull();
  for (const content of [
    "[501d6]",
    "[100000d6]",
    `[${"9".repeat(400)}d6]`,
    "[300d6] et [201d6]",
    "[400d6kh1] [200d6dl1]",
    "[1d6]".repeat(501),
    '{{ "501d6" | diceRoll }}',
    '{% for i in (1..600) %}{{ "1d6" | diceRoll }}{% endfor %}',
  ]) {
    expect(say(content).error).toBe(TOO_MANY_DICE);
  }
  expect(say("[300d6]", { jet: "[201d6]" }).error).toBe(TOO_MANY_DICE);
});

test("un même jet montré cent fois compte cent fois", () => {
  expect(
    say(
      '{% assign jet = "400d6" | diceRoll %}{% for i in (1..100) %}{% renderDiceRoll jet %}{% endfor %}'
    ).error
  ).toBe(TOO_MANY_DICE);
});

test("un jet sans résultat reste du texte : l'infini couperait le tchat", () => {
  for (const content of [
    "[1/0]",
    "[0/0]",
    "[1d6/0]",
    `[${"9".repeat(400)}]`,
    `[0d${"9".repeat(400)}]`,
  ]) {
    const { error, message } = say(content);
    expect(error).toBeNull();
    expect(message.content).toBe(content);
    expect(message.diceRolls).toEqual([]);
  }
});

test("une faute dans un modèle est expliquée, sans arrêter le tchat", () => {
  const chat = createTestChat();
  expect(say("{% if %}", {}, chat).error).toMatch(/if/);
  expect(say("Bonjour", {}, chat).error).toBeNull();
});
