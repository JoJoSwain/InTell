import { describe, expect, it } from "vitest";
import {
  barDurationSec,
  isWholeBarsDurationMs,
  nextBarBoundarySec,
} from "./barClock";

describe("barClock", () => {
  it("computes bar length from tempo and meter", () => {
    // 60 BPM 4/4 → 4 s per bar
    expect(barDurationSec(60, 4)).toBe(4);
    // 72 BPM 4/4 → 3.333… s
    expect(barDurationSec(72, 4)).toBeCloseTo((60 / 72) * 4, 6);
    expect(barDurationSec(0)).toBeNull();
  });

  it("nextBarBoundarySec lands on bar lines; no tempo → immediate", () => {
    expect(
      nextBarBoundarySec({
        anchorSec: 10,
        nowSec: 10,
        tempoBpm: 60,
        meterBeats: 4,
      }),
    ).toBe(10);
    expect(
      nextBarBoundarySec({
        anchorSec: 10,
        nowSec: 11,
        tempoBpm: 60,
        meterBeats: 4,
      }),
    ).toBe(14);
    expect(
      nextBarBoundarySec({
        anchorSec: 10,
        nowSec: 14,
        tempoBpm: 60,
        meterBeats: 4,
      }),
    ).toBe(14);
    expect(
      nextBarBoundarySec({
        anchorSec: 10,
        nowSec: 12.5,
        tempoBpm: null,
      }),
    ).toBe(12.5);
  });

  it("isWholeBarsDurationMs tolerates ±20 ms", () => {
    // 60 BPM 4/4, 8 bars = 32000 ms
    expect(isWholeBarsDurationMs(32_000, 60, 4)).toBe(true);
    expect(isWholeBarsDurationMs(32_015, 60, 4)).toBe(true);
    expect(isWholeBarsDurationMs(32_025, 60, 4)).toBe(false);
  });
});
