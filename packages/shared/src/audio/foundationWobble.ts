/**
 * Foundation turn-wobble kick maths (SOUND-V2 Part 3 / ADR 0009).
 * Engine applies the curve via setValueCurveAtTime — no per-frame JS.
 */

import {
  FOUNDATION_WOBBLE_DEADBAND_DEG,
  FOUNDATION_WOBBLE_MAX_PAN,
  FOUNDATION_WOBBLE_MIN_PAN,
  FOUNDATION_WOBBLE_SCALE,
  FOUNDATION_WOBBLE_SETTLE_MS,
} from "./soundFeatures";

export type FoundationWobbleKick = {
  /** Signed peak pan (−1…1), direction of the turn. */
  peakPan: number;
  settleMs: number;
};

/** Shortest signed turn from `fromDeg` to `toDeg` (−180…180]. */
export function shortestTurnDeg(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

/**
 * Kick from a heading delta (degrees, shortest signed turn).
 * Returns null when under the deadband or peak would be ~0.
 */
export function foundationWobbleKick(turnDeg: number): FoundationWobbleKick | null {
  const mag = Math.abs(turnDeg);
  if (!(mag >= FOUNDATION_WOBBLE_DEADBAND_DEG)) return null;
  const sign = turnDeg >= 0 ? 1 : -1;
  const peak =
    Math.min(
      FOUNDATION_WOBBLE_MAX_PAN,
      Math.max(
        FOUNDATION_WOBBLE_MIN_PAN,
        FOUNDATION_WOBBLE_SCALE * (mag / 90),
      ),
    ) * sign;
  if (!(Math.abs(peak) > 0)) return null;
  return { peakPan: peak, settleMs: FOUNDATION_WOBBLE_SETTLE_MS };
}

export function foundationWobbleAllowed(input: {
  route: "headphones" | "speaker" | "external";
  reduceMotion: boolean;
}): boolean {
  if (input.reduceMotion) return false;
  if (input.route === "speaker") return false;
  return true;
}

/**
 * Damped swing pan curve from `fromPan` toward `peakPan`, past centre, settle at 0.
 * One–two swings within settleMs. Suitable for AudioParam.setValueCurveAtTime.
 */
export function foundationWobblePanCurve(input: {
  fromPan: number;
  peakPan: number;
  settleMs: number;
  /** Samples in the curve (≥2). */
  sampleCount?: number;
}): Float32Array {
  const n = Math.max(2, input.sampleCount ?? 64);
  const out = new Float32Array(n);
  const from = Math.max(-1, Math.min(1, input.fromPan));
  const peak = Math.max(-1, Math.min(1, input.peakPan));
  // Two half-cycles of a damped sine, biased from `from` toward `peak` then through 0.
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const damp = Math.exp(-3.2 * t);
    const swing = Math.sin(t * Math.PI * 2) * peak * damp;
    // Blend out the starting offset over the first quarter.
    const fromBlend = from * (1 - Math.min(1, t / 0.25));
    out[i] = Math.max(-1, Math.min(1, fromBlend + swing));
  }
  out[n - 1] = 0;
  return out;
}
