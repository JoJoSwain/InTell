import { formatEmbarkDistance, formatEmbarkDuration } from "./formatEmbarkDistance";

test("short distances use feet", () => {
  expect(formatEmbarkDistance(30)).toBe("98 ft");
});

test("longer distances use miles", () => {
  expect(formatEmbarkDistance(500)).toMatch(/mi/);
  expect(formatEmbarkDistance(20_000)).toMatch(/mi/);
});

test("duration formats minutes and hours", () => {
  expect(formatEmbarkDuration(90)).toBe("2 min");
  expect(formatEmbarkDuration(3600)).toBe("1 hr");
  expect(formatEmbarkDuration(5400)).toBe("1 hr 30 min");
});
