/** Beacon canvas geometry (MOBILE_HOME_STANDARDS §5.1). Part A: 8 bob frames. */
export const BEACON_CANVAS_PT = 64;
export const BEACON_SCALE = 3;
export const BEACON_FRAMES = 8;
export const BEACON_BOB_PT = 8;

export const BEACON = {
  root: { spherePt: 26, stemPt: 18, stemWidthPt: 10, gapPt: 6 },
  branch: { spherePt: 19, stemPt: 13, stemWidthPt: 8, gapPt: 5 },
  leaf: { spherePt: 14, stemPt: 9, stemWidthPt: 6, gapPt: 4 },
} as const;

export type BeaconTier = keyof typeof BEACON;
export type BeaconTheme = "day" | "night";
export type BeaconKind = "pulse" | "changed" | "completed" | "locked";

export const DEFAULT_MAP_PITCH = 45;

export function beaconCanvasPx(scale = BEACON_SCALE): number {
  return BEACON_CANVAS_PT * scale;
}

/** Map shared pulse clock onto bob frames (2 s ease via half-cycle feel). */
export function beaconFrameIndex(pulseFrame: number, pulseFrames: number): number {
  const n = BEACON_FRAMES;
  const t = (pulseFrame % Math.max(1, pulseFrames)) / Math.max(1, pulseFrames);
  const bob = (1 - Math.cos(t * Math.PI * 2)) / 2;
  return Math.min(n - 1, Math.floor(bob * n));
}

export function beaconImageName(
  tier: BeaconTier,
  theme: BeaconTheme,
  kind: BeaconKind,
  frame: number,
  opts: { reduceMotion?: boolean; pulsesCapped?: boolean } = {},
): string {
  if (kind === "locked") return `beacon-${tier}-${theme}-locked`;
  if (kind === "completed") return `beacon-${tier}-${theme}-completed`;
  if (opts.reduceMotion || opts.pulsesCapped) {
    return `beacon-${tier}-${theme}-${kind}-0`;
  }
  const f = Math.min(BEACON_FRAMES - 1, Math.max(0, frame));
  return `beacon-${tier}-${theme}-${kind}-${f}`;
}

/** Pool opacity 75% → 45% → 75%; Reduce Motion steady 60% (§4.3). */
export function poolBreathOpacity(
  frame: number,
  pulseFrames: number,
  reduceMotion: boolean,
): number {
  if (reduceMotion) return 0.6;
  const t = (frame % pulseFrames) / pulseFrames;
  const dip = (1 - Math.cos(t * Math.PI * 2)) / 2;
  return 0.75 - 0.3 * dip;
}

/** Camera update that changes pitch (and optional heading) — keeps center and zoom. */
export function cameraPitchOnly(args: {
  latitude: number;
  longitude: number;
  zoom: number;
  pitch?: number;
  /** Compass mode only; north-up is 0. Never log this value. */
  heading?: number;
}): { center: { latitude: number; longitude: number }; pitch: number; heading: number; zoom: number } {
  return {
    center: { latitude: args.latitude, longitude: args.longitude },
    pitch: args.pitch ?? DEFAULT_MAP_PITCH,
    heading: args.heading ?? 0,
    zoom: args.zoom,
  };
}
