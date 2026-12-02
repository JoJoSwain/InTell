import { describe, expect, it } from "vitest";
import { scheduleSwells, swellLiftDb } from "./swellSchedule";
import { SWELL_LIFT_DB } from "./soundFeatures";
import { DUCK_AMOUNT_DB } from "./DuckingPolicy";

describe("swellSchedule", () => {
  it("caps lift by duck amount so it never exceeds unducked", () => {
    const duck = Math.abs(DUCK_AMOUNT_DB.music ?? 0);
    expect(swellLiftDb(true)).toBe(Math.min(SWELL_LIFT_DB, duck));
    expect(swellLiftDb(true)).toBeLessThanOrEqual(duck);
    expect(swellLiftDb(false)).toBe(0);
  });

  it("schedules upcoming marks from fromPositionMs on the audio clock", () => {
    const segs = scheduleSwells({
      swellCuesMs: [1000, 5000, 9000],
      narrationStartSec: 100,
      fromPositionMs: 4000,
    });
    expect(segs.map((s) => s.markMs)).toEqual([5000, 9000]);
    expect(segs[0]?.startSec).toBe(105);
    expect(segs[0]?.liftDb).toBe(swellLiftDb(true));
  });
});
