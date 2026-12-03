import { describe, expect, it } from "vitest";
import { GROVE_BUFFER_M } from "./groveShape";
import { musicBoundaryHull } from "./musicHull";
import { distanceMeters, pointInPolygon } from "./polygon";

describe("musicBoundaryHull", () => {
  it("returns null for empty input", () => {
    expect(musicBoundaryHull([])).toBeNull();
  });

  it("covers both disks and the gap between non-touching circles", () => {
    // Leaf R=30.48; place centres 80 m apart → gap ≈ 19 m between disks.
    const a = { id: "a", tier: "leaf" as const, lat: 40.0, lng: -111.0 };
    const eastM = 80;
    const dLng = eastM / (111_320 * Math.cos((40 * Math.PI) / 180));
    const b = {
      id: "b",
      tier: "leaf" as const,
      lat: 40.0,
      lng: -111.0 + dLng,
    };
    const gap =
      distanceMeters(a, b) - GROVE_BUFFER_M.leaf - GROVE_BUFFER_M.leaf;
    expect(gap).toBeGreaterThan(10);

    const hull = musicBoundaryHull([a, b]);
    expect(hull).not.toBeNull();
    const mid = {
      lat: 40.0,
      lng: -111.0 + dLng / 2,
    };
    expect(pointInPolygon(mid, hull!)).toBe(true);
    // Far outside still out
    expect(
      pointInPolygon({ lat: 40.0, lng: -111.0 + dLng * 3 }, hull!),
    ).toBe(false);
  });
});
