/**
 * Narration swell points (SOUND-V2 Part 3 / ADR 0009).
 * Pure schedule math — engine applies AudioParam automation on the music bus.
 */

import {
  SWELL_ATTACK_MS,
  SWELL_HOLD_MS,
  SWELL_LIFT_DB,
  SWELL_RELEASE_MS,
} from "./soundFeatures";
import { BUS_DEFAULT_DB, DUCK_AMOUNT_DB } from "./DuckingPolicy";

export type SwellSegment = {
  /** Narration mark (ms from start of version). */
  markMs: number;
  /** Audio-clock time when attack begins. */
  startSec: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  /** Absolute music-bus target during the hold (dB). */
  peakDb: number;
  /** Music-bus level before the swell (ducked, with user offset). */
  baseDb: number;
  /** Cap (unducked music + user offset). */
  unduckedDb: number;
};

/**
 * Music bus dB with duck + user slider; swell lifts from ducked toward unducked.
 */
export function swellBusLevels(input: {
  userMusicGainDb: number;
  narrationActive: boolean;
}): { baseDb: number; unduckedDb: number; peakDb: number } {
  const unduckedDb = BUS_DEFAULT_DB.music + input.userMusicGainDb;
  const duck = input.narrationActive ? (DUCK_AMOUNT_DB.music ?? 0) : 0;
  const baseDb = unduckedDb + duck;
  const peakDb = Math.min(unduckedDb, baseDb + SWELL_LIFT_DB);
  return { baseDb, unduckedDb, peakDb };
}

/**
 * Upcoming swell segments for a narration play starting at `narrationStartSec`
 * (audio clock), from `fromPositionMs` onward.
 */
export function scheduleSwells(input: {
  swellCuesMs: readonly number[];
  narrationStartSec: number;
  fromPositionMs: number;
  userMusicGainDb: number;
  narrationActive?: boolean;
}): SwellSegment[] {
  const levels = swellBusLevels({
    userMusicGainDb: input.userMusicGainDb,
    narrationActive: input.narrationActive !== false,
  });
  if (!(levels.peakDb > levels.baseDb)) return [];

  const out: SwellSegment[] = [];
  for (const markMs of input.swellCuesMs) {
    if (!(markMs >= input.fromPositionMs)) continue;
    out.push({
      markMs,
      startSec: input.narrationStartSec + markMs / 1000,
      attackMs: SWELL_ATTACK_MS,
      holdMs: SWELL_HOLD_MS,
      releaseMs: SWELL_RELEASE_MS,
      peakDb: levels.peakDb,
      baseDb: levels.baseDb,
      unduckedDb: levels.unduckedDb,
    });
  }
  return out;
}
