import { describe, expect, it } from "vitest";
import { manifestShas } from "../packs/syncDiff";
import { GrovePack, GrovePackDevice, RegionPackDevice } from "./packs";

const sha = "a".repeat(64);
const groveId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const fragId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const charId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";

function minimalGrove(extra: Record<string, unknown> = {}) {
  return {
    schema: 4 as const,
    groveId,
    regionId,
    packVersion: 1,
    builtAt: "2026-01-01T00:00:00.000Z",
    grove: {
      id: groveId,
      name: { en: "Home" },
      premise: { en: "p" },
      boundary: {
        type: "MultiPolygon" as const,
        coordinates: [
          [
            [
              [0, 0],
              [0, 1],
              [1, 1],
              [1, 0],
              [0, 0],
            ],
          ],
        ],
      },
      allowsSpeakerWildlifeSounds: true,
      openingFragmentId: fragId,
      journeys: {},
    },
    characters: [
      {
        id: charId,
        publicName: { en: "River" },
        publicIntro: { en: "hi" },
        portraitSha: sha,
        portraitAlt: { en: "alt" },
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
        teaser: { en: "t" },
        visibility: "standard" as const,
        storyOrder: 1,
        retired: false,
        lat: 40.76,
        lng: -111.89,
        threadIds: [] as string[],
        characters: [
          {
            characterId: charId,
            prominence: "major" as const,
            introduces: true,
            isPrimary: true,
          },
        ],
        earlierRevisions: [
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            tellingTitle: "First light",
            publishedAt: "2027-06-15T18:00:00.000Z",
            versions: [
              {
                lang: "en",
                timeWindow: "day" as const,
                title: { en: "First light" },
                assetSha: "b".repeat(64),
                durationMs: 1000,
                bytes: 100,
                transcript: "old",
              },
            ],
          },
        ],
      },
    ],
    crossGroveLinks: [],
    externalPrerequisites: [],
    revisions: [
      {
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000099",
        fragmentId: fragId,
        revisionNo: 3,
        changeKind: "contingency" as const,
        contingencyRevisionNo: 3,
        versions: [
          {
            lang: "en",
            timeWindow: "day" as const,
            assetSha: sha,
            durationMs: 1000,
            bytes: 10,
            transcript: "now",
          },
        ],
      },
    ],
    questions: [],
    music: { cues: [] },
    ambienceZones: [],
    gatherings: [],
    assets: [{ sha, ext: "m4a", bytes: 10, kind: "narration" }],
    historyAssets: [
      { sha: "b".repeat(64), ext: "m4a", bytes: 100, kind: "narration" },
    ],
    ...extra,
  };
}

describe("ADR 0015 pack history fields", () => {
  it("strict GrovePack keeps earlierRevisions and historyAssets; revisions stay current-only", () => {
    const parsed = GrovePack.parse(minimalGrove());
    expect(parsed.revisions).toHaveLength(1);
    expect(parsed.revisions[0]?.revisionNo).toBe(3);
    expect(parsed.fragments[0]?.earlierRevisions).toHaveLength(1);
    expect(parsed.fragments[0]?.earlierRevisions?.[0]?.tellingTitle).toBe(
      "First light",
    );
    expect(parsed.fragments[0]?.earlierRevisions?.[0]?.publishedAt).toBe(
      "2027-06-15T18:00:00.000Z",
    );
    expect(parsed.fragments[0]?.earlierRevisions?.[0]?.versions[0]?.title).toEqual({
      en: "First light",
    });
    expect(parsed.historyAssets).toHaveLength(1);
    expect(parsed.fragments[0]?.characters[0]?.isPrimary).toBe(true);
  });

  it("tolerates earlierRevisions without tellingTitle or publishedAt", () => {
    const raw = minimalGrove();
    const earlier = raw.fragments[0]!.earlierRevisions![0]!;
    delete (earlier as { tellingTitle?: string }).tellingTitle;
    delete (earlier as { publishedAt?: string }).publishedAt;
    const parsed = GrovePackDevice.parse(raw);
    expect(parsed.fragments[0]?.earlierRevisions?.[0]?.tellingTitle).toBeUndefined();
    expect(parsed.fragments[0]?.earlierRevisions?.[0]?.publishedAt).toBeUndefined();
  });

  it("device GrovePackDevice keeps known history fields and strips unknowns", () => {
    const raw = minimalGrove({
      fragments: [
        {
          ...minimalGrove().fragments[0],
          earlierRevisions: [
            {
              ...minimalGrove().fragments[0]!.earlierRevisions![0],
              futureField: true,
            },
          ],
        },
      ],
    });
    const parsed = GrovePackDevice.parse(raw);
    expect(parsed.fragments[0]?.earlierRevisions?.[0]).toBeDefined();
    expect(
      (parsed.fragments[0]?.earlierRevisions?.[0] as { futureField?: boolean })
        .futureField,
    ).toBeUndefined();
  });

  it("manifestShas (installer) does not include historyAssets", () => {
    const parsed = GrovePack.parse(minimalGrove());
    const shas = manifestShas(parsed);
    expect(shas).toContain(sha);
    expect(shas).not.toContain("b".repeat(64));
  });

  it("old pack without history fields still parses on device", () => {
    const legacy = minimalGrove();
    delete (legacy.fragments[0] as { earlierRevisions?: unknown }).earlierRevisions;
    delete (legacy as { historyAssets?: unknown }).historyAssets;
    delete (legacy.fragments[0]!.characters[0] as { isPrimary?: unknown }).isPrimary;
    expect(GrovePackDevice.parse(legacy).revisions).toHaveLength(1);
  });

  it("region chronicles historyFragmentIds is optional and strips", () => {
    const region = {
      schema: 3 as const,
      regionId,
      packVersion: 1,
      builtAt: "2026-01-01T00:00:00.000Z",
      timezone: "America/Denver",
      sunReference: { lat: 40.7, lng: -111.8 },
      ambienceProfiles: [],
      landcover: null,
      ambienceZones: [],
      musicZones: [],
      musicCues: [],
      uiCues: [],
      chronicles: {
        characters: [
          {
            id: charId,
            publicName: { en: "River" },
            cardDescription: { en: "d" },
            portraitSha: sha,
            portraitAlt: { en: "a" },
            homeGroveId: groveId,
            leitmotifDescription: { en: "m" },
            highlights: [],
            historyFragmentIds: [fragId],
            unknownKey: 1,
          },
        ],
      },
      assets: [],
    };
    const parsed = RegionPackDevice.parse(region);
    expect(parsed.chronicles?.characters[0]?.historyFragmentIds).toEqual([fragId]);
    expect(
      (parsed.chronicles?.characters[0] as { unknownKey?: number }).unknownKey,
    ).toBeUndefined();
  });
});
