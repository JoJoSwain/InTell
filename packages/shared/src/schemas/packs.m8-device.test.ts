import { describe, expect, it } from "vitest";
import {
  GrovePack,
  GrovePackDevice,
  RegionPack,
  RegionPackDevice,
} from "./packs";

const sha = "a".repeat(64);
const fragId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const charId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";
const groveId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const revisionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000040";

const boundary = {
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
};

describe("M8 device pack widen (compatibility)", () => {
  it("RegionPackDevice accepts schema 2 without chronicles", () => {
    const pack = {
      schema: 2 as const,
      regionId,
      packVersion: 0,
      builtAt: "2026-11-30T00:00:00.000Z",
      timezone: "America/Denver",
      sunReference: { lat: 40.9, lng: -111.9 },
      ambienceProfiles: [],
      landcover: null,
      ambienceZones: [],
      musicZones: [],
      musicCues: [],
      uiCues: [],
      assets: [],
    };
    expect(RegionPack.parse(pack).schema).toBe(2);
    expect(RegionPackDevice.parse(pack).schema).toBe(2);
    expect(RegionPackDevice.parse(pack).chronicles).toBeUndefined();
  });

  it("RegionPackDevice accepts schema 3 with chronicles; strict RegionPack still requires 2", () => {
    const pack = {
      schema: 3 as const,
      regionId,
      packVersion: 1,
      builtAt: "2026-11-30T00:00:00.000Z",
      timezone: "America/Denver",
      sunReference: { lat: 40.9, lng: -111.9 },
      ambienceProfiles: [],
      landcover: null,
      ambienceZones: [],
      musicZones: [],
      musicCues: [],
      uiCues: [],
      assets: [
        { sha, ext: "jpg", bytes: 10, kind: "image" as const },
        {
          sha: "b".repeat(64),
          ext: "m4a",
          bytes: 20,
          kind: "music_moment" as const,
        },
      ],
      chronicles: {
        characters: [
          {
            id: charId,
            publicName: { en: "River" },
            cardDescription: { en: "A guide." },
            portraitSha: sha,
            portraitAlt: { en: "River portrait" },
            homeGroveId: groveId,
            leitmotifSha: "b".repeat(64),
            leitmotifDescription: { en: "a warm horn call" },
            highlights: [
              {
                slot: 1,
                fragmentId: fragId,
                groveId,
                title: { en: "First meeting" },
                teaser: { en: "At the gate." },
                retired: true,
              },
            ],
          },
        ],
      },
    };
    expect(() => RegionPack.parse(pack)).toThrow();
    const device = RegionPackDevice.parse(pack);
    expect(device.schema).toBe(3);
    expect(device.chronicles?.characters).toHaveLength(1);
    expect(device.chronicles?.characters[0]?.highlights[0]?.retired).toBe(true);
  });

  it("GrovePack and GrovePackDevice accept fragment character links without cardLine", () => {
    const grove = {
      schema: 4 as const,
      groveId,
      regionId,
      packVersion: 1,
      builtAt: "2026-11-30T00:00:00.000Z",
      grove: {
        id: groveId,
        name: { en: "Demo" },
        premise: { en: "Premise" },
        boundary,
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
          id: charId,
          publicName: { en: "River" },
          publicIntro: { en: "Intro" },
          portraitSha: sha,
          portraitAlt: { en: "Alt" },
          homeGroveId: groveId,
        },
      ],
      fragments: [
        {
          id: fragId,
          tier: "root" as const,
          isEnding: false,
          requires: [] as string[][],
          title: { en: "Root" },
          teaser: { en: "Teaser" },
          visibility: "standard" as const,
          storyOrder: 1,
          retired: false,
          lat: 40.9,
          lng: -111.9,
          radiusM: 10.67,
          threadIds: [] as string[],
          characters: [
            {
              characterId: charId,
              prominence: "major" as const,
              introduces: true,
            },
          ],
        },
      ],
      crossGroveLinks: [],
      externalPrerequisites: [],
      revisions: [
        {
          id: revisionId,
          fragmentId: fragId,
          revisionNo: 1,
          changeKind: "contingency" as const,
          contingencyRevisionNo: 1,
          versions: [
            {
              lang: "en",
              timeWindow: "day" as const,
              assetSha: sha,
              durationMs: 1000,
              bytes: 100,
              transcript: "hi",
            },
          ],
        },
      ],
      questions: [],
      music: { cues: [] },
      ambienceZones: [],
      gatherings: [],
      assets: [{ sha, ext: "m4a", bytes: 100, kind: "narration" as const }],
    };
    expect(GrovePack.parse(grove).fragments[0]?.characters[0]?.cardLine).toBeUndefined();
    const device = GrovePackDevice.parse(grove);
    expect(device.fragments[0]?.characters[0]?.cardLine).toBeUndefined();
  });
});
