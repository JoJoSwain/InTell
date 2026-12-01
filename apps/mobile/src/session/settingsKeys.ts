/** Device settings stored in kv (exploring + M7 audio). */

export const ACCESSIBLE_TRIGGER_KEY = "settings.accessibleTrigger";
export const LOCATION_AVAILABLE_KEY = "settings.locationAvailable";
export const BEACONS_ENABLED_KEY = "settings.beaconsEnabled";
export const HUSH_ON_KEY = "settings.hushOn";
export const CHIME_ON_KEY = "settings.chimeOn";
export const MUSIC_GAIN_DB_KEY = "settings.musicGainDb";
export const SURROUNDINGS_GAIN_DB_KEY = "settings.surroundingsGainDb";

/** FR-3 / G1: default accuracy tolerance until Pixel walk retunes. */
export const DEFAULT_ACCURACY_TOLERANCE_M = 25;

/** Mixer knobs for v1 Settings (review Q7): Music + Surroundings only. */
export const MIXER_GAIN_DB_MIN = -24;
export const MIXER_GAIN_DB_MAX = 0;

export type ExploringSettings = {
  accessibleTrigger: boolean;
  locationAvailable: boolean;
  beaconsEnabled: boolean;
  hushOn: boolean;
  chimeOn: boolean;
  musicGainDb: number;
  surroundingsGainDb: number;
  accuracyToleranceM: number;
};

export const DEFAULT_EXPLORING_SETTINGS: ExploringSettings = {
  accessibleTrigger: false,
  locationAvailable: true,
  /** Brief: missing kv means true. */
  beaconsEnabled: true,
  hushOn: true,
  /** Shared default until a region chime asset exists. */
  chimeOn: false,
  musicGainDb: 0,
  surroundingsGainDb: 0,
  accuracyToleranceM: DEFAULT_ACCURACY_TOLERANCE_M,
};

export function parseBoolKv(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return fallback;
}

/** Clamp music/surroundings gain to −24…0 dB. */
export function parseGainDbKv(raw: string | null, fallback: number): number {
  if (raw === null || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MIXER_GAIN_DB_MAX, Math.max(MIXER_GAIN_DB_MIN, n));
}

/** Region uiCue keys that mean an arrival/chime asset is available. */
export function regionHasChimeCue(
  uiCues: readonly { key: string }[] | undefined,
): boolean {
  if (!uiCues?.length) return false;
  return uiCues.some((u) => {
    const k = u.key.toLowerCase();
    return k === "arrival" || k === "chime" || k.includes("chime");
  });
}
