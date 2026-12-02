import { describe, expect, it } from "vitest";
import {
  foundationWobbleAllowed,
  foundationWobbleKick,
} from "./foundationWobble";

describe("foundationWobble", () => {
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
});
