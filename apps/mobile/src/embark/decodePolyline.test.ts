import { decodePolyline } from "./decodePolyline";

/**
 * Google's documented sample:
 * (38.5, -120.2) → (40.7, -120.95) → (43.252, -126.453)
 * encoded as `_p~iF~ps|U_ulLnnqC_mqNvxq`@`
 */
const GOOGLE_SAMPLE = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

test("decodes Google's sample polyline", () => {
  const points = decodePolyline(GOOGLE_SAMPLE);
  expect(points).toHaveLength(3);
  expect(points[0]?.latitude).toBeCloseTo(38.5, 4);
  expect(points[0]?.longitude).toBeCloseTo(-120.2, 4);
  expect(points[1]?.latitude).toBeCloseTo(40.7, 4);
  expect(points[1]?.longitude).toBeCloseTo(-120.95, 4);
  expect(points[2]?.latitude).toBeCloseTo(43.252, 4);
  expect(points[2]?.longitude).toBeCloseTo(-126.453, 4);
});

test("empty string yields no points", () => {
  expect(decodePolyline("")).toEqual([]);
});
