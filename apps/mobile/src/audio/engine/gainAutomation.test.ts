import { rampGainHeld } from "./gainAutomation";

/**
 * Models react-native-audio-api 1.0.1's control queue:
 * a curve is keyed by its start time, cancelAndHoldAtTime only
 * cancelScheduledValues(now), and an in-progress curve still rejects
 * setValueAtTime / linearRamp (ParamControlQueue::isConflictAtTime).
 */
function curveParam(now: number) {
  const curve = { start: now - 1, end: now + 2.636, active: true };
  const calls: string[] = [];
  const param = {
    value: 0.42,
    cancelAndHoldAtTime(t: number) {
      calls.push(`hold ${t}`);
    },
    cancelScheduledValues(t: number) {
      calls.push(`cancel ${t}`);
      if (t <= curve.start) curve.active = false;
    },
    setValueAtTime(v: number, t: number) {
      calls.push(`set ${v}@${t}`);
      if (curve.active && t >= curve.start && t < curve.end) {
        throw new Error(
          `Cannot schedule event of type SetValueAtTime at time ${t} because it conflicts with an existing curve event from time ${curve.start} to ${curve.end}.`,
        );
      }
    },
    linearRampToValueAtTime(v: number, t: number) {
      calls.push(`ramp ${v}@${t}`);
      if (curve.active && t > curve.start && t < curve.end) {
        throw new Error(
          `Cannot schedule event of type LinearRampToValueAtTime at time ${t} because it conflicts with an existing curve event from time ${curve.start} to ${curve.end}.`,
        );
      }
    },
  };
  return { param, calls };
}

describe("rampGainHeld", () => {
  it("holds the rendered curve sample and ramps without a curve conflict", () => {
    const now = 294;
    const { param, calls } = curveParam(now);
    expect(() => rampGainHeld(param as never, now, 0.2, 1000)).not.toThrow();
    expect(calls.some((c) => c.startsWith("set 0.42@"))).toBe(true);
    const setAt = calls.findIndex((c) => c.startsWith("set "));
    const rampAt = calls.findIndex((c) => c.startsWith("ramp "));
    expect(setAt).toBeGreaterThanOrEqual(0);
    expect(rampAt).toBeGreaterThan(setAt);
    expect(calls.some((c) => c.startsWith("hold "))).toBe(false);
  });
});
