import { formatDuration } from "./format-duration";

test.each([
  [0, "0:00"],
  [75.9, "1:15"],
  [3700, "1:01:40"],
])("%s secondes : %s", (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text);
});
