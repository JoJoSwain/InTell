import { foundationWobblePanCurve } from "@intell/shared";
import {
  cancelActiveCurveAndHold,
  equalPowerCurve,
  rampGainHeld,
  scheduleValueCurve,
} from "./gainAutomation";

/**
 * Models react-native-audio-api 1.0.1's control queue:
 * a curve is keyed by its start time, cancelAndHoldAtTime does not remove
 * it, and an in-progress curve still rejects setValueAtTime / linearRamp.
 */
function curveParam(start: number, end: number) {
  const curve = { start, end, active: true };
  const calls: string[] = [];
  const param = {
    value: 0.42,
    setValueCurveAtTime(_values: Float32Array, t: number, duration: number) {
      curve.start = t;
      curve.end = t + duration;
      curve.active = true;
      calls.push(`curve ${t}`);
    },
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
    const { param, calls } = curveParam(now - 1, now + 2.636);
    scheduleValueCurve(param, new Float32Array([0.0001, 0.42]), now - 1, 3.636);
    expect(() => rampGainHeld(param as never, now, 0.2, 1000)).not.toThrow();
    expect(calls.some((c) => c.startsWith("set 0.42@"))).toBe(true);
    const setAt = calls.findIndex((c) => c.startsWith("set "));
    const rampAt = calls.findIndex((c) => c.startsWith("ramp "));
    expect(setAt).toBeGreaterThanOrEqual(0);
    expect(rampAt).toBeGreaterThan(setAt);
    expect(calls.some((c) => c.startsWith("hold "))).toBe(false);
    expect(calls.some((c) => c === "cancel 0")).toBe(false);
  });

  it("a future-scheduled call keeps earlier automation intact", () => {
    const events = [{ kind: "set", t: 10 }];
    const param = {
      value: 0.5,
      cancelAndHoldAtTime(t: number) {
        for (let i = events.length - 1; i >= 0; i -= 1) {
          const event = events[i];
          if (event && event.t >= t) events.splice(i, 1);
        }
      },
      cancelScheduledValues(t: number) {
        for (let i = events.length - 1; i >= 0; i -= 1) {
          const event = events[i];
          if (event && event.t >= t) events.splice(i, 1);
        }
      },
      setValueAtTime(_v: number, t: number) {
        events.push({ kind: "set", t });
      },
      linearRampToValueAtTime(_v: number, t: number) {
        events.push({ kind: "ramp", t });
      },
    };
    rampGainHeld(param as never, 20, 0.2, 0);
    expect(events.some((event) => event.t === 10)).toBe(true);
    expect(events.some((event) => event.t === 20)).toBe(true);
  });

  it("a crossfade interrupted mid-curve does not throw", () => {
    const now = 10;
    const { param, calls } = curveParam(now - 0.5, now + 3);
    scheduleValueCurve(param, equalPowerCurve(0.0001, 0.8), now - 0.5, 3.5);
    expect(() => rampGainHeld(param as never, now, 0.3, 1000)).not.toThrow();
    expect(calls).toContain("cancel 9.5");
    expect(calls.some((c) => c === "cancel 0")).toBe(false);
  });
});

describe("foundation wobble kicks", () => {
  it("rapid successive heading kicks never throw, and pan ends at the last settle", () => {
    let active: { start: number; end: number; values: Float32Array } | null =
      null;
    let value = 0.35;
    const calls: string[] = [];
    const param = {
      get value() {
        return value;
      },
      set value(next: number) {
        value = next;
      },
      setValueCurveAtTime(values: Float32Array, t: number, duration: number) {
        if (active && t < active.end) {
          throw new Error(
            `SetValueCurveAtTime at ${t} conflicts with a curve from ${active.start} to ${active.end}`,
          );
        }
        active = { start: t, end: t + duration, values };
        calls.push(`curve ${t}`);
      },
      cancelScheduledValues(t: number) {
        calls.push(`cancel ${t}`);
        if (active && t <= active.start) active = null;
      },
      setValueAtTime(v: number, t: number) {
        calls.push(`set ${v}@${t}`);
        if (active && t >= active.start && t < active.end) {
          throw new Error(`SetValueAtTime at ${t} conflicts with a curve`);
        }
        value = v;
      },
    };

    const kick = (now: number, peakPan: number) => {
      const fromPan = param.value;
      cancelActiveCurveAndHold(param, now);
      const curve = foundationWobblePanCurve({
        fromPan,
        peakPan,
        settleMs: 3000,
        sampleCount: 64,
      });
      scheduleValueCurve(param, curve, now, 3);
    };

    expect(() => {
      kick(10, 0.4);
      kick(10.25, -0.6);
    }).not.toThrow();
    expect(calls).toContain("cancel 10");
    expect(calls.some((c) => c === "cancel 0")).toBe(false);
    const settled = active as { values: Float32Array; end: number } | null;
    expect(settled?.end).toBeCloseTo(13.25);
    expect(settled?.values[settled.values.length - 1]).toBe(0);
  });
});
