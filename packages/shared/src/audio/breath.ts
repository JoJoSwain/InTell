import {
  BACK_SKIP_MS,
  BREATH_SILENCE_MIN_MS,
  RESUME_MAX_BACK_MS,
  RESUME_MIN_BACK_MS,
} from "./soundFeatures";

/**
 * Suggest breath points at silences of at least BREATH_SILENCE_MIN_MS.
 * `samples` is mono Float32 PCM.
 */
export function suggestBreathPoints(
  samples: Float32Array,
  sampleRate: number,
): number[] {
  if (sampleRate <= 0 || samples.length === 0) return [];
  const minSamples = Math.floor((BREATH_SILENCE_MIN_MS / 1000) * sampleRate);
  const threshold = 0.01;
  const out: number[] = [];
  let silentRun = 0;
  let silentStart = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]!);
    if (a < threshold) {
      if (silentRun === 0) silentStart = i;
      silentRun++;
    } else {
      if (silentRun >= minSamples) {
        const mid = silentStart + Math.floor(silentRun / 2);
        out.push(Math.round((mid / sampleRate) * 1000));
      }
      silentRun = 0;
    }
  }
  if (silentRun >= minSamples) {
    const mid = silentStart + Math.floor(silentRun / 2);
    out.push(Math.round((mid / sampleRate) * 1000));
  }
  return out;
}

/**
 * Resume after pause / interruption: last breath point at least
 * {@link RESUME_MIN_BACK_MS} before `stoppedAtMs`, and never more than
 * {@link RESUME_MAX_BACK_MS} back. If no breath sits in that window, land at
 * `stoppedAtMs − RESUME_MIN_BACK_MS` (clamped to 0).
 */
export function resumePointMs(
  breathPoints: readonly number[],
  stoppedAtMs: number,
): number {
  const maxPos = Math.max(0, stoppedAtMs - RESUME_MIN_BACK_MS);
  const minPos = Math.max(0, stoppedAtMs - RESUME_MAX_BACK_MS);
  let best: number | null = null;
  for (const p of breathPoints) {
    if (p >= minPos && p <= maxPos && (best == null || p > best)) {
      best = p;
    }
  }
  return best ?? maxPos;
}

/** Accents only inside a pause (at a breath point ± small window). */
export function accentAllowed(
  positionMs: number,
  breathPoints: readonly number[],
  windowMs = 200,
): boolean {
  return breathPoints.some((p) => Math.abs(p - positionMs) <= windowMs);
}

/** Podcast Back: 10 s; does not use breath points. */
export function backSkipMs(positionMs: number): number {
  return Math.max(0, positionMs - BACK_SKIP_MS);
}
