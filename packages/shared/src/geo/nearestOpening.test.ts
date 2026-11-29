import { describe, expect, it } from "vitest";
import { nearestOpening } from "./nearestOpening";

const origin = { lat: 40.96, lng: -111.93 };

describe("nearestOpening", () => {
  it("returns null for an empty list", () => {
    expect(nearestOpening(origin, [])).toBeNull();
  });

  it("picks the closest opening", () => {
    const near = {
      groveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
      lat: 40.961,
      lng: -111.929,
    };
    const far = {
      groveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000002",
      lat: 41.5,
      lng: -112.5,
    };
    expect(nearestOpening(origin, [far, near])).toEqual(near);
  });

  it("breaks equal distance by groveId ascending", () => {
    const a = {
      groveId: "aaaaaaaa-bbbb-4ccc-8ddd-00000000000a",
      lat: 40.97,
      lng: -111.93,
    };
    const b = {
      groveId: "aaaaaaaa-bbbb-4ccc-8ddd-00000000000b",
      lat: 40.95,
      lng: -111.93,
    };
    // Same latitude delta north/south → same distance; lower id wins.
    expect(nearestOpening(origin, [b, a])).toEqual(a);
    expect(nearestOpening(origin, [a, b])).toEqual(a);
  });
});
