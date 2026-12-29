import { TokenBubbles } from "./token-bubbles";
import { MAX_BUBBLE_LENGTH } from "./token-bubble-limits";

const say = (text: string, seconds: number, tokenId = "a") => ({
  mapId: "carte",
  tokenId,
  text,
  seconds,
});

describe("bulles des tokens", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const texts = (bubbles: TokenBubbles) =>
    bubbles.list("carte").map(({ text }) => text);

  it("se retire à l'heure et prévient les écrans", () => {
    const bubbles = new TokenBubbles();
    bubbles.onChange = jest.fn();
    bubbles.say(say("  Halte !  ", 5));
    expect(texts(bubbles)).toEqual(["Halte !"]);
    expect(bubbles.list("autre")).toEqual([]);
    jest.advanceTimersByTime(5000);
    expect(texts(bubbles)).toEqual([]);
    expect(bubbles.onChange).toHaveBeenCalledTimes(2);
  });

  it("une nouvelle réplique repart pour toute sa durée", () => {
    const bubbles = new TokenBubbles();
    bubbles.say(say("un", 5));
    jest.advanceTimersByTime(4000);
    bubbles.say(say("deux", 5));
    jest.advanceTimersByTime(4000);
    expect(texts(bubbles)).toEqual(["deux"]);
  });

  it("reste jusqu'à effacement, et un texte vide efface", () => {
    const bubbles = new TokenBubbles();
    bubbles.say(say("toujours là", 0));
    bubbles.say(say("x".repeat(500), 0, "b"));
    jest.advanceTimersByTime(3_600_000);
    expect(texts(bubbles)).toEqual([
      "toujours là",
      "x".repeat(MAX_BUBBLE_LENGTH),
    ]);
    bubbles.say(say(" ", 10));
    expect(texts(bubbles)).toHaveLength(1);
  });
});
