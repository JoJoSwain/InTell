import type { GainNode } from "react-native-audio-api";

type GainParam = GainNode["gain"];

/**
 * Click-free gain change.
 *
 * react-native-audio-api 1.0.1: cancelAndHoldAtTime does not truncate an
 * in-progress setValueCurve. The host object forwards it to
 * cancelScheduledValues, and that only drops events whose automation time
 * is >= the cancel time. A curve is keyed by its start, so one that has
 * already begun stays on the control queue and the next linearRamp throws
 * ("conflicts with an existing curve event"). Cancel from time 0 so the
 * curve event itself is removed.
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
  param.cancelScheduledValues(0);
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
