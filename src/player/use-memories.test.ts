import { formatSessionDate } from "./use-memories";

it("écrit la date d'une séance comme on la dit", () => {
  const today = new Date(2026, 11, 29);
  expect(formatSessionDate("2026-11-14", today)).toBe("14 novembre");
  expect(formatSessionDate("2026-05-01", today)).toBe("1er mai");
  expect(formatSessionDate("2025-12-06", today)).toBe("6 décembre 2025");
});
