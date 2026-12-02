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
