import { PackIndexEntry } from "@intell/shared";
import {
  findNearestIndexOpening,
  openingsFromIndex,
} from "./packHelpers";

const A = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const B = "aaaaaaaa-bbbb-4ccc-8ddd-000000000002";

function entry(
  id: string,
  opening?: { lat: number; lng: number },
): PackIndexEntry {
  return PackIndexEntry.parse({
    scope: "grove",
    id,
    version: 1,
    manifestPath: `grove/${id}/v1/manifest.json`,
    manifestSha256: "a".repeat(64),
    bytesTotal: 10,
    name: { en: id.slice(0, 8) },
    bbox: [-112, 40, -111, 41],
    opening,
  });
}

test("openingsFromIndex skips rows without opening", () => {
  const rows = openingsFromIndex([
    entry(A, { lat: 40.96, lng: -111.93 }),
    entry(B),
  ]);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.groveId).toBe(A);
});

test("findNearestIndexOpening picks closest", () => {
  const nearest = findNearestIndexOpening(
    { lat: 40.96, lng: -111.93 },
    [
      entry(A, { lat: 41.5, lng: -112.5 }),
      entry(B, { lat: 40.961, lng: -111.929 }),
    ],
  );
  expect(nearest?.groveId).toBe(B);
  expect(nearest?.straightDistanceM).toBeGreaterThan(0);
});
