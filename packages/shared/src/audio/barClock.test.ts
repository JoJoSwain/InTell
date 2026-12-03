import { describe, expect, it } from "vitest";
import {
  barDurationSec,
  isWholeBarsDurationMs,
  musicLoopPadTargetSamples,
  nextBarBoundarySec,
} from "./barClock";
import { MUSIC_PAD_MAX_DELTA_MS } from "./soundFeatures";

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

  it("musicLoopPadTargetSamples pads the 22-sample Home Grove kit gap only", () => {
    // 66 BPM 4/4 → bar = 3.636… s; 4 bars ≈ 698182 samples at 48 kHz.
    expect(
      musicLoopPadTargetSamples({
        lengthSamples: 698_160,
        sampleRate: 48_000,
        tempoBpm: 66,
        meterBeats: 4,
        maxDeltaMs: MUSIC_PAD_MAX_DELTA_MS,
      }),
    ).toBe(698_182);

    // ~37 s narration (~10 bars at 66 BPM) is far past 50 ms — leave alone.
    expect(
      musicLoopPadTargetSamples({
        lengthSamples: Math.round(37 * 48_000),
        sampleRate: 48_000,
        tempoBpm: 66,
        meterBeats: 4,
        maxDeltaMs: MUSIC_PAD_MAX_DELTA_MS,
      }),
    ).toBeNull();
  });
});
