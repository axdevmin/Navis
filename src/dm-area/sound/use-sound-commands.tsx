import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import * as Icon from "../../feather-icons";
import { useLiveQuery } from "../../hooks/use-live-query";
import { BUILTIN_AMBIENCES, BUILTIN_EFFECTS } from "../../sound/builtin-sounds";
import type { PaletteCommand } from "../command-palette";
import type { useSoundChange } from "./use-sound-change";
import { useSoundCommands_Query } from "./__generated__/useSoundCommands_Query.graphql";

const Query = graphql`
  query useSoundCommands_Query @live {
    soundMoods {
      id
      name
    }
  }
`;

const GROUP = "Lancer un son";

/** Chaque ambiance et chaque effet au clavier : « pluie », Entrée. */
export const useSoundCommands = (
  change: ReturnType<typeof useSoundChange>
): ReadonlyArray<PaletteCommand> => {
  const { data } = useLiveQuery<useSoundCommands_Query>(Query);
  const moods = data?.soundMoods;
  return React.useMemo(
    () => [
      ...(moods ?? []).map(({ id, name }) => ({
        id: `mood:${id}`,
        title: `Ambiance prête : ${name}`,
        group: GROUP,
        isSearchOnly: true,
        icon: <Icon.Music boxSize="16px" />,
        run: () => {
          change({ mood: { id, isOn: true } });
        },
      })),
      ...BUILTIN_AMBIENCES.map(({ id, label, words }) => ({
        id: `ambience:${id}`,
        title: `Ajouter l'ambiance : ${label}`,
        group: GROUP,
        isSearchOnly: true,
        icon: <Icon.Wind boxSize="16px" />,
        keywords: `bruit ${words ?? ""}`,
        run: () => {
          change({ ambience: { sound: id, isOn: true } });
        },
      })),
      ...BUILTIN_EFFECTS.map(({ id, label, words }) => ({
        id: `effect:${id}`,
        title: `Effet : ${label}`,
        group: GROUP,
        isSearchOnly: true,
        icon: <Icon.Burst boxSize="16px" />,
        keywords: `bruit jouer ${words ?? ""}`,
        run: () => {
          change({ effect: id });
        },
      })),
    ],
    [moods, change]
  );
};
