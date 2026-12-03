import { latLngToCell } from "h3-js";
import type { GrovePack, RegionPack } from "@intell/shared";
import {
  DEFAULT_DEPTH_BLOOM_TEXTURE_M,
  DEFAULT_HUSH_INTERVAL_MIN,
} from "@intell/shared";
import {
  M7_LAYERS,
  M7WorldCache,
  buildNarrationFallbackWorld,
  m7DirectorSettings,
} from "./m7World";
import type { PackedSession } from "../../session/sessionWorld";

const sha =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const hushSha =
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const beaconSha =
  "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc";
const groveId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const fragId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";

const zoneRing: [number, number][] = [
  [-111.93, 40.96],
  [-111.92, 40.96],
  [-111.92, 40.97],
  [-111.93, 40.97],
  [-111.93, 40.96],
];
const zonePoly = {
  type: "Polygon" as const,
  coordinates: [zoneRing],
};

const grove = {
  schema: 4 as const,
  groveId,
  regionId,
  packVersion: 1,
  builtAt: "2026-06-15T17:00:00.000Z",
  grove: {
    id: groveId,
    name: { en: "Demo" },
    premise: { en: "Premise" },
    boundary: {
      type: "MultiPolygon" as const,
      coordinates: [[zoneRing]],
    },
    allowsSpeakerWildlifeSounds: false,
    openingFragmentId: fragId,
    journeys: {
      walk: { en: "walk" },
      bike: { en: "bike" },
      transit: { en: "transit" },
    },
  },
  characters: [
    {
      id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000020",
      publicName: { en: "Mara" },
      publicIntro: { en: "A guide." },
      portraitSha: sha,
      portraitAlt: { en: "Portrait" },
      homeGroveId: groveId,
    },
  ],
  fragments: [
    {
      id: fragId,
      tier: "root" as const,
      isEnding: false,
      requires: [] as string[][],
      title: { en: "Beginning" },
      teaser: { en: "Teaser" },
      visibility: "standard" as const,
      storyOrder: 1,
      retired: false,
      lat: 40.96122,
      lng: -111.92896,
      radiusM: 10.67,
      threadIds: [] as string[],
      characters: [],
    },
  ],
  crossGroveLinks: [],
  externalPrerequisites: [],
  revisions: [
    {
      id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000040",
      fragmentId: fragId,
      revisionNo: 1,
      changeKind: "contingency" as const,
      contingencyRevisionNo: 1,
      versions: [
        {
          lang: "en",
          timeWindow: "day" as const,
          assetSha: sha,
          durationMs: 5000,
          bytes: 100,
          transcript: "Hello.",
          breathPointsMs: [1000],
        },
      ],
    },
  ],
  questions: [],
  music: {
    cues: [
      {
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000050",
        useGroveBoundary: true,
        edgeFadeM: 60,
        timeWindow: "day" as const,
        priority: 50,
        conditions: {},
        minDwellS: 0,
        crossfadeMs: 6000,
        stems: [
          {
            assetSha: sha,
            role: "base",
            gainDb: 0,
            stateGains: [],
          },
        ],
      },
    ],
  },
  soundCues: [
    { kind: "threshold_motif_day" as const, assetSha: sha },
    { kind: "threshold_motif_night" as const, assetSha: sha },
    { kind: "beacon_root" as const, assetSha: beaconSha },
  ],
  ambienceZones: [],
  gatherings: [],
  assets: [{ sha, ext: "m4a", bytes: 100, kind: "narration" as const }],
} satisfies GrovePack;

const region = {
  schema: 2 as const,
  regionId,
  packVersion: 1,
  builtAt: "2026-06-15T17:00:00.000Z",
  timezone: "America/Denver",
  sunReference: { lat: 40.96, lng: -111.92 },
  ambienceProfiles: [
    {
      id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000070",
      slug: "forest",
      name: "Forest",
      density: 1,
      layers: [
        {
          id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000071",
          name: "bed day",
          kind: "bed",
          timeWindow: "day" as const,
          wildlifeCall: false,
          speakerSafe: true,
          assetShas: [sha],
        },
      ],
    },
  ],
  landcover: {
    gridSha: sha,
    h3Resolution: 9,
    classes: [{ code: "41", profileSlug: "forest" }],
  },
  ambienceZones: [
    {
      id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000060",
      boundary: zonePoly,
      profileSlug: "forest",
      priority: 100,
      edgeFadeM: 40,
    },
  ],
  musicZones: [],
  musicCues: [],
  uiCues: [{ key: "hush_listen", language: "en", assetSha: hushSha }],
  assets: [{ sha, ext: "m4a", bytes: 100, kind: "sfx_bed" as const }],
} satisfies RegionPack;

function packedFrom(g: GrovePack, r: RegionPack): PackedSession {
  return {
    world: {
      groves: [{ id: g.groveId, boundary: g.grove.boundary }],
      fragments: g.fragments.map((f) => ({
        id: f.id,
        groveId: g.groveId,
        tier: f.tier,
        visibility: f.visibility,
        retired: f.retired,
        lat: f.lat,
        lng: f.lng,
        radiusM: f.radiusM,
        requires: f.requires,
        threadIds: f.threadIds,
        contingencyRevisionNo: 1,
        versions: [{ lang: "en" as const, timeWindow: "day" as const }],
      })),
      fragmentMeta: {},
      externalPrerequisites: [],
      markers: {},
      completions: [],
      unlocks: [],
      reveals: [],
      timeWindow: "day",
      lang: "en",
      settings: {
        accessibleTrigger: false,
        locationAvailable: true,
        accuracyToleranceM: 25,
      },
    },
    meta: {},
    markers: {},
    motifDaySha: sha,
    motifNightSha: sha,
    allowsSpeakerWildlife: false,
    depthBloomTextureM: DEFAULT_DEPTH_BLOOM_TEXTURE_M,
    timeZone: r.timezone,
    sunReference: r.sunReference,
    assetUris: {},
    grovePacks: { [g.groveId]: g as PackedSession["grovePacks"][string] },
    regionPacks: { [r.regionId]: r as PackedSession["regionPacks"][string] },
    hasChimeCue: false,
  };
}

describe("M7 layers", () => {
  it("enables surroundings music beacons hush", () => {
    expect(M7_LAYERS).toEqual({
      surroundings: true,
      music: true,
      beacons: true,
      hush: true,
    });
    const settings = m7DirectorSettings();
    expect(settings.hushOn).toBe(true);
    expect(settings.beaconsEnabled).toBe(true);
    expect(settings.chimeOn).toBe(false);
  });
});

describe("M7WorldCache", () => {
  it("maps hush, beacons, music, ambience via packToDirectorWorld", async () => {
    const cache = new M7WorldCache();
    const packed = packedFrom(grove, region);
    const world = await cache.getWorld({
      packed,
      groveId,
      timeWindow: "day",
      settings: m7DirectorSettings(),
      narrationDecodeHz: 44_100,
    });
    expect(world.hushListenSha).toBe(hushSha);
    expect(world.groveBeaconByTier.root).toBe(beaconSha);
    expect(world.hushIntervalMin).toBe(DEFAULT_HUSH_INTERVAL_MIN);
    expect(world.depthBloomTextureM).toBe(DEFAULT_DEPTH_BLOOM_TEXTURE_M);
    expect(world.ambienceProfiles.length).toBeGreaterThan(0);
    expect(world.ambienceZones.length).toBeGreaterThan(0);
    expect(world.musicCues.length).toBeGreaterThan(0);
    expect(world.engineCaps.narrationDecodeHz).toBe(44_100);
  });

  it("patches landcoverCells when H3 center changes without full rebuild", async () => {
    const cache = new M7WorldCache();
    const packed = packedFrom(grove, region);
    const lat = 40.96122;
    const lng = -111.92896;
    const h3 = latLngToCell(lat, lng, 9);
    const grid = {
      h3Resolution: 9,
      cells: { [h3]: "41" },
    };
    const first = await cache.getWorld({
      packed,
      groveId,
      timeWindow: "day",
      settings: m7DirectorSettings(),
      narrationDecodeHz: 48_000,
      listener: { lat, lng },
      landcoverGrid: grid,
    });
    expect(first.landcoverCells[0]).toBe("41");

    const second = await cache.getWorld({
      packed,
      groveId,
      timeWindow: "day",
      settings: m7DirectorSettings(),
      narrationDecodeHz: 48_000,
      listener: { lat: lat + 0.05, lng },
      landcoverGrid: grid,
    });
    expect(second.musicCues.length).toBe(first.musicCues.length);
    expect(second.landcoverCells).not.toEqual(first.landcoverCells);
  });

  it("falls back when grove pack is missing", () => {
    const packed = packedFrom(grove, region);
    packed.grovePacks = {};
    const world = buildNarrationFallbackWorld(packed, groveId, 48_000);
    expect(world.musicCues).toEqual([]);
    expect(world.engineCaps.narrationDecodeHz).toBe(48_000);
  });

  it("rebuilds when unlockedIds change so locked chords stay silent until unlock", async () => {
    const cache = new M7WorldCache();
    const packed = packedFrom(grove, region);
    const locked = await cache.getWorld({
      packed,
      groveId,
      timeWindow: "day",
      settings: m7DirectorSettings(),
      narrationDecodeHz: 44_100,
      unlockedIds: new Set(),
    });
    expect(locked.fragments.every((f) => f.visibility === "locked")).toBe(true);

    const unlocked = await cache.getWorld({
      packed,
      groveId,
      timeWindow: "day",
      settings: m7DirectorSettings(),
      narrationDecodeHz: 44_100,
      unlockedIds: new Set([fragId]),
    });
    expect(unlocked.fragments.find((f) => f.id === fragId)?.visibility).toBe(
      "standard",
    );
  });
});
