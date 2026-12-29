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

test("la pluie monte avec l'intensité, puis change d'enregistrement", () => {
  const rain = (intensity: number) =>
    getWeatherLayers(weather({ type: "rain", intensity }))[0];
  // bouger le curseur ne relance pas le son
  expect(rain(0.5).key).toBe(rain(0.2).key);
  expect(rain(0.5).level).toBeGreaterThan(rain(0.2).level);
  expect(rain(0.9).recording).toBe("rain-heavy");
});

test("la neige et le brouillard se devinent, le vent s'entend", () => {
  const level = (type: HeardWeather["type"]) =>
    getWeatherLayers(weather({ type }))[0].level;
  expect(level("snow")).toBeLessThan(level("wind"));
  expect(level("fog")).toBeLessThan(level("snow"));
});
