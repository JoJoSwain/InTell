/** Bold low spheres (MAP-LOOK-LAB). Separate from stem beacons in beaconArt.ts. */

export const BOLD_SPHERE_CANVAS_PT = 56;
export const BOLD_SPHERE_SCALE = 3;
/** Four bob frames; 3 pt amplitude. */
export const BOLD_SPHERE_FRAMES = 4;
export const BOLD_SPHERE_BOB_PT = 3;
export const BOLD_SPHERE_OUTLINE_PT = 2.5;

export const BOLD_SPHERE = {
  root: { spherePt: 40 },
  branch: { spherePt: 32 },
  leaf: { spherePt: 26 },
} as const;

export type BoldSphereTier = keyof typeof BOLD_SPHERE;
export type BoldSphereTheme = "day" | "night";
export type BoldSphereKind = "pulse" | "changed" | "completed" | "locked";

export function boldSphereCanvasPx(scale = BOLD_SPHERE_SCALE): number {
  return BOLD_SPHERE_CANVAS_PT * scale;
}

/** Map shared pulse clock onto 4 bob frames. */
export function boldSphereFrameIndex(pulseFrame: number, pulseFrames: number): number {
  const n = BOLD_SPHERE_FRAMES;
  const t = (pulseFrame % Math.max(1, pulseFrames)) / Math.max(1, pulseFrames);
  const bob = (1 - Math.cos(t * Math.PI * 2)) / 2;
  return Math.min(n - 1, Math.floor(bob * n));
}

/**
 * Image name for bold spheres.
 * `changed` aliases to `pulse` art (ripple colour still distinguishes on the map).
 */
export function boldSphereImageName(
  tier: BoldSphereTier,
  theme: BoldSphereTheme,
  kind: BoldSphereKind,
  frame: number,
  opts: { reduceMotion?: boolean; pulsesCapped?: boolean } = {},
): string {
  const artKind: "pulse" | "completed" | "locked" =
    kind === "locked" ? "locked" : kind === "completed" ? "completed" : "pulse";
  if (artKind === "locked") return `sphere-bold-${tier}-${theme}-locked`;
  if (artKind === "completed") return `sphere-bold-${tier}-${theme}-completed`;
  if (opts.reduceMotion || opts.pulsesCapped) {
    return `sphere-bold-${tier}-${theme}-pulse-0`;
  }
  const f = Math.min(BOLD_SPHERE_FRAMES - 1, Math.max(0, frame));
  return `sphere-bold-${tier}-${theme}-pulse-${f}`;
}
