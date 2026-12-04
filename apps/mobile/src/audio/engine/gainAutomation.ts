import type { GainNode } from "react-native-audio-api";

type GainParam = GainNode["gain"];

type CurveParam = {
  setValueCurveAtTime(
    values: Float32Array,
    startTime: number,
    duration: number,
  ): void;
};

type GainCurveSpan = { startSec: number; endSec: number };

/** Curves this process scheduled. The library does not expose them. */
const gainCurves = new WeakMap<object, GainCurveSpan>();

/**
 * Record a setValueCurveAtTime so a later ramp can cancel that curve
 * without wiping earlier automation.
 */
export function scheduleValueCurve(
  param: CurveParam,
  values: Float32Array,
  startSec: number,
  durationSec: number,
): void {
  param.setValueCurveAtTime(values, startSec, durationSec);
  gainCurves.set(param, { startSec, endSec: startSec + durationSec });
}

/**
 * Click-free gain change.
 *
 * react-native-audio-api 1.0.1: cancelAndHoldAtTime does not truncate an
 * in-progress setValueCurve. The control queue keys a curve by its start,
 * so cancel at `now` leaves it and the next linearRamp throws. When a curve
 * we scheduled is still running, cancel from that curve's startSec.
 * Otherwise keep cancelAndHoldAtTime(now), which leaves events before `now`.
 *
 * param.value is the last rendered intrinsic sample (AudioParam::getValue).
 * While a curve is playing, the render queue writes that sample from the
 * curve, so it is the in-progress level.
 */
export function rampGainHeld(
  param: GainParam,
  currentTime: number,
  target: number,
  rampMs: number,
): void {
  const now = currentTime;
  const safe = Math.max(target, 0.0001);
  const curve = gainCurves.get(param);
  if (curve && curve.endSec > now) {
    param.cancelScheduledValues(curve.startSec);
    gainCurves.delete(param);
  } else if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
  }
  if (rampMs <= 0) {
    param.setValueAtTime(safe, now);
    return;
  }
  const held = Math.max(param.value, 0.0001);
  param.setValueAtTime(held, now);
  param.linearRampToValueAtTime(safe, now + rampMs / 1000);
}

/** Equal-power crossfade curves into Float32Arrays for setValueCurveAtTime. */
export function equalPowerCurve(
  fromLinear: number,
  toLinear: number,
  steps = 32,
): Float32Array {
  const values = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Equal-power blend between from and to.
    const a = Math.cos((t * Math.PI) / 2);
    const b = Math.sin((t * Math.PI) / 2);
    values[i] = Math.max(0.0001, fromLinear * a + toLinear * b);
  }
  return values;
}
