import { describe, expect, it } from "vitest";
import { GROVE_BUFFER_M } from "../geo/groveShape";
import { GrovePack, GrovePackDevice } from "../schemas/packs";
import {
  chooseChord,
  chordGainDbFromP,
  chordProximityP,
  resolveChordSha,
  type ChordCandidate,
} from "./chord";
import {
  accentAllowed,
  backSkipMs,
  resumePointMs,
  suggestBreathPoints,
} from "./breath";
import { depthConditionLatched, insideTierBuffersLatched } from "./depthBloom";
import {
  initialLockedTeaserState,
  lockedTeaserStep,
} from "./lockedTeaser";
import {
  initialMixLevelState,
  mixLevelFor,
  shedLayers,
} from "./mixHealth";
import { pickResolve } from "./resolve";
import {
  BACK_SKIP_MS,
  BEACONS_ENABLED_DEFAULT,
  CHORD_SWITCH_HYSTERESIS_P,
  DEPTH_BLOOM_TEXTURE_M_DEFAULT,
  MIX_RECOVER_STEP_MS,
  MIX_SHED_AFTER_WINDOWS,
  MIX_SHED_ORDER,
  MUSIC_GROWTH_STEPS_MAX,
  MUSIC_STEMS_PER_CUE_MAX,
  ONESHOT_CONCURRENT_GLOBAL_MAX,
  RESUME_PREROLL_MS,
  THRESHOLD_MOTIF_DEPTH_M,
  TRANSIENT_CREST_DB,
  VOICE_BUDGET_TOTAL,
} from "./soundFeatures";
import {
  initialThresholdMotifState,
  thresholdMotifStep,
} from "./thresholdMotif";
import { allocateVoices } from "./voices";

describe("named constants", () => {
  it("exports Jordan's decided values", () => {
    expect(MUSIC_GROWTH_STEPS_MAX).toBe(4);
    expect(MUSIC_STEMS_PER_CUE_MAX).toBe(4);
    expect(DEPTH_BLOOM_TEXTURE_M_DEFAULT).toBe(20);
    expect(GROVE_BUFFER_M.root).toBe(76.2);
    expect(THRESHOLD_MOTIF_DEPTH_M).toBe(10);
    expect(ONESHOT_CONCURRENT_GLOBAL_MAX).toBe(2);
    expect(TRANSIENT_CREST_DB).toBe(20);
    expect(MIX_SHED_AFTER_WINDOWS).toBe(2);
    expect(MIX_RECOVER_STEP_MS).toBe(60_000);
    expect(VOICE_BUDGET_TOTAL).toBe(12);
    expect(MIX_SHED_ORDER).toEqual([
      "accents",
      "chord",
      "extraStems",
      "secondBed",
      "music",
    ]);
    expect(CHORD_SWITCH_HYSTERESIS_P).toBe(0.1);
    expect(BEACONS_ENABLED_DEFAULT).toBe(true);
    expect(BACK_SKIP_MS).toBe(10_000);
    expect(RESUME_PREROLL_MS).toBe(300);
  });
});

describe("depth hysteresis", () => {
  it("latches texture depth with 5 m hysteresis", () => {
    expect(depthConditionLatched(false, 19, 15)).toBe(false);
    expect(depthConditionLatched(false, 20, 15)).toBe(true);
    expect(depthConditionLatched(true, 11, 15)).toBe(true);
    expect(depthConditionLatched(true, 9, 15)).toBe(false);
  });

  it("latches root buffer with GROVE_BUFFER_M.root", () => {
    const point = { lat: 40.98, lng: -111.9 };
    const frag = { tier: "root" as const, lat: 40.98, lng: -111.9 };
    expect(
      insideTierBuffersLatched([], point, [frag]),
    ).toEqual(["root"]);
  });
});

describe("pickResolve", () => {
  it("prefers fragment override, then tier, then pause", () => {
    expect(
      pickResolve({
        tier: "root",
        cue: { resolveRootSha: "a".repeat(64) },
        fragmentResolveSha: "b".repeat(64),
      }),
    ).toEqual({ kind: "asset", assetSha: "b".repeat(64) });
    expect(
      pickResolve({ tier: "leaf", cue: {} }),
    ).toEqual({ kind: "pause", ms: 8000 });
  });
});

describe("thresholdMotifStep", () => {
  it("plays once at depth, waits then drops under narration", () => {
    let state = initialThresholdMotifState();
    let r = thresholdMotifStep(state, {
      type: "groveEntered",
      at: 0,
      depthM: 12,
      timeWindow: "day",
      motifDaySha: "d".repeat(64),
    });
    expect(r.playSha).toBe("d".repeat(64));
    expect(r.state.played).toBe(true);

    state = initialThresholdMotifState();
    r = thresholdMotifStep(state, {
      type: "groveEntered",
      at: 0,
      depthM: 5,
      timeWindow: "day",
      motifDaySha: "d".repeat(64),
    });
    expect(r.playSha).toBeUndefined();
    r = thresholdMotifStep(r.state, { type: "narrationStarted", at: 1000 });
    r = thresholdMotifStep(r.state, {
      type: "tick",
      at: 1000 + 30_000,
      narrationPlaying: true,
      depthM: 12,
    });
    expect(r.playSha).toBeUndefined();
    expect(r.state.played).toBe(true);
  });
});

describe("chord", () => {
  const listener = { lat: 40.98, lng: -111.9 };
  const radiusM = 12;

  /** Offset north by metres (approx). */
  function northOf(m: number) {
    return { lat: listener.lat + m / 111_320, lng: listener.lng };
  }

  function candidate(
    id: string,
    tier: ChordCandidate["tier"],
    distanceM: number,
  ): ChordCandidate {
    return { id, tier, radiusM, ...northOf(distanceM) };
  }

  it("is silent at the circle edge (p=0) and full at the trigger (p=1)", () => {
    const R = GROVE_BUFFER_M.root;
    expect(chordProximityP({ distanceM: R, tier: "root", radiusM })).toBe(0);
    expect(chordGainDbFromP(0)).toBe(Number.NEGATIVE_INFINITY);

    expect(chordProximityP({ distanceM: radiusM, tier: "root", radiusM })).toBe(
      1,
    );
    expect(chordProximityP({ distanceM: 0, tier: "root", radiusM })).toBe(1);
    expect(chordGainDbFromP(1)).toBe(0);

    const mid = chordProximityP({
      distanceM: (R + radiusM) / 2,
      tier: "root",
      radiusM,
    });
    expect(mid).toBeCloseTo(0.5, 5);
    expect(chordGainDbFromP(mid)).toBeCloseTo(
      20 * Math.log10(Math.sin((mid * Math.PI) / 2)),
      5,
    );
  });

  it("resolves version → fragment → tier fallback", () => {
    expect(
      resolveChordSha({
        versionChordSha: "v".repeat(64),
        fragmentBeaconSha: "f".repeat(64),
        tierFallbackSha: "t".repeat(64),
      }),
    ).toBe("v".repeat(64));
    expect(
      resolveChordSha({
        versionChordSha: null,
        fragmentBeaconSha: "f".repeat(64),
        tierFallbackSha: "t".repeat(64),
      }),
    ).toBe("f".repeat(64));
    expect(
      resolveChordSha({
        versionChordSha: undefined,
        fragmentBeaconSha: null,
        tierFallbackSha: "t".repeat(64),
      }),
    ).toBe("t".repeat(64));
    expect(resolveChordSha({})).toBeNull();
  });

  it("chooses deepest-in with Root>Branch>Leaf ties and 0.1 hysteresis", () => {
    // Same p at co-located points → Root wins over Branch/Leaf (order-stable).
    const colocated: ChordCandidate[] = [
      { id: "leaf", tier: "leaf", lat: listener.lat, lng: listener.lng, radiusM },
      { id: "root", tier: "root", lat: listener.lat, lng: listener.lng, radiusM },
      {
        id: "branch",
        tier: "branch",
        lat: listener.lat,
        lng: listener.lng,
        radiusM,
      },
    ];
    expect(
      chooseChord({ listener, eligible: colocated, currentId: null }),
    ).toBe("root");
    expect(
      chooseChord({
        listener,
        eligible: [...colocated].reverse(),
        currentId: null,
      }),
    ).toBe("root");

    // Same tier + same p → lower id
    expect(
      chooseChord({
        listener,
        eligible: [
          {
            id: "b",
            tier: "root",
            lat: listener.lat,
            lng: listener.lng,
            radiusM,
          },
          {
            id: "a",
            tier: "root",
            lat: listener.lat,
            lng: listener.lng,
            radiusM,
          },
        ],
        currentId: null,
      }),
    ).toBe("a");

    // Hysteresis: stay on current unless best.p − current.p ≥ 0.1
    expect(CHORD_SWITCH_HYSTERESIS_P).toBe(0.1);
    const R = GROVE_BUFFER_M.leaf;
    const span = R - radiusM;
    const dAt = (p: number) => R - p * span;
    const current = candidate("cur", "leaf", dAt(0.5));
    const nearChallenger = candidate("near", "leaf", dAt(0.55));
    expect(
      chordProximityP({
        distanceM: dAt(0.55),
        tier: "leaf",
        radiusM,
      }) -
        chordProximityP({
          distanceM: dAt(0.5),
          tier: "leaf",
          radiusM,
        }),
    ).toBeLessThan(CHORD_SWITCH_HYSTERESIS_P);
    expect(
      chooseChord({
        listener,
        eligible: [current, nearChallenger],
        currentId: "cur",
      }),
    ).toBe("cur");

    const farChallenger = candidate("far", "leaf", dAt(0.65));
    expect(
      chooseChord({
        listener,
        eligible: [current, farChallenger],
        currentId: "cur",
      }),
    ).toBe("far");
  });

  it("keeps heard fragments eligible with no narration gate", () => {
    // chooseChord has no narrationPlaying / headphones / beaconsEnabled inputs;
    // heard fragments stay in the eligible list and still win by depth.
    const heard: ChordCandidate = {
      id: "heard-root",
      tier: "root",
      lat: listener.lat,
      lng: listener.lng,
      radiusM,
    };
    expect(
      chooseChord({
        listener,
        eligible: [heard],
        currentId: null,
      }),
    ).toBe("heard-root");
    expect(
      chooseChord({
        listener,
        eligible: [heard, candidate("far-leaf", "leaf", GROVE_BUFFER_M.leaf)],
        currentId: null,
      }),
    ).toBe("heard-root");
  });
});

describe("breath / resume / back", () => {
  it("resumePointMs picks last breath ≥2s before pause, capped at 12s back", () => {
    expect(resumePointMs([], 5000)).toBe(3000);
    expect(resumePointMs([1000, 4000], 4000)).toBe(1000);
    expect(resumePointMs([1000, 4000], 3500)).toBe(1000);
  });

  it("resumePointMs on a 15 s breath grid never jumps more than 12 s", () => {
    const grid = [0, 15_000, 30_000, 45_000];
    // Pause 14 s after a breath → that breath is >12 s back; no breath in window.
    expect(resumePointMs(grid, 29_000)).toBe(27_000);
    // Pause 5 s after a breath → land on that breath.
    expect(resumePointMs(grid, 20_000)).toBe(15_000);
    // Pause just after a breath (<2 s) → skip it; fall back to −2 s.
    expect(resumePointMs(grid, 16_000)).toBe(14_000);
  });

  it("suggestBreathPoints finds long silences", () => {
    const sr = 1000;
    const samples = new Float32Array(2000);
    for (let i = 500; i < 1000; i++) samples[i] = 0;
    for (let i = 0; i < 500; i++) samples[i] = 0.5;
    for (let i = 1000; i < 2000; i++) samples[i] = 0.5;
    const points = suggestBreathPoints(samples, sr);
    expect(points.length).toBeGreaterThanOrEqual(1);
  });

  it("accentAllowed and backSkipMs", () => {
    expect(accentAllowed(1000, [1000])).toBe(true);
    expect(accentAllowed(1500, [1000])).toBe(false);
    expect(backSkipMs(15_000)).toBe(5_000);
  });
});

describe("lockedTeaserStep", () => {
  it("plays locked once per day, never wrongTime or over narration", () => {
    let state = initialLockedTeaserState("2026-06-15");
    let r = lockedTeaserStep(state, {
      at: 1,
      dayKey: "2026-06-15",
      reason: "locked",
      fragmentId: "f1",
      teaserSha: "t".repeat(64),
      narrationPlaying: false,
    });
    expect(r.playSha).toBeDefined();
    r = lockedTeaserStep(r.state, {
      at: 2,
      dayKey: "2026-06-15",
      reason: "locked",
      fragmentId: "f1",
      teaserSha: "t".repeat(64),
      narrationPlaying: false,
    });
    expect(r.playSha).toBeUndefined();
    expect(
      lockedTeaserStep(state, {
        at: 1,
        dayKey: "2026-06-15",
        reason: "wrongTime",
        fragmentId: "f2",
        teaserSha: "t".repeat(64),
        narrationPlaying: false,
      }).playSha,
    ).toBeUndefined();
  });
});

describe("mixLevelFor / allocateVoices", () => {
  it("sheds after degraded windows and recovers slowly", () => {
    let s = initialMixLevelState();
    s = mixLevelFor(
      { clockStarving: true, batterySaver: false, thermal: false },
      s,
      0,
    );
    s = mixLevelFor(
      { clockStarving: true, batterySaver: false, thermal: false },
      s,
      5_000,
    );
    expect(shedLayers(s)).toEqual(["accents"]);
    s = mixLevelFor(
      { clockStarving: false, batterySaver: false, thermal: false },
      s,
      5_000,
    );
    s = mixLevelFor(
      { clockStarving: false, batterySaver: false, thermal: false },
      s,
      5_000 + MIX_RECOVER_STEP_MS,
    );
    expect(shedLayers(s)).toEqual([]);
  });

  it("pauses accents and chord during crossfade", () => {
    const r = allocateVoices(
      [
        { kind: "stem", id: "s1" },
        { kind: "accent", id: "a1" },
        { kind: "chord", id: "c1" },
      ],
      true,
    );
    expect(r.granted).toContain("s1");
    expect(r.denied).toEqual(expect.arrayContaining(["a1", "c1"]));
  });
});

describe("GrovePackDevice", () => {
  it("strips unknown top-level keys", () => {
    const base = {
      schema: 4 as const,
      groveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
      regionId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
      packVersion: 1,
      builtAt: "2026-01-01T00:00:00.000Z",
      grove: {
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
        name: { en: "Demo" },
        premise: { en: "P" },
        boundary: {
          type: "MultiPolygon" as const,
          coordinates: [
            [
              [
                [-111.93, 40.96],
                [-111.92, 40.96],
                [-111.92, 40.97],
                [-111.93, 40.97],
                [-111.93, 40.96],
              ],
            ],
          ],
        },
        allowsSpeakerWildlifeSounds: false,
        openingFragmentId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
        journeys: {},
      },
      characters: [],
      fragments: [],
      crossGroveLinks: [],
      externalPrerequisites: [],
      revisions: [],
      questions: [],
      music: { cues: [] },
      ambienceZones: [],
      gatherings: [],
      assets: [],
      futureKey: "ignored",
    };
    expect(() => GrovePack.parse(base)).toThrow();
    const device = GrovePackDevice.parse(base);
    expect("futureKey" in device).toBe(false);
    expect(device.schema).toBe(4);
  });
});
