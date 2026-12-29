import * as React from "react";
import graphql from "babel-plugin-relay/macro";
import { useLiveQuery } from "../../hooks/use-live-query";
import { isWeatherQuiet } from "../../sound/local-sound";
import { ToggleRow } from "../../token-inspector";
import { Hint } from "./sound-ui";
import { useSoundChange } from "./use-sound-change";
import { weatherSoundToggle_Query } from "./__generated__/weatherSoundToggle_Query.graphql";

const Query = graphql`
  query weatherSoundToggle_Query @live {
    activeMap {
      id
    }
    soundState {
      isWeatherOn
    }
  }
`;

/**
 * Le bruit de la pluie, du vent ou de l'orage se règle là où l'on choisit le
 * temps qu'il fait. Son volume, lui, est avec ce qui joue, dans la barre.
 */
export const WeatherSoundToggle = (props: {
  mapId: string;
}): React.ReactElement | null => {
  const { data } = useLiveQuery<weatherSoundToggle_Query>(Query);
  const change = useSoundChange();
  const isQuiet = isWeatherQuiet.use();
  if (!data) return null;
  const { isWeatherOn } = data.soundState;
  const hint = !isWeatherOn
    ? null
    : data.activeMap?.id !== props.mapId
    ? "On entend la météo de la carte projetée, pas encore celle-ci."
    : isQuiet
    ? "Ce temps-là ne fait pas de bruit."
    : null;
  return (
    <>
      <ToggleRow
        label="Faire entendre la météo"
        checked={isWeatherOn}
        onChange={(isWeatherOn) => change({ isWeatherOn })}
      />
      {hint ? <Hint>{hint}</Hint> : null}
    </>
  );
};
