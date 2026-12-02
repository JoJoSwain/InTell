import { describe, expect, it } from "vitest";
import { scheduleSwells, swellBusLevels } from "./swellSchedule";
import { SWELL_LIFT_DB } from "./soundFeatures";

describe("swellSchedule", () => {
  it("lifts +6 dB from ducked, never above unducked", () => {
    const { baseDb, unduckedDb, peakDb } = swellBusLevels({
      userMusicGainDb: 0,
      narrationActive: true,
    });
    // unducked −8, duck −10 → base −18; peak min(−8, −12) = −12
    expect(unduckedDb).toBe(-8);
    expect(baseDb).toBe(-18);
    expect(peakDb).toBe(baseDb + SWELL_LIFT_DB);
    expect(peakDb).toBeLessThanOrEqual(unduckedDb);
  });

  it("schedules upcoming marks from fromPositionMs on the audio clock", () => {
    const segs = scheduleSwells({
      swellCuesMs: [1000, 5000, 9000],
      narrationStartSec: 100,
      fromPositionMs: 4000,
      userMusicGainDb: 0,
    });
    expect(segs.map((s) => s.markMs)).toEqual([5000, 9000]);
    expect(segs[0]?.startSec).toBe(105);
  });
});
