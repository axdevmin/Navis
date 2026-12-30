import { randomUUID } from "crypto";
import { roll } from "@airjp73/dice-notation";
import { CaptureTag, Context, Liquid, LiquidError } from "liquidjs";
import type { Json } from "fp-ts/lib/Json";
import type { PubSub } from "@graphql-yoga/subscription";
import {
  createDiceBudget,
  DiceBudget,
  DiceRollResult,
  isDiceRollResult,
  TooManyDiceError,
  tryRoll,
} from "./roll-dice";

type SharedResourceType =
  | { type: "NOTE"; id: string }
  | {
      type: "IMAGE";
      id: string;
    };

export type DiceTokenType = ReturnType<typeof roll>["tokens"][0];

export type ApplicationRecordSchema =
  | {
      type: "USER_MESSAGE";
      id: string;
      content: string;
      /** Dice rolls produces via inline [] strings. */
      diceRolls: DiceRollResult[];
      /** Dice rolls produces via liquid.js diceRoll filter. */
      referencedDiceRolls: DiceRollResult[];
      authorName: string;
      createdAt: number;
    }
  | {
      type: "OPERATIONAL_MESSAGE";
      id: string;
      content: string;
      createdAt: number;
    }
  | {
      type: "SHARED_RESOURCE";
      id: string;
      resource: SharedResourceType;
      authorName: string;
      createdAt: number;
    };

const isDiceRoll = (part: string) => part.startsWith("[") && part.endsWith("]");

const processRawContent = (
  message: string,
  budget: DiceBudget
): { content: string; diceRolls: DiceRollResult[] } => {
  const parts = message.split(/(\[[^\[]*\])/).filter(Boolean);

  const diceRolls: DiceRollResult[] = [];
  let diceRollIndex = 0;
  let content = "";

  for (const part of parts) {
    if (part.startsWith("[") && part.endsWith("]")) {
      const notation = part.slice(1, part.length - 1);
      const rollResult = tryRoll(notation, budget);
      if (rollResult) {
        content = content + `{${diceRollIndex}}`;
        diceRollIndex = diceRollIndex + 1;
        diceRolls.push(rollResult(String(diceRollIndex)));
        continue;
      }
      // in case the parsing fails we just return it as a basic text node
    }
    content = content + part;
  }

  return { content, diceRolls };
};

const processVariables = (
  variables: Record<string, string>,
  budget: DiceBudget
): Record<string, DiceRollResult | Json> => {
  return Object.fromEntries(
    Object.entries(variables).map(([key, value]) => {
      if (typeof value === "string" && isDiceRoll(value)) {
        const rollResult = tryRoll(value.slice(1, value.length - 1), budget);
        return [key, rollResult?.(key) ?? value];
      }
      return [key, value];
    })
  );
};

const diceRollSymbol = Symbol("DiceRoll");
const generateIdSymbol = Symbol("GenerateId");
const budgetSymbol = Symbol("Budget");
const shownSizeSymbol = Symbol("ShownSize");

export type NewMessagesPayload = {
  messages: Array<ApplicationRecordSchema>;
};

type TemplateEnvironment = {
  /**
   * A context with some random information that can be referenced from within the template.
   */
  context: {
    authorName: string;
  };
  /**
   * The vars sent from the client, that can be referenced from within the template.
   */
  vars: Record<string, DiceRollResult | Json>;
  /**
   * All dice that are generated during template evaluation are put into this array.
   */
  [diceRollSymbol]: Array<DiceRollResult>;
  /**
   * The dice rolls generated via the `diceRoll` filter receive a unique id.
   */
  [generateIdSymbol]: () => string;
  [budgetSymbol]: DiceBudget;
  /** Un même jet peut être montré plusieurs fois : tout compte. */
  [shownSizeSymbol]: number;
};

const MAXIMUM_CHAT_SIZE = 500;

/*
 * Le tchat accepte un petit langage de modèles, et tout le monde peut y
 * écrire : sans ces limites, une ligne suffit à occuper le serveur sans fin.
 */
const MAX_MESSAGE_LENGTH = 10_000;
const MAX_VARIABLES_LENGTH = 20_000;
const MAX_RENDERED_LENGTH = 50_000;
const MAX_RENDER_MS = 100;
const MAX_MEMORY = 100_000;
const MAX_SHOWN_SIZE = 2000;

const TOO_LONG = "Ce message est trop long.";
const TOO_HEAVY = "Ce message demande trop de calculs.";

const getShownSize = (roll: DiceRollResult) =>
  roll.detail.reduce(
    (size, part) =>
      size + 1 + (part.type === "DiceRoll" ? part.rolls.length : 0),
    0
  );

/** Liquid ne compte pas ce que retient cette balise. */
class LimitedCaptureTag extends CaptureTag {
  *render(context: Context): Generator<unknown, void, string> {
    yield* super.render(context);
    const captured = (context.bottom() as Record<string, unknown>)[
      this.variable
    ];
    context.memoryLimit.use(String(captured).length);
  }
}

const createTemplateEngine = () => {
  const templateEngine = new Liquid({
    relativeReference: false,
    ownPropertyOnly: true,
    parseLimit: MAX_MESSAGE_LENGTH * 2,
    renderLimit: MAX_RENDER_MS,
    memoryLimit: MAX_MEMORY,
    fs: {
      exists: () => Promise.reject(new Error("Not supported.")),
      readFile: () => Promise.reject(new Error("Not supported.")),
      readFileSync: () => {
        throw new Error("Not supported.");
      },
      existsSync: () => {
        throw new Error("Not supported.");
      },
      resolve: () => {
        throw new Error("Not supported.");
      },
    },
  });

  templateEngine.registerTag("capture", LimitedCaptureTag);
  templateEngine.registerTag("renderDiceRoll", {
    parse: function (tagToken) {
      this.variable = tagToken.args;
    },
    render: function* (ctx) {
      const scope = ctx.bottom() as Record<string, Json>;
      const maybeDiceRoll = scope[this.variable];
      const environment = ctx.environments as TemplateEnvironment;
      if (isDiceRollResult(maybeDiceRoll)) {
        const rolls = environment[diceRollSymbol];
        environment[shownSizeSymbol] += getShownSize(maybeDiceRoll);
        if (environment[shownSizeSymbol] > MAX_SHOWN_SIZE) {
          throw new TooManyDiceError();
        }
        rolls.push(maybeDiceRoll);
        return `{r${rolls.length - 1}}`;
      }
      return "ERROR: Not a dice roll";
    },
  });
  templateEngine.registerFilter("diceRoll", function (value) {
    const environment = this.context.environments as TemplateEnvironment;
    const maybeRoll = tryRoll(value, environment[budgetSymbol]);
    const id = environment[generateIdSymbol]();
    return maybeRoll?.(id) ?? null;
  });
  return templateEngine;
};

/** Ce que lit celui dont le message n'est pas parti. */
const explain = (err: unknown): string => {
  if (!(err instanceof Error)) return "Ce message n'a pas pu être envoyé.";
  const cause = (err as { originalError?: Error }).originalError ?? err;
  if (cause instanceof TooManyDiceError) return cause.message;
  if (/limit exceeded/.test(err.message)) return TOO_HEAVY;
  if (err instanceof LiquidError) return `${err.message}\n\n${err.context}`;
  return "Ce message n'a pas pu être envoyé.";
};

export type ChatPubSubConfig = {
  newMessage: [NewMessagesPayload];
};

export const createChat = ({
  pubSub,
}: {
  pubSub: PubSub<ChatPubSubConfig>;
}) => {
  const templateEngine = createTemplateEngine();
  let state: Array<ApplicationRecordSchema> = [];

  const addMessageToStack = (message: ApplicationRecordSchema) => {
    state.push(message);
    if (state.length > MAXIMUM_CHAT_SIZE) {
      state.shift();
    }

    pubSub.publish("newMessage", {
      messages: [message],
    });
  };

  const addUserMessage = (args: {
    authorName: string;
    rawContent: string;
    variables: { [key: string]: string };
  }): null | string => {
    if (
      args.rawContent.length > MAX_MESSAGE_LENGTH ||
      JSON.stringify(args.variables).length > MAX_VARIABLES_LENGTH
    ) {
      return TOO_LONG;
    }
    try {
      const budget = createDiceBudget();
      // Apply normal dice roll logic
      const { content, diceRolls } = processRawContent(args.rawContent, budget);
      let filterDiceRollIds = 0;
      const scope: TemplateEnvironment = {
        context: {
          authorName: args.authorName,
        },
        vars: processVariables(args.variables, budget),
        [diceRollSymbol]: [],
        [generateIdSymbol]: () => {
          return String(++filterDiceRollIds);
        },
        [budgetSymbol]: budget,
        [shownSizeSymbol]: 0,
      };
      const text = templateEngine.parseAndRenderSync(content, scope);
      if (text.length > MAX_RENDERED_LENGTH) return TOO_LONG;
      const message: ApplicationRecordSchema = {
        id: randomUUID(),
        type: "USER_MESSAGE",
        createdAt: new Date().getTime(),
        authorName: args.authorName,
        content: text,
        diceRolls,
        referencedDiceRolls: scope[diceRollSymbol],
      };
      addMessageToStack(message);

      return null;
    } catch (err) {
      return explain(err);
    }
  };

  const addSharedResourceMessage = (args: {
    authorName: string;
    resource: SharedResourceType;
  }) => {
    const message: ApplicationRecordSchema = {
      id: randomUUID(),
      type: "SHARED_RESOURCE",
      createdAt: new Date().getTime(),
      ...args,
    };
    addMessageToStack(message);
  };

  const addOperationalMessage = (args: { content: string }) => {
    const message: ApplicationRecordSchema = {
      id: randomUUID(),
      type: "OPERATIONAL_MESSAGE",
      createdAt: new Date().getTime(),
      content: args.content,
    };
    addMessageToStack(message);
  };

  return {
    addUserMessage,
    addSharedResourceMessage,
    addOperationalMessage,
    getMessages: () => state,
    subscribe: {
      newMessages: () => pubSub.subscribe("newMessage"),
    },
  };
};
