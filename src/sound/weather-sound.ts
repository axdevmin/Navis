import type { TimeOfDay, WeatherType } from "../weather-types";

export type HeardWeather = {
  type: WeatherType;
  intensity: number;
  timeOfDay: TimeOfDay;
};

type Layer = {
  /** Change quand un autre enregistrement doit prendre la suite. */
  key: string;
  recording: string;
  /** 1 : le niveau de l'enregistrement. */
  level: number;
  /** Entendu de l'intérieur : étouffé par les murs. */
  isMuffled: boolean;
};

/** Ce que l'on entend du temps qu'il fait ; vide : rien. */
export const getWeatherLayers = (weather: HeardWeather): Array<Layer> => {
  const intensity = Math.min(1, Math.max(0, weather.intensity));
  const isMuffled = weather.timeOfDay === "indoor";
  const layer = (recording: string, level: number): Array<Layer> => [
    { key: `${recording}:${isMuffled}`, recording, level, isMuffled },
  ];

  switch (weather.type) {
    case "rain":
    case "bloodRain":
      return intensity > 0.6
        ? layer("rain-heavy", 0.6 + intensity * 0.6)
        : layer("rain", 0.5 + intensity);
    case "storm":
      return layer("storm", 0.5 + intensity * 0.7);
    case "wind":
      return layer("wind", 0.3 + intensity);
    case "snow":
      return layer("wind", 0.2 + intensity * 0.4);
    case "fog":
      return layer("wind", 0.2);
  }
  // les grillons se taisent sous la pluie
  return weather.timeOfDay === "night" ? layer("night", 0.9) : [];
};
