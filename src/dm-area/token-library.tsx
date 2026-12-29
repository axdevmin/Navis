import type { TokenType } from "../map-typings";
import { buildUrl } from "../public-url";

export type TokenPreset = {
  label: string;
  tokenType: TokenType;
  color: string;
  emoji: string;
  imageUrl: string;
  /** Lumière portée par le token posé (voir light-sources). */
  lightType?: string;
  lightRadius?: number;
  /** Autant d'exemplaires numérotés. */
  copies?: number;
};

export const TOKEN_PRESET_LIBRARY: Array<{
  category: string;
  tokens: TokenPreset[];
}> = [
  {
    category: "Classes",
    tokens: [
      {
        label: "Guerrier",
        tokenType: "character",
        color: "#3355cc",
        emoji: "⚔",
        imageUrl: buildUrl("/images/tokens/warrior.svg"),
      },
      {
        label: "Mage",
        tokenType: "character",
        color: "#8833cc",
        emoji: "✨",
        imageUrl: buildUrl("/images/tokens/mage.svg"),
      },
      {
        label: "Rôdeur",
        tokenType: "character",
        color: "#336633",
        emoji: "🏹",
        imageUrl: buildUrl("/images/tokens/ranger.svg"),
      },
      {
        label: "Clerc",
        tokenType: "character",
        color: "#ccaa33",
        emoji: "✝",
        imageUrl: buildUrl("/images/tokens/cleric.svg"),
      },
      {
        label: "Roublard",
        tokenType: "character",
        color: "#333333",
        emoji: "🗡",
        imageUrl: buildUrl("/images/tokens/rogue.svg"),
      },
      {
        label: "Barbare",
        tokenType: "character",
        color: "#993333",
        emoji: "💪",
        imageUrl: buildUrl("/images/tokens/barbarian.svg"),
      },
    ],
  },
  {
    category: "Créatures",
    tokens: [
      {
        label: "Dragon",
        tokenType: "creature",
        color: "#cc2222",
        emoji: "🐉",
        imageUrl: buildUrl("/images/tokens/dragon.svg"),
      },
      {
        label: "Gobelin",
        tokenType: "creature",
        color: "#44aa44",
        emoji: "👺",
        imageUrl: buildUrl("/images/tokens/goblin.svg"),
      },
      {
        label: "Mort-Vivant",
        tokenType: "creature",
        color: "#557755",
        emoji: "💀",
        imageUrl: buildUrl("/images/tokens/undead.svg"),
      },
      {
        label: "Démon",
        tokenType: "creature",
        color: "#880022",
        emoji: "😈",
        imageUrl: buildUrl("/images/tokens/demon.svg"),
      },
      {
        label: "Loup",
        tokenType: "creature",
        color: "#776655",
        emoji: "🐺",
        imageUrl: buildUrl("/images/tokens/wolf.svg"),
      },
      {
        label: "Araignée",
        tokenType: "creature",
        color: "#222222",
        emoji: "🕷",
        imageUrl: buildUrl("/images/tokens/spider.svg"),
      },
    ],
  },
  {
    category: "Objets",
    tokens: [
      {
        label: "Coffre",
        tokenType: "object",
        color: "#886633",
        emoji: "📦",
        imageUrl: buildUrl("/images/tokens/chest.svg"),
      },
      {
        label: "Torche",
        tokenType: "object",
        color: "#cc7722",
        emoji: "🕯",
        imageUrl: buildUrl("/images/tokens/torch.svg"),
      },
      {
        label: "Potion",
        tokenType: "object",
        color: "#cc3366",
        emoji: "⚗",
        imageUrl: buildUrl("/images/tokens/potion.svg"),
      },
      {
        label: "Tonneau",
        tokenType: "object",
        color: "#774433",
        emoji: "🍺",
        imageUrl: buildUrl("/images/tokens/barrel.svg"),
      },
      {
        label: "Porte",
        tokenType: "object",
        color: "#664422",
        emoji: "🚪",
        imageUrl: buildUrl("/images/tokens/door.svg"),
      },
      {
        label: "Autel",
        tokenType: "object",
        color: "#555577",
        emoji: "⛩",
        imageUrl: buildUrl("/images/tokens/altar.svg"),
      },
    ],
  },
  {
    // Lumières seules, invisibles des joueurs : seule leur lueur se voit.
    category: "Lumières",
    tokens: [
      {
        label: "Torche",
        tokenType: "light",
        color: "#cc7722",
        emoji: "🔥",
        imageUrl: buildUrl("/images/tokens/torch.svg"),
        lightType: "torch",
        lightRadius: 4,
      },
      {
        label: "Bougie",
        tokenType: "light",
        color: "#d9a441",
        emoji: "🕯",
        imageUrl: buildUrl("/images/tokens/torch.svg"),
        lightType: "candle",
        lightRadius: 2,
      },
      {
        label: "Feu de camp",
        tokenType: "light",
        color: "#dd5511",
        emoji: "🔥",
        imageUrl: buildUrl("/images/tokens/fire.svg"),
        lightType: "campfire",
        lightRadius: 6,
      },
      {
        label: "Cheminée",
        tokenType: "light",
        color: "#b8501c",
        emoji: "🔥",
        imageUrl: buildUrl("/images/tokens/fire.svg"),
        lightType: "fireplace",
        lightRadius: 5,
      },
      {
        label: "Lanterne",
        tokenType: "light",
        color: "#d8b060",
        emoji: "🏮",
        imageUrl: buildUrl("/images/tokens/torch.svg"),
        lightType: "lantern",
        lightRadius: 5,
      },
      {
        label: "Magique",
        tokenType: "light",
        color: "#5a78d8",
        emoji: "✨",
        imageUrl: buildUrl("/images/tokens/lightning.svg"),
        lightType: "magic",
        lightRadius: 5,
      },
    ],
  },
  {
    category: "Dangers",
    tokens: [
      {
        label: "Feu",
        tokenType: "hazard",
        color: "#dd4411",
        emoji: "🔥",
        imageUrl: buildUrl("/images/tokens/fire.svg"),
      },
      {
        label: "Piège",
        tokenType: "hazard",
        color: "#cc8822",
        emoji: "⚙",
        imageUrl: buildUrl("/images/tokens/trap.svg"),
      },
      {
        label: "Acide",
        tokenType: "hazard",
        color: "#88cc11",
        emoji: "☣",
        imageUrl: buildUrl("/images/tokens/acid.svg"),
      },
      {
        label: "Glace",
        tokenType: "hazard",
        color: "#44aacc",
        emoji: "❄",
        imageUrl: buildUrl("/images/tokens/ice.svg"),
      },
      {
        label: "Éclair",
        tokenType: "hazard",
        color: "#cccc11",
        emoji: "⚡",
        imageUrl: buildUrl("/images/tokens/lightning.svg"),
      },
      {
        label: "Poison",
        tokenType: "hazard",
        color: "#558833",
        emoji: "☠",
        imageUrl: buildUrl("/images/tokens/poison.svg"),
      },
    ],
  },
];

export const LIBRARY_DRAG_TYPE = "application/navis-token-preset";
