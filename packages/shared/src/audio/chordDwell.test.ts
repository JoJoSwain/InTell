import { describe, expect, it } from "vitest";
import { chooseChord, chordMix } from "./chord";
import { GROVE_BUFFER_M } from "../geo/groveShape";
import { CHORD_SWITCH_HYSTERESIS_P } from "./soundFeatures";

/**
 * Path that oscillates ±3 m about the midpoint between a leaf and a branch
 * must not flip-flop under Δp ≥ 0.1 (dwell is tested in director; this locks
 * the geometric midpoint behaviour).
 */
describe("chord hysteresis on ±3 m oscillation", () => {
  const branch = {
    id: "branch",
    tier: "branch" as const,
    lat: 40,
    lng: -111,
    radiusM: 10.67,
  };
  // Place leaf so centres are ~50 m apart (branch R 45.72 + leaf R 30.48 overlap).
  const dLng = 50 / (111_320 * Math.cos((40 * Math.PI) / 180));
  const leaf = {
    id: "leaf",
    tier: "leaf" as const,
    lat: 40,
    lng: -111 + dLng,
    radiusM: 10.67,
  };

  it("keeps current when Δp < 0.1 at the midpoint ±3 m", () => {
    const midLng = -111 + dLng / 2;
    const mPerDegLng = 111_320 * Math.cos((40 * Math.PI) / 180);
    const dLng3 = 3 / mPerDegLng;

    let current: string | null = "leaf";
    for (const offset of [0, dLng3, -dLng3, dLng3, -dLng3, 0]) {
      const listener = { lat: 40, lng: midLng + offset };
      const next = chooseChord({
        listener,
        eligible: [branch, leaf],
        currentId: current,
      });
      const leafP = chordMix(listener, leaf).p;
      const branchP = chordMix(listener, branch).p;
      if (Math.abs(leafP - branchP) < CHORD_SWITCH_HYSTERESIS_P) {
        expect(next).toBe(current);
      }
      current = next;
    }
    // Still inside both buffer circles at midpoint
    expect(
      chordMix({ lat: 40, lng: midLng }, leaf).distanceM,
    ).toBeLessThan(GROVE_BUFFER_M.leaf);
  });
});
