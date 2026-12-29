import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useLiveQuery } from "../hooks/use-live-query";
import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "./builtin-sounds";
import { isHeardOn, SoundScreen } from "./sound-output";
import { nowPlaying_Query } from "./__generated__/nowPlaying_Query.graphql";

const Query = graphql`
  query nowPlaying_Query @live {
    soundState {
      output
      isTitleShown
      ambiences
      names {
        sound
        title
      }
      effects {
        number
        sound
        isStopped
      }
      music {
        itemId
        title
        trackTitle
        status
        isPlaying
      }
    }
  }
`;

const EFFECT_SHOWN_MS = 4000;

export type NowPlaying = {
  output: string;
  music: {
    title: string;
    isPlaying: boolean;
    isLoading: boolean;
  } | null;
  ambiences: ReadonlyArray<string>;
  /** Le dernier effet, le temps qu'on l'entende. */
  effect: string | null;
};

/**
 * Ce qu'on entend, en mots. Null quand cet écran n'a rien à dire : le son sort
 * ailleurs, ou rien ne joue. Le MJ, lui, voit toujours ce qui se joue.
 */
export const useNowPlaying = (screen: SoundScreen): NowPlaying | null => {
  const { data } = useLiveQuery<nowPlaying_Query>(Query);
  const state = data?.soundState ?? null;

  const last = state?.effects?.[state.effects.length - 1] ?? null;
  // null tant que le son sort ailleurs : ses effets d'avant sont passés
  const isKnown =
    state?.effects !== undefined &&
    (screen === "dm" || isHeardOn(state.output, screen));
  const number = isKnown ? last?.number ?? 0 : null;
  const lastNumberRef = React.useRef<number | null>(null);
  const [shownNumber, setShownNumber] = React.useState<number | null>(null);
  React.useEffect(() => {
    const previous = lastNumberRef.current;
    lastNumberRef.current = number;
    setShownNumber(null);
    if (number === null) return;
    // à l'ouverture de la page, le dernier effet est passé depuis longtemps
    if (previous === null || number <= previous) return;
    setShownNumber(number);
    const timer = window.setTimeout(
      () => setShownNumber(null),
      EFFECT_SHOWN_MS
    );
    return () => window.clearTimeout(timer);
  }, [number]);

  if (!state || (screen !== "dm" && !isHeardOn(state.output, screen))) {
    return null;
  }
  const areNamesShown = screen === "dm" || state.isTitleShown;
  const getName = (sound: string) =>
    [...BUILTIN_AMBIENCES, ...BUILTIN_EFFECTS].find(({ id }) => id === sound)
      ?.label ??
    state.names?.find((name) => name.sound === sound)?.title ??
    null;
  const ambiences = areNamesShown
    ? (state.ambiences ?? [])
        .map(getName)
        .filter((name): name is string => name !== null)
    : [];
  const effect =
    areNamesShown && last && last.number === shownNumber && !last.isStopped
      ? getName(last.sound)
      : null;
  const { music } = state;
  if (!music && ambiences.length === 0 && !effect) return null;
  return {
    output: state.output,
    music: music
      ? {
          title: music.trackTitle || music.title || "Musique",
          isPlaying: music.isPlaying,
          isLoading: music.status === "loading",
        }
      : null,
    ambiences,
    effect,
  };
};

/** « Tonnerre · Le Poney fringant · Feu de camp » : le plus bref d'abord. */
export const describeNowPlaying = (playing: NowPlaying): string =>
  [playing.effect, playing.music?.title, ...playing.ambiences]
    .filter(Boolean)
    .join(" · ");
