import { describe, expect, it } from "vitest";
import {
  foundationWobbleAllowed,
  foundationWobbleKick,
  foundationWobblePanCurve,
  shortestTurnDeg,
} from "./foundationWobble";

describe("foundationWobble", () => {
  it("shortestTurnDeg wraps across 0°", () => {
    expect(shortestTurnDeg(350, 10)).toBeCloseTo(20, 5);
    expect(shortestTurnDeg(10, 350)).toBeCloseTo(-20, 5);
  });

  it("ignores turns under 5° and scales peak pan", () => {
    expect(foundationWobbleKick(4)).toBeNull();
    const k = foundationWobbleKick(90);
    expect(k?.peakPan).toBeCloseTo(0.2, 5);
    const small = foundationWobbleKick(-45);
    expect(small?.peakPan).toBeCloseTo(-0.1, 5);
    expect(small!.peakPan).toBeLessThan(0);
  });

  it("gates speaker and Reduce Motion", () => {
    expect(
      foundationWobbleAllowed({ route: "headphones", reduceMotion: false }),
    ).toBe(true);
    expect(
      foundationWobbleAllowed({ route: "speaker", reduceMotion: false }),
    ).toBe(false);
    expect(
      foundationWobbleAllowed({ route: "headphones", reduceMotion: true }),
    ).toBe(false);
  });

  it("builds a damped pan curve that starts near fromPan and settles at 0", () => {
    const curve = foundationWobblePanCurve({
      fromPan: 0.05,
      peakPan: 0.2,
      settleMs: 3000,
      sampleCount: 48,
    });
    expect(curve.length).toBe(48);
    expect(curve[0]).toBeCloseTo(0.05, 2);
    expect(curve[curve.length - 1]).toBe(0);
    const mid = curve[Math.floor(curve.length / 4)]!;
    expect(Math.abs(mid)).toBeGreaterThan(0.02);
  });
});
