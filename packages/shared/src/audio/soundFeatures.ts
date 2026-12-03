/**
 * Named constants for A5 sound features (Jordan Nov 23 decisions).
 * Tunable without hunting magic numbers in rule bodies.
 */

export const MUSIC_GROWTH_STEPS_MAX = 4;
export const MUSIC_STEMS_PER_CUE_MAX = 4;

export const DEPTH_BLOOM_TEXTURE_M_DEFAULT = 20;
/** Alias used by pack→world and mobile. */
export const DEFAULT_DEPTH_BLOOM_TEXTURE_M = DEPTH_BLOOM_TEXTURE_M_DEFAULT;
export const DEPTH_BLOOM_HYSTERESIS_M = 5;
/**
 * Keep the active grove until another containing grove is this many metres
 * deeper (WALK-HOME-FIXES). Same magnitude as depth-bloom latch.
 */
export const GROVE_SWITCH_HYSTERESIS_M = DEPTH_BLOOM_HYSTERESIS_M;
/** Stem gain ramp when a minDepthM rule enters/leaves (SOUND-V2). */
export const STEM_DEPTH_RAMP_MS = 8_000;
/** Default stem / state-gain ramp. */
export const STEM_GAIN_RAMP_MS = 2_000;

/** Default Hush quiet-interval minutes (A6 plan; not a DB field). */
export const DEFAULT_HUSH_INTERVAL_MIN = 7;

export const RESOLVE_ROOT_MS_MIN = 4_000;
export const RESOLVE_ROOT_MS_MAX = 8_000;
export const RESOLVE_BRANCH_MS_MIN = 3_000;
export const RESOLVE_BRANCH_MS_MAX = 6_000;
export const RESOLVE_LEAF_MS_MIN = 2_000;
export const RESOLVE_LEAF_MS_MAX = 4_000;

export const THRESHOLD_MOTIF_DEPTH_M = 10;
export const THRESHOLD_MOTIF_WAIT_MS = 30_000;

export const ONESHOT_CONCURRENT_GLOBAL_MAX = 2;
export const BED_DURATION_WARN_MS = 120_000;
export const REGION_AMBIENCE_BUDGET_BYTES = 40 * 1024 * 1024;

/**
 * Fallback fragment-music crossfade when the grove has no tempo (SOUND-V2).
 * With a tempo, switches use one bar (equal-power) instead.
 */
export const CHORD_FADE_MS = 4_000;
/** Gain updates while walking (~one fix interval). */
export const CHORD_GAIN_RAMP_MS = 1_000;
/** Switch only when another chord’s p is this much higher. */
export const CHORD_SWITCH_HYSTERESIS_P = 0.1;
/**
 * New chord choice must hold this many bars (at grove tempo) before the
 * switch is scheduled (WALK-HOME-FIXES-2). Still requires Δp ≥ hysteresis.
 */
export const CHORD_SWITCH_DWELL_BARS = 1;
/** Warm fragment-music decode within this distance (m). */
export const CHORD_PRELOAD_WITHIN_M = 60;
/** Release warm fragment-music buffers beyond this distance (m). */
export const CHORD_PRELOAD_RELEASE_M = 90;
/**
 * Stay on the music cue this many seconds after leaving the music hull
 * before fading out (WALK-HOME-FIXES-2).
 */
export const MUSIC_EDGE_GRACE_S = 15;
/**
 * Schedule stem sample 0 this far ahead of the audio clock once buffers are
 * decoded, so apply's load wait cannot skew the bar grid.
 */
export const MUSIC_LOOP_START_LOOKAHEAD_S = 0.3;
/**
 * Max wait for stem decode before arming the bar clock anyway (AUDIO-ANCHOR-1).
 * Still schedules chords on the next bar — never off-grid.
 */
export const CHORD_HOLD_TIMEOUT_S = 2;
/** Only pad/trim music loops within this delta of an exact bar length. */
export const MUSIC_PAD_MAX_DELTA_MS = 50;
/** Reschedule chord starts that land within this of "now" to the next bar. */
export const CHORD_WHEN_PAST_SLACK_S = 0.05;

/** Day/Night breath (ADR 0009) — fades loop-group / chord voices, not the music bus. */
export const DAYNIGHT_FADE_OUT_MS = 6_000;
export const DAYNIGHT_REST_MS = 2_000;
export const DAYNIGHT_FADE_IN_MS = 6_000;

/** Narration swell lift on the music bus (ADR 0009). */
export const SWELL_LIFT_DB = 6;
export const SWELL_ATTACK_MS = 800;
export const SWELL_HOLD_MS = 2_000;
export const SWELL_RELEASE_MS = 2_500;

/** Accent side breadcrumb at most once per this many ms. */
export const ACCENT_SIDE_BREADCRUMB_MS = 30_000;

/** Foundation turn wobble (ADR 0009). */
export const FOUNDATION_WOBBLE_DEADBAND_DEG = 5;
export const FOUNDATION_WOBBLE_SCALE = 0.2;
export const FOUNDATION_WOBBLE_MIN_PAN = 0.05;
export const FOUNDATION_WOBBLE_MAX_PAN = 0.2;
export const FOUNDATION_WOBBLE_SETTLE_MS = 3_000;

/** @deprecated SOUND-V2 chords replace beacons; kept for old test imports. */
export const BEACON_RANGE_M = 100;
/** @deprecated */
export const BEACON_TIER_NEAR_M = 10;
/** @deprecated */
export const BEACON_GAIN_FAR_DB = -24;
/** @deprecated */
export const BEACON_GAIN_NEAR_DB = -6;

export const BREATH_SILENCE_MIN_MS = 350;
/** @deprecated Kept for pack tooling; resume no longer subtracts preroll. */
export const RESUME_PREROLL_MS = 300;
/** Resume must land at least this far before the paused position. */
export const RESUME_MIN_BACK_MS = 2_000;
/** Resume must not jump further back than this from the paused position. */
export const RESUME_MAX_BACK_MS = 12_000;
export const BACK_SKIP_MS = 10_000;

/** Crest factor (true peak vs RMS of loudest 400 ms) above this → TRANSIENT warning. */
export const TRANSIENT_CREST_DB = 20;

/** Shed one mix layer after this many consecutive degraded watchdog windows (~10 s). */
export const MIX_SHED_AFTER_WINDOWS = 2;
/** Recover one mix layer after this much healthy clock time. */
export const MIX_RECOVER_STEP_MS = 60_000;

export const VOICE_SLOT_NARRATION = 1;
export const VOICE_SLOT_STEMS = 4;
export const VOICE_SLOT_BEDS = 2;
export const VOICE_SLOT_ACCENTS = 2;
/** Chord voice (2 while crossfading — budgeted as 1 steady). */
export const VOICE_SLOT_CHORD = 1;
/** @deprecated alias — SOUND-V2 */
export const VOICE_SLOT_BEACON = VOICE_SLOT_CHORD;
export const VOICE_SLOT_MOMENT = 1;
export const VOICE_SLOT_SPARE = 1;
export const VOICE_BUDGET_TOTAL =
  VOICE_SLOT_NARRATION +
  VOICE_SLOT_STEMS +
  VOICE_SLOT_BEDS +
  VOICE_SLOT_ACCENTS +
  VOICE_SLOT_CHORD +
  VOICE_SLOT_MOMENT +
  VOICE_SLOT_SPARE;

/** Shed order under stress (first shed first). */
export const MIX_SHED_ORDER = [
  "accents",
  "chord",
  "extraStems",
  "secondBed",
  "music",
] as const;

export type MixShedLayer = (typeof MIX_SHED_ORDER)[number];

/** @deprecated chords follow Music; setting ignored. */
export const BEACONS_ENABLED_DEFAULT = true;
