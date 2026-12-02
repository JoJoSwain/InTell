import { describe, expect, it } from "vitest";
import { latLngToCell } from "h3-js";
import type { GrovePack, RegionPack } from "../schemas/packs";
import {
  DEFAULT_DEPTH_BLOOM_TEXTURE_M,
  DEFAULT_HUSH_INTERVAL_MIN,
} from "./soundFeatures";
import {
  directorFragmentVisibility,
  packToDirectorWorld,
} from "./packToDirectorWorld";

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
  schema: 3 as const,
  regionId,
  packVersion: 1,
  builtAt: "2026-06-15T17:00:00.000Z",
  timezone: "America/Denver",
  sunReference: { lat: 40.96, lng: -111.92 },
  chronicles: { characters: [] },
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
  uiCues: [
    { key: "hush_listen", language: "en", assetSha: hushSha },
  ],
  assets: [{ sha, ext: "m4a", bytes: 100, kind: "sfx_bed" as const }],
} satisfies RegionPack;

describe("packToDirectorWorld", () => {
  it("maps hush, beacons, motifs, and default depth bloom", () => {
    const world = packToDirectorWorld(grove, region);
    expect(world.hushListenSha).toBe(hushSha);
    expect(world.groveBeaconByTier.root).toBe(beaconSha);
    expect(world.motifDaySha).toBe(sha);
    expect(world.motifNightSha).toBe(sha);
    expect(world.depthBloomTextureM).toBe(DEFAULT_DEPTH_BLOOM_TEXTURE_M);
    expect(world.hushIntervalMin).toBe(DEFAULT_HUSH_INTERVAL_MIN);
    expect(world.timeZone).toBe("America/Denver");
    expect(world.ambienceProfiles[0]?.slug).toBe("forest");
    expect(world.musicCues).toHaveLength(1);
    expect(world.fragments[0]?.breathPointsMs).toEqual([1000]);
  });

  it("fills landcoverCells from the grid at the opening fragment", () => {
    const center = latLngToCell(40.96122, -111.92896, 9);
    const world = packToDirectorWorld(grove, region, {
      landcoverGrid: {
        h3Resolution: 9,
        cells: { [center]: 41 },
      },
    });
    expect(world.landcoverCells).toHaveLength(7);
    expect(world.landcoverCells[0]).toBe("41");
    expect(world.classToProfile.get("41")).toBe("forest");
  });

  it("marks fragments not in unlockedIds as locked (including pack-physical)", () => {
    expect(directorFragmentVisibility("physical", false)).toBe("locked");
    expect(directorFragmentVisibility("physical", true)).toBe("physical");
    const physicalGrove = {
      ...grove,
      fragments: [
        {
          ...grove.fragments[0]!,
          visibility: "physical" as const,
        },
      ],
    };
    const locked = packToDirectorWorld(physicalGrove, region, {
      unlockedIds: new Set(),
    });
    expect(locked.fragments[0]?.visibility).toBe("locked");
    const unlocked = packToDirectorWorld(physicalGrove, region, {
      unlockedIds: new Set([fragId]),
    });
    expect(unlocked.fragments[0]?.visibility).toBe("physical");
  });
});
