/**
 * Narration swell points (SOUND-V2 Part 3 / ADR 0009).
 * Pure schedule math — engine applies automation on a dedicated swell GainNode
 * (unity normally), never on the music-bus ducking node.
 */

import {
  SWELL_ATTACK_MS,
  SWELL_HOLD_MS,
  SWELL_LIFT_DB,
  SWELL_RELEASE_MS,
} from "./soundFeatures";
import { DUCK_AMOUNT_DB } from "./DuckingPolicy";

export type SwellSegment = {
  /** Narration mark (ms from start of version). */
  markMs: number;
  /** Audio-clock time when attack begins. */
  startSec: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  /**
   * Relative lift on the swell GainNode (dB above unity).
   * `min(SWELL_LIFT_DB, current duck amount)` so the audible bus never exceeds unducked.
   */
  liftDb: number;
};

/** Lift capped by how much ducking is in effect (never above unducked). */
export function swellLiftDb(narrationActive: boolean): number {
  if (!narrationActive) return 0;
  const duckAmount = Math.abs(DUCK_AMOUNT_DB.music ?? 0);
  return Math.min(SWELL_LIFT_DB, duckAmount);
}

/**
 * Upcoming swell segments for a narration play starting at `narrationStartSec`
 * (audio clock), from `fromPositionMs` onward.
 */
export function scheduleSwells(input: {
  swellCuesMs: readonly number[];
  narrationStartSec: number;
  fromPositionMs: number;
  narrationActive?: boolean;
}): SwellSegment[] {
  const liftDb = swellLiftDb(input.narrationActive !== false);
  if (!(liftDb > 0)) return [];

  const out: SwellSegment[] = [];
  for (const markMs of input.swellCuesMs) {
    if (!(markMs >= input.fromPositionMs)) continue;
    out.push({
      markMs,
      startSec: input.narrationStartSec + markMs / 1000,
      attackMs: SWELL_ATTACK_MS,
      holdMs: SWELL_HOLD_MS,
      releaseMs: SWELL_RELEASE_MS,
      liftDb,
    });
  }
  return out;
}
