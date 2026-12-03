/**
 * Grove bar clock (SOUND-V2 Part 3 / ADR 0009).
 * Pure helpers — no engine; director passes audio-clock seconds.
 */

export const WHOLE_BAR_TOLERANCE_MS = 20;

export function barDurationSec(
  tempoBpm: number,
  meterBeats: number = 4,
): number | null {
  if (!(tempoBpm > 0) || !(meterBeats > 0)) return null;
  return (60 / tempoBpm) * meterBeats;
}

/**
 * Next bar boundary at or after `nowSec`, relative to loop-group `anchorSec`.
 * Without a usable tempo, returns `nowSec` (immediate start).
 */
export function nextBarBoundarySec(input: {
  anchorSec: number;
  nowSec: number;
  tempoBpm?: number | null;
  meterBeats?: number | null;
}): number {
  const meter = input.meterBeats ?? 4;
  const bar = input.tempoBpm != null ? barDurationSec(input.tempoBpm, meter) : null;
  if (bar == null || !(bar > 0)) return input.nowSec;
  const elapsed = input.nowSec - input.anchorSec;
  if (elapsed <= 0) return input.anchorSec;
  const bars = Math.ceil(elapsed / bar - 1e-9);
  return input.anchorSec + bars * bar;
}

/**
 * Bar phase in [0, bars) relative to the loop anchor (0 = on the bar).
 * Null when tempo is unusable.
 */
export function barPhase(input: {
  anchorSec: number;
  whenSec: number;
  tempoBpm?: number | null;
  meterBeats?: number | null;
}): number | null {
  const meter = input.meterBeats ?? 4;
  const bar = input.tempoBpm != null ? barDurationSec(input.tempoBpm, meter) : null;
  if (bar == null || !(bar > 0)) return null;
  const elapsed = input.whenSec - input.anchorSec;
  if (elapsed <= 0) return 0;
  const phase = (elapsed / bar) % 1;
  return phase < 1e-9 || phase > 1 - 1e-9 ? 0 : phase;
}

/** Ideal PCM sample count for `bars` at `tempoBpm` / `meterBeats` and `sampleRate`. */
export function exactBarSampleCount(input: {
  bars: number;
  tempoBpm: number;
  meterBeats?: number;
  sampleRate: number;
}): number | null {
  const bar = barDurationSec(input.tempoBpm, input.meterBeats ?? 4);
  if (bar == null || !(input.bars > 0) || !(input.sampleRate > 0)) return null;
  return Math.round(input.bars * bar * input.sampleRate);
}

/**
 * Target sample count for padding a music loop to whole bars, or null when
 * the buffer is farther than `maxDeltaMs` from any whole-bar length (do not
 * touch narration / beds / accents).
 */
export function musicLoopPadTargetSamples(input: {
  lengthSamples: number;
  sampleRate: number;
  tempoBpm: number;
  meterBeats?: number;
  maxDeltaMs?: number;
  maxBars?: number;
}): number | null {
  if (!(input.lengthSamples > 0) || !(input.sampleRate > 0)) return null;
  const bar = barDurationSec(input.tempoBpm, input.meterBeats ?? 4);
  if (bar == null || !(bar > 0)) return null;
  const maxBars = input.maxBars ?? 16;
  const bars = Math.max(
    1,
    Math.min(maxBars, Math.round(input.lengthSamples / (bar * input.sampleRate))),
  );
  const target = Math.round(bars * bar * input.sampleRate);
  if (target === input.lengthSamples) return target;
  const maxDeltaSamples =
    ((input.maxDeltaMs ?? 50) / 1000) * input.sampleRate;
  if (Math.abs(target - input.lengthSamples) > maxDeltaSamples) return null;
  return target;
}

/** True when duration is a whole number of bars (± tolMs). */
export function isWholeBarsDurationMs(
  durationMs: number,
  tempoBpm: number,
  meterBeats: number = 4,
  tolMs: number = WHOLE_BAR_TOLERANCE_MS,
): boolean {
  const bar = barDurationSec(tempoBpm, meterBeats);
  if (bar == null || !(durationMs > 0)) return false;
  const barMs = bar * 1000;
  const nearest = Math.round(durationMs / barMs) * barMs;
  return Math.abs(durationMs - nearest) <= tolMs;
}
