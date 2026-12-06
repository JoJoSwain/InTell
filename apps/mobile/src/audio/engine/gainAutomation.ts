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
 * A gain or a pan. Pan is signed and settles at 0, so a hold must not
 * clamp the way a gain ramp does.
 */
type AutomatableParam = {
  value: number;
  cancelScheduledValues(startTime: number): void;
  cancelAndHoldAtTime?(startTime: number): void;
  setValueAtTime(value: number, startTime: number): void;
};

/**
 * Drop a curve this process still has running, and hold the rendered value.
 *
 * react-native-audio-api 1.0.1 keys a curve by its start. cancel at `now`
 * leaves that curve, and the next setValueCurve or linearRamp throws.
 * Cancel from the curve's startSec, then setValueAtTime(param.value, now).
 * param.value is the last rendered sample, including a negative pan.
 * With no running curve, cancelAndHoldAtTime(now) keeps events before `now`.
 */
export function cancelActiveCurveAndHold(
  param: AutomatableParam,
  now: number,
): void {
  const curve = gainCurves.get(param);
  if (curve && curve.endSec > now) {
    const held = param.value;
    param.cancelScheduledValues(curve.startSec);
    gainCurves.delete(param);
    param.setValueAtTime(held, now);
    return;
  }
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(now);
    return;
  }
  param.cancelScheduledValues(now);
}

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
 * Click-free gain change. The running-curve cancel and hold live in
 * cancelActiveCurveAndHold, shared with foundation wobble.
 */
export function rampGainHeld(
  param: GainParam,
  currentTime: number,
  target: number,
  rampMs: number,
): void {
  const now = currentTime;
  const safe = Math.max(target, 0.0001);
  cancelActiveCurveAndHold(param, now);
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
