/**
 * Foundation turn-wobble kick maths (SOUND-V2 Part 3 / ADR 0009).
 * Engine schedules AudioParam automation — no per-frame JS.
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
