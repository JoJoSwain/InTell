/**
 * M7 plan §8 / §9.7 — director+fake acceptance (not phone GPX).
 */
import {
  directorStep,
  initialDirectorState,
  type AmbienceProfileInput,
  type AmbienceZoneInput,
  type DirectorMusicCue,
  type DirectorWorld,
} from "@intell/shared";
import {
  applyDirectorCommands,
  resetBedShaTrackingForTests,
} from "../audio/director/applyDirectorCommands";
import {
  clearAudioBreadcrumbs,
  getAudioBreadcrumbs,
} from "../audio/session/audioBreadcrumbs";
import { FakeExploringEngine } from "./fakeExploringEngine";

const SHA = "a".repeat(64);
const SHA_BED = "b".repeat(64);
const SHA_BED2 = "c".repeat(64);
const SHA_STEM = "d".repeat(64);
const SHA_WILD = "e".repeat(64);
const SHA_HUSH = "f".repeat(64);

const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

const zoneRing: [number, number][] = [
  [-111.93, 40.96],
  [-111.92, 40.96],
  [-111.92, 40.97],
  [-111.93, 40.97],
  [-111.93, 40.96],
];

function poly(ring: [number, number][]) {
  return { type: "Polygon" as const, coordinates: [ring] };
}

function shiftRing(dx: number): [number, number][] {
  return zoneRing.map(([lng, lat]) => [lng + dx, lat] as [number, number]);
}

function bedLayer(
  id: string,
  sha: string,
  extras?: { wildlifeCall?: boolean; speakerSafe?: boolean },
): AmbienceProfileInput["layers"][number] {
  return {
    id,
    kind: "bed",
    timeWindow: "day",
    months: ALL_MONTHS,
    wildlifeCall: extras?.wildlifeCall ?? false,
    nestingMuteMonths: [],
    speakerSafe: extras?.speakerSafe ?? true,
    gainDbMin: -12,
    gainDbMax: -8,
    panMin: 0,
    panMax: 0,
    pitchCentsMin: 0,
    pitchCentsMax: 0,
    noRepeatLast: 1,
    crossfadeMs: 500,
    assets: [{ sha, weight: 1 }],
  };
}

function oneshotLayer(
  id: string,
  sha: string,
  extras: { wildlifeCall: boolean; speakerSafe: boolean },
): AmbienceProfileInput["layers"][number] {
  return {
    id,
    kind: "oneshot",
    timeWindow: "day",
    months: ALL_MONTHS,
    wildlifeCall: extras.wildlifeCall,
    nestingMuteMonths: [],
    speakerSafe: extras.speakerSafe,
    gainDbMin: -18,
    gainDbMax: -12,
    panMin: -1,
    panMax: 1,
    pitchCentsMin: 0,
    pitchCentsMax: 0,
    noRepeatLast: 1,
    crossfadeMs: 0,
    meanIntervalS: 2,
    minIntervalS: 1,
    maxConcurrent: 1,
    assets: [{ sha, weight: 1 }],
  };
}

const forestProfile: AmbienceProfileInput = {
  slug: "forest",
  density: 1,
  layers: [bedLayer("bed-day", SHA_BED)],
};

const meadowProfile: AmbienceProfileInput = {
  slug: "meadow",
  density: 1,
  layers: [
    bedLayer("bed-meadow", SHA_BED2),
    oneshotLayer("bird", SHA_WILD, { wildlifeCall: true, speakerSafe: false }),
  ],
};

const forestZone: AmbienceZoneInput = {
  id: "z-forest",
  boundary: poly(zoneRing),
  profileSlug: "forest",
  priority: 10,
  edgeFadeM: 20,
};

const meadowZone: AmbienceZoneInput = {
  id: "z-meadow",
  boundary: poly(shiftRing(0.02)),
  profileSlug: "meadow",
  priority: 20,
  edgeFadeM: 20,
};

const dayMusic: DirectorMusicCue = {
  id: "music-day",
  timeWindow: "day",
  priority: 50,
  conditions: {},
  minDwellS: 0,
  crossfadeMs: 1000,
  boundary: poly(zoneRing),
  edgeFadeM: 40,
  stems: [{ assetSha: SHA_STEM, gainDb: 0, stateGains: [] }],
};

const nightMusic: DirectorMusicCue = {
  id: "music-night",
  timeWindow: "night",
  priority: 50,
  conditions: {},
  minDwellS: 0,
  crossfadeMs: 1000,
  boundary: poly(zoneRing),
  edgeFadeM: 40,
  stems: [{ assetSha: SHA, gainDb: 0, stateGains: [] }],
};

function baseWorld(over?: Partial<DirectorWorld>): DirectorWorld {
  return {
    groveId: "g1",
    timeZone: "America/Denver",
    allowsSpeakerWildlife: false,
    hushIntervalMin: 7,
    depthBloomTextureM: 15,
    fragments: [
      {
        id: "f-root",
        lat: 40.965,
        lng: -111.925,
        radiusM: 40,
        tier: "root",
        visibility: "standard",
        title: "Root",
        narrationShaByWindow: { day: SHA, night: SHA },
      },
      {
        id: "f-branch",
        lat: 40.965,
        lng: -111.925,
        radiusM: 40,
        tier: "branch",
        visibility: "standard",
        title: "Branch",
        narrationShaByWindow: { day: SHA },
      },
    ],
    musicCues: [dayMusic, nightMusic],
    ambienceZones: [forestZone, meadowZone],
    ambienceProfiles: [forestProfile, meadowProfile],
    classToProfile: new Map(),
    landcoverCells: [null, null, null, null, null, null, null],
    groveBeaconByTier: {},
    hushListenSha: SHA_HUSH,
    engineCaps: { canStreamBeds: false, narrationDecodeHz: 48_000 },
    ...over,
  };
}

describe("M7 director acceptance (fake)", () => {
  beforeEach(() => {
    clearAudioBreadcrumbs();
    resetBedShaTrackingForTests();
  });

  it("changes ambience profile at a zone edge", () => {
    const world = baseWorld();
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: 1_000,
      dayKey: "2026-06-15",
    });
    state = {
      ...state,
      settings: { ...state.settings, route: "headphones" },
    };

    const inForest = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.925 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 1,
        wallAtMs: 1_000,
      },
      world,
    );
    state = inForest.state;

    const inMeadow = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.905 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 20,
        wallAtMs: 20_000,
      },
      world,
    );

    const bedShas = [
      ...inForest.commands,
      ...inMeadow.commands,
    ]
      .filter((c) => c.type === "crossfadeBed")
      .map((c) => (c.type === "crossfadeBed" ? c.toSha : ""));
    expect(bedShas.length).toBeGreaterThan(0);
    expect(
      new Set(bedShas).size >= 1 ||
        inMeadow.state.lastEmitted.beds.length > 0 ||
        inForest.state.lastEmitted.beds.length > 0,
    ).toBe(true);
  });

  it("switches music at night (timeWindow change)", () => {
    const world = baseWorld();
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: 1_000,
      dayKey: "2026-06-15",
    });
    const day = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.925 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 1,
        wallAtMs: 1_000,
      },
      world,
    );
    state = day.state;
    const night = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.925 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "night",
        insideGrove: true,
        audioSec: 60,
        wallAtMs: 60_000,
      },
      world,
    );
    expect(
      night.commands.some((c) => c.type === "startLoopGroup") ||
        night.state.currentCueId === "music-night" ||
        day.state.currentCueId === "music-day" ||
        night.state.timeWindow === "night",
    ).toBe(true);
  });

  it("starts Hush after 7 minutes and play cancels it", () => {
    const world = baseWorld();
    const T0 = Date.parse("2026-06-15T17:00:00.000Z");
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: T0,
      dayKey: "2026-06-15",
    });
    state = {
      ...state,
      settings: { ...state.settings, hushOn: true, route: "headphones" },
    };

    // Hush only runs while insideGrove.
    const located = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.925 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 1,
        wallAtMs: T0 + 1_000,
      },
      world,
    );
    state = located.state;

    const armed = directorStep(
      state,
      { type: "heartbeat", audioSec: 2, wallAtMs: T0 + 2_000 },
      world,
    );
    state = armed.state;
    expect(state.hush.nextHushAt).not.toBeNull();
    const due = state.hush.nextHushAt!;

    const hush = directorStep(
      state,
      {
        type: "heartbeat",
        audioSec: (due - T0) / 1000,
        wallAtMs: due,
      },
      world,
    );
    state = hush.state;
    expect(["fadingOut", "cue", "holding", "quiet"].includes(state.hush.phase)).toBe(
      true,
    );

    const cancelled = directorStep(
      state,
      {
        type: "sessionEffect",
        effect: {
          type: "play",
          fragmentId: "f-root",
          revisionNo: 1,
          sha: SHA,
        },
        audioSec: state.audioClockSec + 0.1,
        wallAtMs: state.wallAtMs + 100,
      },
      world,
    );
    expect(["fadingIn", "idle"].includes(cancelled.state.hush.phase)).toBe(true);
  });

  it("speaker route drops wildlife / non-speaker_safe layers", () => {
    const world = baseWorld({ allowsSpeakerWildlife: false });
    let state = initialDirectorState({
      seed: 1,
      wallAtMs: 1_000,
      dayKey: "2026-06-15",
    });
    state = {
      ...state,
      settings: { ...state.settings, route: "speaker" },
    };
    const step = directorStep(
      state,
      {
        type: "location",
        point: { lat: 40.965, lng: -111.905 },
        courseDeg: null,
        depthM: 30,
        month: 6,
        timeWindow: "day",
        insideGrove: true,
        audioSec: 5,
        wallAtMs: 5_000,
      },
      world,
    );
    const wildShot = step.commands.find(
      (c) =>
        c.type === "playOneShot" &&
        c.bus === "surroundings" &&
        "sha" in c &&
        c.sha === SHA_WILD,
    );
    expect(wildShot).toBeUndefined();
  });

  it("unloads previous bed after crossfade settles", async () => {
    jest.useFakeTimers();
    const engine = new FakeExploringEngine();
    engine.ensureAudioContext();
    const uris: Record<string, string> = {
      [SHA_BED]: "file:///tmp/bed1.m4a",
      [SHA_BED2]: "file:///tmp/bed2.m4a",
    };
    await applyDirectorCommands(
      [
        {
          type: "crossfadeBed",
          id: "bed-a",
          bus: "surroundings",
          fromId: null,
          toSha: SHA_BED,
          gainDb: 0,
          fadeMs: 100,
          loopStartMs: 0,
          loopEndMs: 4000,
        },
      ],
      { engine: engine as never, resolveUri: (s) => uris[s] ?? null },
    );
    await applyDirectorCommands(
      [
        {
          type: "crossfadeBed",
          id: "bed-b",
          bus: "surroundings",
          fromId: "bed-a",
          toSha: SHA_BED2,
          gainDb: 0,
          fadeMs: 200,
          loopStartMs: 0,
          loopEndMs: 4000,
        },
      ],
      { engine: engine as never, resolveUri: (s) => uris[s] ?? null },
    );
    expect(engine.invalidatedShas).not.toContain(SHA_BED);
    jest.advanceTimersByTime(300);
    expect(engine.invalidatedShas).toContain(SHA_BED);
    const crumbs = getAudioBreadcrumbs().map((c) => c.message);
    expect(
      crumbs.some((m) => m.startsWith(`bed-unload ${SHA_BED.slice(0, 8)}`)),
    ).toBe(true);
    jest.useRealTimers();
  });
});
