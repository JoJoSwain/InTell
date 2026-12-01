/** Beacon canvas geometry for M5f spike (MOBILE_HOME_STANDARDS §5.1). */
export const BEACON_CANVAS_PT = 64;
export const BEACON_SCALE = 3;
export const BEACON_MAX_FRAMES = 12;
export const BEACON_BOB_PT = 8;

export const BEACON = {
  root: { spherePt: 22, stemPt: 18, stemWidthPt: 8, gapPt: 6 },
  branch: { spherePt: 16, stemPt: 13, stemWidthPt: 6, gapPt: 5 },
  leaf: { spherePt: 12, stemPt: 9, stemWidthPt: 4, gapPt: 4 },
} as const;

export type BeaconTier = keyof typeof BEACON;
export type BeaconTheme = "day" | "night";
export type BeaconKind = "pulse" | "changed" | "completed" | "locked";

export function beaconCanvasPx(scale = BEACON_SCALE): number {
  return BEACON_CANVAS_PT * scale;
}

/** Map shared 8-frame clock onto N bob frames over a 2-beat feel. */
export function beaconFrameIndex(
  pulseFrame: number,
  pulseFrames: number,
  beaconFrames: number,
): number {
  const n = Math.max(1, beaconFrames);
  const t = (pulseFrame % Math.max(1, pulseFrames)) / Math.max(1, pulseFrames);
  // Two beats: use full pulse twice conceptually via sin-ish remapped index.
  const bob = (1 - Math.cos(t * Math.PI * 2)) / 2;
  return Math.min(n - 1, Math.floor(bob * n));
}

export function beaconImageName(
  tier: BeaconTier,
  theme: BeaconTheme,
  kind: BeaconKind,
  frame: number,
  opts: { reduceMotion?: boolean; pulsesCapped?: boolean; beaconFrames?: number } = {},
): string {
  if (kind === "locked") return `beacon-${tier}-${theme}-locked`;
  if (kind === "completed") return `beacon-${tier}-${theme}-completed`;
  const frames = opts.beaconFrames ?? BEACON_MAX_FRAMES;
  if (opts.reduceMotion || opts.pulsesCapped) {
    return `beacon-${tier}-${theme}-${kind}-0`;
  }
  const f = Math.min(frames - 1, Math.max(0, frame));
  return `beacon-${tier}-${theme}-${kind}-${f}`;
}

export function poolBreathOpacity(frame: number, pulseFrames: number, reduceMotion: boolean): number {
  if (reduceMotion) return 0.6;
  const t = (frame % pulseFrames) / pulseFrames;
  // 75% → 45% → 75% ease-in-out over the beat (every-other handled by caller feel).
  const dip = (1 - Math.cos(t * Math.PI * 2)) / 2;
  return 0.75 - 0.3 * dip;
}
