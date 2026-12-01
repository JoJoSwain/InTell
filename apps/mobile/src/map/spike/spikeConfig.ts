/**
 * M5f Part 0 spike toggles (baked into spike release builds via EXPO_PUBLIC_MAP_SPIKE=1).
 * Never logs coordinates or keys.
 */

export const MAP_SPIKE =
  process.env.EXPO_PUBLIC_MAP_SPIKE === "1" || __DEV__;

export const SPIKE_PITCHES = [40, 45, 50, 55] as const;
export type SpikePitch = (typeof SPIKE_PITCHES)[number];

export type SpikeRippleMode = "circle" | "overlay" | "off";
export type SpikePoolMode = "hard" | "stacked" | "overlay" | "off";
export type SpikeBeaconFrames = 4 | 6 | 8 | 12;

export type SpikeThemeOverride = "auto" | "day" | "night";

export type SpikeState = {
  pitch: SpikePitch;
  showBuildings: boolean;
  brandStyle: boolean;
  /** Force day/night map + chrome for APK 2 style/building checks. */
  themeOverride: SpikeThemeOverride;
  hideStoryWeb: boolean;
  rippleMode: SpikeRippleMode;
  poolMode: SpikePoolMode;
  beaconFrames: SpikeBeaconFrames;
  useBeacons: boolean;
};

export const defaultSpikeState = (): SpikeState => ({
  pitch: 45,
  showBuildings: true,
  brandStyle: true,
  themeOverride: "auto",
  hideStoryWeb: true,
  rippleMode: "circle",
  poolMode: "hard",
  beaconFrames: 8,
  useBeacons: true,
});

/** Shared-clock drop estimate vs 16.7 ms (HUD only — native gfxinfo is authoritative). */
export function dropPctFromIntervals(samples: number[]): {
  avgMs: number;
  maxMs: number;
  dropPct: number;
} {
  if (samples.length === 0) return { avgMs: 0, maxMs: 0, dropPct: 0 };
  const avgMs = samples.reduce((a, b) => a + b, 0) / samples.length;
  const maxMs = Math.max(...samples);
  const drops = samples.filter((ms) => ms > 16.7 * 1.5).length;
  return { avgMs, maxMs, dropPct: (drops / samples.length) * 100 };
}

/** Grove circle radii (m) — ADR 0006 / MOBILE_HOME_STANDARDS §5.3. */
export const RIPPLE_RADIUS_M: Record<"root" | "branch" | "leaf", number> = {
  root: 250 * 0.3048,
  branch: 150 * 0.3048,
  leaf: 100 * 0.3048,
};
