/**
 * Opt-in compass mode: pure heading math (M5f-B).
 * Heading values must never be logged, stored, or sent off-device.
 */

export const COMPASS_MIN_DELTA_DEG = 5;
export const COMPASS_EASE_MS = 250;
export const COMPASS_MAX_UPDATES_PER_SEC = 5;
export const COMPASS_REDUCE_MIN_DELTA_DEG = 15;
export const COMPASS_REDUCE_MAX_UPDATES_PER_SEC = 1;
/** After this many ms of accuracy===0, accept readings anyway (some Androids). */
export const COMPASS_ACCURACY_ZERO_FALLBACK_MS = 3_000;

/** Expo LocationHeadingObject.accuracy: 0 = none / unreliable. */
export const COMPASS_ACCURACY_NONE = 0;

export function normalizeDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

/** Signed shortest turn from `from` to `to`, in (−180, 180]. */
export function shortestDeltaDeg(from: number, to: number): number {
  const a = normalizeDeg(from);
  const b = normalizeDeg(to);
  let d = b - a;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function lerpHeadingDeg(from: number, to: number, t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return normalizeDeg(from + shortestDeltaDeg(from, to) * clamped);
}

/** Snap toward `to` in 15° steps (Reduce Motion). */
export function snapHeading15(from: number, to: number): number {
  const delta = shortestDeltaDeg(from, to);
  if (Math.abs(delta) < COMPASS_REDUCE_MIN_DELTA_DEG) return normalizeDeg(from);
  const steps = Math.round(delta / COMPASS_REDUCE_MIN_DELTA_DEG);
  return normalizeDeg(from + steps * COMPASS_REDUCE_MIN_DELTA_DEG);
}

export type HeadingSample = {
  trueHeading: number;
  magHeading: number;
  accuracy: number;
};

/** Prefer true heading when available; else magnetic. No accuracy gate. */
export function headingDegreesFromSample(sample: HeadingSample): number | null {
  if (Number.isFinite(sample.trueHeading) && sample.trueHeading >= 0) {
    return normalizeDeg(sample.trueHeading);
  }
  if (Number.isFinite(sample.magHeading)) {
    return normalizeDeg(sample.magHeading);
  }
  return null;
}

export type AccuracyHoldState = {
  /** Wall time when the current accuracy-0 streak began; null if not in a streak. */
  zeroSinceAt: number | null;
};

export function initialAccuracyHold(): AccuracyHoldState {
  return { zeroSinceAt: null };
}

/**
 * Prefer true heading; hold while accuracy is 0 unless the streak exceeds
 * COMPASS_ACCURACY_ZERO_FALLBACK_MS (then accept anyway).
 */
export function pickRawHeading(
  sample: HeadingSample,
  hold: AccuracyHoldState,
  at: number,
): { heading: number | null; hold: AccuracyHoldState } {
  const degrees = headingDegreesFromSample(sample);
  if (sample.accuracy !== COMPASS_ACCURACY_NONE) {
    return { heading: degrees, hold: { zeroSinceAt: null } };
  }
  const zeroSinceAt = hold.zeroSinceAt ?? at;
  const nextHold = { zeroSinceAt };
  if (at - zeroSinceAt >= COMPASS_ACCURACY_ZERO_FALLBACK_MS) {
    return { heading: degrees, hold: nextHold };
  }
  return { heading: null, hold: nextHold };
}

export type CompassSmoothState = {
  displayed: number;
  target: number;
  /** Null until the first accepted ingest (so t=0 is rate-limited afterward). */
  lastEmitAt: number | null;
  easeFrom: number;
  easeTo: number;
  easeStartedAt: number | null;
};

export function initialCompassSmooth(heading = 0): CompassSmoothState {
  const h = normalizeDeg(heading);
  return {
    displayed: h,
    target: h,
    lastEmitAt: null,
    easeFrom: h,
    easeTo: h,
    easeStartedAt: null,
  };
}

function minIntervalMs(reduceMotion: boolean): number {
  const hz = reduceMotion
    ? COMPASS_REDUCE_MAX_UPDATES_PER_SEC
    : COMPASS_MAX_UPDATES_PER_SEC;
  return 1000 / hz;
}

function minDelta(reduceMotion: boolean): number {
  return reduceMotion ? COMPASS_REDUCE_MIN_DELTA_DEG : COMPASS_MIN_DELTA_DEG;
}

/**
 * Ingest a new raw heading (degrees). Ignores small / rate-limited changes.
 * Reduce Motion: snap in 15° steps, no easing.
 */
export function ingestHeading(
  state: CompassSmoothState,
  raw: number,
  at: number,
  reduceMotion: boolean,
): CompassSmoothState {
  const next = normalizeDeg(raw);
  const delta = Math.abs(shortestDeltaDeg(state.target, next));
  if (delta < minDelta(reduceMotion)) return state;
  if (
    state.lastEmitAt != null &&
    at - state.lastEmitAt < minIntervalMs(reduceMotion)
  ) {
    return state;
  }

  if (reduceMotion) {
    const snapped = snapHeading15(state.displayed, next);
    if (snapped === state.displayed) return state;
    return {
      displayed: snapped,
      target: snapped,
      lastEmitAt: at,
      easeFrom: snapped,
      easeTo: snapped,
      easeStartedAt: null,
    };
  }

  return {
    ...state,
    target: next,
    lastEmitAt: at,
    easeFrom: state.displayed,
    easeTo: next,
    easeStartedAt: at,
  };
}

/**
 * Advance easing toward the current target. Returns whether the camera
 * should be updated (`apply`).
 */
export function tickCompassSmooth(
  state: CompassSmoothState,
  at: number,
): { state: CompassSmoothState; apply: boolean } {
  if (state.easeStartedAt == null) {
    return { state, apply: false };
  }
  const elapsed = at - state.easeStartedAt;
  const t = Math.min(1, elapsed / COMPASS_EASE_MS);
  const displayed = lerpHeadingDeg(state.easeFrom, state.easeTo, t);
  const done = t >= 1;
  return {
    state: {
      ...state,
      displayed,
      easeStartedAt: done ? null : state.easeStartedAt,
    },
    apply: true,
  };
}

/** Recenter / compass UI mode (in-memory only; never persisted). */
export type CompassUiState = {
  /** True after a north-up recenter while still centered — enables second tap. */
  armed: boolean;
  compassMode: boolean;
};

export function initialCompassUi(): CompassUiState {
  return { armed: false, compassMode: false };
}

export function shouldShowRecenter(
  away: boolean,
  ui: CompassUiState,
): boolean {
  return away || ui.armed || ui.compassMode;
}

export type RecenterTapResult =
  | { action: "northUp"; ui: CompassUiState }
  | { action: "enterCompass"; ui: CompassUiState }
  | { action: "exitCompass"; ui: CompassUiState };

/** First tap (away) → north-up + armed; second → compass; third → north-up. */
export function onRecenterTap(
  away: boolean,
  ui: CompassUiState,
): RecenterTapResult {
  if (ui.compassMode) {
    return { action: "exitCompass", ui: { armed: false, compassMode: false } };
  }
  if (ui.armed && !away) {
    return { action: "enterCompass", ui: { armed: true, compassMode: true } };
  }
  return { action: "northUp", ui: { armed: true, compassMode: false } };
}

/**
 * Exit compass / clear armed only for a **user** gesture.
 * Programmatic camera moves (heading, follow-me) must pass isGesture=false
 * and must not call this.
 */
export function onUserMapGesture(
  ui: CompassUiState,
  isGesture: boolean,
): { ui: CompassUiState; exitedCompass: boolean } {
  if (!isGesture) {
    return { ui, exitedCompass: false };
  }
  const exitedCompass = ui.compassMode;
  return {
    ui: { armed: false, compassMode: false },
    exitedCompass,
  };
}

/** @deprecated Use onUserMapGesture — kept name for call sites that already mean user pan. */
export function onPanAway(ui: CompassUiState): {
  ui: CompassUiState;
  exitedCompass: boolean;
} {
  return onUserMapGesture(ui, true);
}
