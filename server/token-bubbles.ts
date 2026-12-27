import { randomUUID } from "crypto";
import { MAX_BUBBLE_LENGTH } from "./token-bubble-limits";

export type TokenBubble = { id: string; tokenId: string; text: string };

const MAX_BUBBLE_SECONDS = 600;

/**
 * Ce que disent les tokens. En mémoire seulement : une réplique n'a pas à
 * survivre à la partie. Le serveur les retire à l'heure, tous les écrans
 * ensemble, même ceux qui se sont ouverts entre-temps.
 */
export class TokenBubbles {
  private bubbles = new Map<
    string,
    { mapId: string; bubble: TokenBubble; timer: NodeJS.Timeout | null }
  >();
  onChange: (mapId: string) => void = () => undefined;

  list(mapId: string): Array<TokenBubble> {
    return Array.from(this.bubbles.values())
      .filter((it) => it.mapId === mapId)
      .map((it) => it.bubble);
  }

  /** Un texte vide fait taire le token ; 0 seconde : jusqu'à nouvel ordre. */
  say(params: {
    mapId: string;
    tokenId: string;
    text: string;
    seconds: number;
  }) {
    const { mapId, tokenId } = params;
    const text = params.text.trim().slice(0, MAX_BUBBLE_LENGTH).trim();
    this.remove(tokenId);
    if (text !== "") {
      const seconds = Math.min(MAX_BUBBLE_SECONDS, params.seconds);
      const timer =
        seconds > 0
          ? setTimeout(() => {
              this.remove(tokenId);
              this.onChange(mapId);
            }, seconds * 1000)
          : null;
      timer?.unref();
      this.bubbles.set(tokenId, {
        mapId,
        bubble: { id: randomUUID(), tokenId, text },
        timer,
      });
    }
    this.onChange(mapId);
  }

  private remove(tokenId: string) {
    const timer = this.bubbles.get(tokenId)?.timer;
    if (timer) clearTimeout(timer);
    this.bubbles.delete(tokenId);
  }
}
