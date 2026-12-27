import { getWeatherLayers, HeardWeather } from "./weather-sound";

const weather = (patch: Partial<HeardWeather>): HeardWeather => ({
  type: "none",
  intensity: 0.5,
  timeOfDay: "day",
  ...patch,
});
const keys = (patch: Partial<HeardWeather>) =>
  getWeatherLayers(weather(patch)).map(({ key }) => key.split(":")[0]);

test("le jour par temps clair, on n'entend rien", () => {
  expect(keys({})).toEqual([]);
  expect(keys({ type: "cloudy" })).toEqual([]);
});

test("les grillons chantent la nuit, sauf quand il pleut", () => {
  expect(keys({ timeOfDay: "night" })).toEqual(["night"]);
  expect(keys({ timeOfDay: "night", type: "rain" })).toEqual(["rain"]);
});

test("à l'intérieur, l'orage est étouffé", () => {
  const [layer] = getWeatherLayers(
    weather({ type: "storm", timeOfDay: "indoor" })
  );
  expect(layer.isMuffled).toBe(true);
});

test("un petit changement d'intensité ne relance pas le son", () => {
  const key = (intensity: number) =>
    getWeatherLayers(weather({ type: "rain", intensity }))[0].key;
  expect(key(0.5)).toBe(key(0.55));
  expect(key(0.2)).not.toBe(key(0.9));
});
