import { describe, expect, it } from "vitest";
import { barDurationSec, barPhase, exactBarSampleCount } from "./barClock";
import {
  directorStep,
  initialDirectorState,
  type DirectorWorld,
} from "./director";
import {
  CHORD_HOLD_TIMEOUT_S,
  MUSIC_EDGE_GRACE_S,
  MUSIC_LOOP_START_LOOKAHEAD_S,
} from "./soundFeatures";
import type { AmbienceZoneInput } from "./ambience";

const T0 = Date.parse("2026-06-15T17:00:00.000Z");

const zone: AmbienceZoneInput = {
  id: "z1",
  boundary: {
    type: "Polygon",
    coordinates: [
      [
        [-111.94, 40.95],
        [-111.91, 40.95],
        [-111.91, 40.97],
        [-111.94, 40.97],
        [-111.94, 40.95],
      ],
    ],
  },
  profileSlug: "marsh",
  priority: 100,
  edgeFadeM: 40,
};

function baseWorld(overrides: Partial<DirectorWorld> = {}): DirectorWorld {
  return {
    groveId: "grove-1",
    timeZone: "America/Denver",
    allowsSpeakerWildlife: false,
    hushIntervalMin: 7,
    depthBloomTextureM: 15,
    tempoBpm: 66,
    meterBeats: 4,
    fragments: [
      {
        id: "frag-a",
        lat: 40.961,
        lng: -111.929,
        radiusM: 10.67,
        tier: "root",
        visibility: "standard",
        title: "A",
        beaconSha: "chord-a-sha",
        narrationShaByWindow: { day: "narr-a" },
      },
      {
        id: "frag-b",
        lat: 40.9614,
        lng: -111.9284,
        radiusM: 10.67,
        tier: "branch",
        visibility: "standard",
        title: "B",
        beaconSha: "chord-b-sha",
        narrationShaByWindow: { day: "narr-b" },
      },
    ],
    musicCues: [
      {
        id: "cue-day",
        timeWindow: "day",
        priority: 50,
        conditions: {},
        minDwellS: 0,
        crossfadeMs: 6000,
        boundary: zone.boundary,
        edgeFadeM: 15,
        stems: [
          {
            assetSha: "stem-f",
            role: "foundation",
            gainDb: 0,
            stateGains: [],
          },
        ],
      },
    ],
    ambienceZones: [zone],
    ambienceProfiles: [],
    classToProfile: new Map(),
    landcoverCells: [],
    groveBeaconByTier: {},
    hushListenSha: undefined,
    lockedCueSha: undefined,
    motifDaySha: undefined,
    motifNightSha: undefined,
    engineCaps: { canStreamBeds: false, narrationDecodeHz: 24_000 },
    ...overrides,
  };
}

describe("WALK-HOME-FIXES-2 clock + grace + dwell", () => {
  it("stemClockOffset tautology: offset is 0 when anchor === startedAt", () => {
    // Documents B: after onMusicLoopStarted rebinds the anchor to the stem
    // startedAtContextTime, playhead − clockPhase is identically ~0.
    const now = 100;
    const startedAt = 10;
    const anchor = 10;
    const loopLen = 8;
    const playhead = ((now - startedAt) % loopLen + loopLen) % loopLen;
    const clockPhase = ((now - anchor) % loopLen + loopLen) % loopLen;
    expect(playhead - clockPhase).toBe(0);
  });

  it("barPhase is 0 on the bar line and fractional between", () => {
    expect(
      barPhase({
        anchorSec: 10,
        whenSec: 10,
        tempoBpm: 60,
        meterBeats: 4,
      }),
    ).toBe(0);
    expect(
      barPhase({
        anchorSec: 10,
        whenSec: 12,
        tempoBpm: 60,
        meterBeats: 4,
      }),
    ).toBeCloseTo(0.5, 6);
  });

  it("exactBarSampleCount matches Home Grove 8-bar stems at 48 kHz", () => {
    expect(
      exactBarSampleCount({
        bars: 8,
        tempoBpm: 66,
        meterBeats: 4,
        sampleRate: 48_000,
      }),
    ).toBe(1_396_364);
  });

  it("arms musicLoopAnchorSec only after stems are decoded", () => {
    const w = baseWorld();
    const point = { lat: 40.961, lng: -111.929 };
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
      point,
    });
    const r = directorStep(
      state,
      {
        type: "location",
        point,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 12.5,
        wallAtMs: T0,
      },
      w,
    );
    expect(r.state.currentCueId).toBe("cue-day");
    expect(r.state.musicLoopAnchorSec).toBeNull();
    expect(r.commands.some((c) => c.type === "load" && c.sha === "stem-f")).toBe(
      true,
    );
    // No startChord until the bar clock is armed (AUDIO-ANCHOR-1 / HG4).
    expect(r.commands.some((c) => c.type === "startChord")).toBe(false);
    expect(r.state.lastEmitted.chord).toBeNull();

    const ready = directorStep(
      r.state,
      {
        type: "buffersReady",
        shas: ["stem-f"],
        audioSec: 12.5,
        wallAtMs: T0,
      },
      w,
    );
    expect(ready.state.musicLoopAnchorSec).toBe(
      12.5 + MUSIC_LOOP_START_LOOKAHEAD_S,
    );
    expect(ready.state.loadedShas).toContain("stem-f");
    const start = ready.commands.find((c) => c.type === "startLoopGroup");
    expect(start?.type).toBe("startLoopGroup");
    if (start?.type === "startLoopGroup") {
      expect(start.whenSec).toBe(12.5 + MUSIC_LOOP_START_LOOKAHEAD_S);
    }
    const chord = ready.commands.find((c) => c.type === "startChord");
    expect(chord?.type).toBe("startChord");
    if (chord?.type === "startChord") {
      expect(chord.whenSec).toBeGreaterThanOrEqual(
        12.5 + MUSIC_LOOP_START_LOOKAHEAD_S,
      );
      const phase = barPhase({
        anchorSec: ready.state.musicLoopAnchorSec!,
        whenSec: chord.whenSec!,
        tempoBpm: w.tempoBpm!,
        meterBeats: w.meterBeats ?? 4,
      });
      expect(phase).not.toBeNull();
      expect(Math.abs(phase! - Math.round(phase!))).toBeLessThanOrEqual(0.01);
    }
  });

  it("timeout-arms musicLoopAnchorSec after CHORD_HOLD_TIMEOUT_S without buffersReady", () => {
    const w = baseWorld();
    const point = { lat: 40.961, lng: -111.929 };
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
      point,
    });
    state = directorStep(
      state,
      {
        type: "location",
        point,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 10,
        wallAtMs: T0,
      },
      w,
    ).state;
    expect(state.currentCueId).toBe("cue-day");
    expect(state.currentChordId).toBe("frag-a");
    expect(state.musicLoopAnchorSec).toBeNull();
    expect(state.chordHoldSinceSec).toBe(10);

    const armed = directorStep(
      state,
      {
        type: "heartbeat",
        audioSec: 10 + CHORD_HOLD_TIMEOUT_S,
        wallAtMs: T0 + CHORD_HOLD_TIMEOUT_S * 1000,
      },
      w,
    );
    expect(armed.state.musicLoopAnchorSec).toBe(
      10 + CHORD_HOLD_TIMEOUT_S + MUSIC_LOOP_START_LOOKAHEAD_S,
    );
    expect(armed.state.lastChordHoldWaitedMs).toBeGreaterThanOrEqual(2000);
    expect(armed.state.chordHoldSinceSec).toBeNull();
    const chord = armed.commands.find((c) => c.type === "startChord");
    expect(chord?.type).toBe("startChord");
    if (chord?.type === "startChord") {
      expect(chord.whenSec).toBeGreaterThanOrEqual(
        armed.state.musicLoopAnchorSec!,
      );
      const phase = barPhase({
        anchorSec: armed.state.musicLoopAnchorSec!,
        whenSec: chord.whenSec!,
        tempoBpm: w.tempoBpm!,
        meterBeats: w.meterBeats ?? 4,
      });
      expect(phase).not.toBeNull();
      expect(Math.abs(phase! - Math.round(phase!))).toBeLessThanOrEqual(0.01);
    }
  });

  it("keeps music during grace then clears after MUSIC_EDGE_GRACE_S", () => {
    const w = baseWorld();
    const inside = { lat: 40.961, lng: -111.929 };
    const outside = { lat: 41.5, lng: -111.929 };
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
      point: inside,
    });
    state = directorStep(
      state,
      {
        type: "location",
        point: inside,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 0,
        wallAtMs: T0,
      },
      w,
    ).state;
    expect(state.currentCueId).toBe("cue-day");

    state = directorStep(
      state,
      {
        type: "location",
        point: outside,
        courseDeg: null,
        depthM: undefined,
        month: 6,
        timeWindow: "day",
        insideGrove: false,
        audioSec: 1,
        wallAtMs: T0 + 1000,
      },
      w,
    ).state;
    expect(state.currentCueId).toBe("cue-day");
    expect(state.musicOutsideSinceSec).toBe(1);

    state = directorStep(
      state,
      {
        type: "location",
        point: outside,
        courseDeg: null,
        depthM: undefined,
        month: 6,
        timeWindow: "day",
        insideGrove: false,
        audioSec: 1 + MUSIC_EDGE_GRACE_S - 0.1,
        wallAtMs: T0 + 14_900,
      },
      w,
    ).state;
    expect(state.currentCueId).toBe("cue-day");

    state = directorStep(
      state,
      {
        type: "location",
        point: outside,
        courseDeg: null,
        depthM: undefined,
        month: 6,
        timeWindow: "day",
        insideGrove: false,
        audioSec: 1 + MUSIC_EDGE_GRACE_S + 0.1,
        wallAtMs: T0 + 16_100,
      },
      w,
    ).state;
    expect(state.currentCueId).toBeNull();
  });

  it("cancels grace on re-enter with no cue change", () => {
    const w = baseWorld();
    const inside = { lat: 40.961, lng: -111.929 };
    const outside = { lat: 41.5, lng: -111.929 };
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
      point: inside,
    });
    state = directorStep(
      state,
      {
        type: "location",
        point: inside,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 0,
        wallAtMs: T0,
      },
      w,
    ).state;
    state = directorStep(
      state,
      {
        type: "location",
        point: outside,
        courseDeg: null,
        depthM: undefined,
        month: 6,
        timeWindow: "day",
        insideGrove: false,
        audioSec: 1,
        wallAtMs: T0 + 1000,
      },
      w,
    ).state;
    expect(state.musicOutsideSinceSec).toBe(1);
    state = directorStep(
      state,
      {
        type: "location",
        point: inside,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 10,
        wallAtMs: T0 + 10_000,
      },
      w,
    ).state;
    expect(state.musicOutsideSinceSec).toBeNull();
    expect(state.currentCueId).toBe("cue-day");
  });

  it("chord dwell: Δp winner waits one bar, and only switches once decoded", () => {
    const w = baseWorld({ tempoBpm: 60, meterBeats: 4 });
    const nearA = { lat: 40.961, lng: -111.929 };
    const nearB = { lat: 40.9614, lng: -111.9284 };
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
      point: nearA,
    });
    state = directorStep(
      state,
      {
        type: "location",
        point: nearA,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 0,
        wallAtMs: T0,
      },
      w,
    ).state;
    expect(state.currentChordId).toBe("frag-a");

    state = directorStep(
      state,
      {
        type: "location",
        point: nearB,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 0.5,
        wallAtMs: T0 + 500,
      },
      w,
    ).state;
    // Still on A during dwell; candidate is B
    expect(state.chordCandidateId).toBe("frag-b");
    expect(state.currentChordId).toBe("frag-a");
    const bar = barDurationSec(60, 4)!;
    state = directorStep(
      state,
      {
        type: "location",
        point: nearB,
        courseDeg: null,
        depthM: 20,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 0.5 + bar + 0.05,
        wallAtMs: T0 + 500 + bar * 1000 + 50,
      },
      w,
    ).state;
    // Dwell elapsed but B's chord file is not in loadedShas yet.
    expect(state.currentChordId).toBe("frag-a");
    expect(state.chordCandidateId).toBe("frag-b");

    state = directorStep(
      state,
      {
        type: "buffersReady",
        shas: ["chord-b-sha"],
        audioSec: 0.5 + bar + 0.1,
        wallAtMs: T0 + 500 + bar * 1000 + 100,
      },
      w,
    ).state;
    expect(state.currentChordId).toBe("frag-b");
  });
});
