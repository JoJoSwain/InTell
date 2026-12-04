/**
 * Brand intro timing + geometry (M5e).
 * Matches docs/briefs/M5e-brand-intro.md and docs/design/brand-intro-reference.html.
 */
import { deepBlue } from "../ui/tokens";

export const DEEP_BLUE = deepBlue;

/** Reference logo box (pt). */
export const LOGO_REF_W = 360;
export const LOGO_REF_H = 90;

/** Dot centers inside the logo box (pt). */
export const DOT1 = { x: 11.52, y: 20.02 } as const;
export const DOT2 = { x: 340.87, y: 54.7 } as const;
export const DOT_DIAMETER = 10;

/** Echo ring final diameter (pt). */
export const RING_FINAL_DIAMETER = 2000;
/** Circle-reveal final radius (pt). */
export const REVEAL_FINAL_RADIUS = 1000;

export const EASE_DOT = [0.3, 1.8, 0.4, 1] as const;
export const EASE_BURST = [0.76, 0, 0.24, 1] as const;
export const EASE_POP = [0.3, 1.6, 0.4, 1] as const;

/** Full motion timeline (seconds from start). */
export const TIMELINE = {
  startDot: { at: 0.05, duration: 0.45 },
  ring1: { at: 0.57, duration: 0.8 },
  negativeReveal: { at: 0.65, duration: 0.8 },
  negativePop: { at: 0.85, duration: 0.9 },
  ring2: { at: 2.17, duration: 0.8 },
  positiveReveal: { at: 2.25, duration: 0.8 },
  positivePop: { at: 2.45, duration: 0.9 },
  fadeOut: { at: 3.9, duration: 0.6 },
} as const;

/** Reduce Motion: positive logo fade in, hold, fade out (~2.6 s). */
export const REDUCED = {
  fadeIn: { at: 0, duration: 0.6 },
  fadeOut: { at: 2.0, duration: 0.6 },
} as const;

export const SKIP_FADE_S = 0.2;

export const BRAND_INTRO_MS = 4_500;
export const BRAND_INTRO_REDUCED_MS = 2_600;

/** Logo width ≈ ⅔ of the screen; capped for large tablets. */
export function logoWidthForScreen(screenWidth: number): number {
  return Math.min(screenWidth * (2 / 3), 420);
}

export function logoScale(logoWidth: number): number {
  return logoWidth / LOGO_REF_W;
}

export function logoBoxLayout(screenW: number, screenH: number) {
  const width = logoWidthForScreen(screenW);
  const k = logoScale(width);
  const height = LOGO_REF_H * k;
  const left = (screenW - width) / 2;
  const top = (screenH - height) / 2;
  return {
    width,
    height,
    left,
    top,
    k,
    dot1: { x: left + DOT1.x * k, y: top + DOT1.y * k },
    dot2: { x: left + DOT2.x * k, y: top + DOT2.y * k },
    dotDiameter: DOT_DIAMETER * k,
  };
}

/** Seconds when the start-dot reach animation finishes (at + duration). */
export function startDotEndsAtS(): number {
  return TIMELINE.startDot.at + TIMELINE.startDot.duration;
}

/**
 * Burst / ring diameter for progress in [0, 1].
 * progress ≤ 0 → 0 (not drawn). Otherwise floor at startDiameter so Android
 * never clips a sub-pixel square (SPLASH-DOT-FIX).
 */
export function burstDiameter(
  progress: number,
  startDiameter: number,
  finalDiameter: number,
): number {
  "worklet";
  if (progress <= 0) return 0;
  const p = progress > 1 ? 1 : progress;
  const start = startDiameter > 0 ? startDiameter : 0;
  const finalD = finalDiameter > start ? finalDiameter : start;
  return start + p * (finalD - start);
}

/** Linear start-dot size for timeline-invariant tests (easing ignored). */
export function startDotDiameterAt(tS: number, fullDiameter: number): number {
  const { at, duration } = TIMELINE.startDot;
  if (tS < at) return 0;
  if (tS >= at + duration) return fullDiameter;
  return ((tS - at) / duration) * fullDiameter;
}

/** Linear segment progress for a TIMELINE entry (0 before `at`, 1 after end). */
export function timelineProgressAt(
  tS: number,
  segment: { readonly at: number; readonly duration: number },
): number {
  if (tS < segment.at) return 0;
  if (tS >= segment.at + segment.duration) return 1;
  return (tS - segment.at) / segment.duration;
}
