import type { TimeOfDay, WeatherType } from "../weather-types";
import { BUILTIN_AMBIENCES, rain, storm, Voice, wind } from "./synth";

export type HeardWeather = {
  type: WeatherType;
  intensity: number;
  timeOfDay: TimeOfDay;
};

type Layer = {
  /** Change quand le son doit être refait. */
  key: string;
  /** Entendu de l'intérieur : étouffé par les murs. */
  isMuffled: boolean;
  create: (ctx: BaseAudioContext) => Voice;
};

const night = BUILTIN_AMBIENCES.find(({ id }) => id === "night")!;

/** Ce que l'on entend du temps qu'il fait ; vide : rien. */
export const getWeatherLayers = (weather: HeardWeather): Array<Layer> => {
  const intensity = Math.min(1, Math.max(0, weather.intensity));
  // par paliers : bouger le curseur ne relance pas le son à chaque pixel
  const level = Math.round(intensity * 5) / 5;
  const isMuffled = weather.timeOfDay === "indoor";
  const layers: Array<Layer> = [];
  const add = (name: string, create: Layer["create"]) =>
    layers.push({ key: `${name}:${level}:${isMuffled}`, isMuffled, create });

  switch (weather.type) {
    case "rain":
    case "bloodRain":
      add("rain", (ctx) => rain(ctx, level));
      break;
    case "storm":
      add("storm", (ctx) => storm(ctx, level));
      break;
    case "wind":
      add("wind", (ctx) => wind(ctx, level));
      break;
    case "snow":
      add("snow", (ctx) => wind(ctx, level * 0.5));
      break;
    case "fog":
      add("fog", (ctx) => wind(ctx, 0.1));
      break;
  }
  // les grillons se taisent sous la pluie
  if (weather.timeOfDay === "night" && layers.length === 0) {
    layers.push({ key: "night", isMuffled: false, create: night.create });
  }
  return layers;
};
