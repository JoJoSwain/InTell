import { fragmentTimeWindows } from "./buildModel";
import type { GrovePack } from "@intell/shared";

function groveWithRevision(
  fragmentId: string,
  windows: ("day" | "night")[],
): GrovePack {
  return {
    schema: 4,
    groveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
    packVersion: 1,
    builtAt: "2026-01-01T00:00:00Z",
    grove: {
      id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
      name: { en: "Home" },
      premise: { en: "p" },
      boundary: { type: "MultiPolygon", coordinates: [] },
      allowsSpeakerWildlifeSounds: true,
      openingFragmentId: fragmentId,
      journeys: {},
    },
    characters: [],
    fragments: [
      {
        id: fragmentId,
        tier: "root",
        isEnding: false,
        requires: [],
        title: { en: "t" },
        teaser: { en: "t" },
        visibility: "standard",
        storyOrder: 1,
        retired: false,
        lat: 0,
        lng: 0,
        threadIds: [],
        characters: [],
      },
    ],
    crossGroveLinks: [],
    externalPrerequisites: [],
    revisions: [
      {
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000099",
        fragmentId,
        revisionNo: 1,
        changeKind: "original",
        contingencyRevisionNo: 1,
        versions: windows.map((timeWindow, i) => ({
          lang: "en",
          timeWindow,
          assetSha: "a".repeat(64),
          durationMs: 1000,
          bytes: 10,
          transcript: `t${i}`,
        })),
      },
    ],
    ambienceZones: [],
    gatherings: [],
    assets: [],
  } as unknown as GrovePack;
}

describe("fragmentTimeWindows", () => {
  const id = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";

  it("Day-only", () => {
    expect(fragmentTimeWindows(id, [groveWithRevision(id, ["day"])])).toEqual({
      hasDayVersion: true,
      hasNightVersion: false,
    });
  });

  it("Night-only", () => {
    expect(fragmentTimeWindows(id, [groveWithRevision(id, ["night"])])).toEqual({
      hasDayVersion: false,
      hasNightVersion: true,
    });
  });

  it("both Day and Night", () => {
    expect(
      fragmentTimeWindows(id, [groveWithRevision(id, ["day", "night"])]),
    ).toEqual({ hasDayVersion: true, hasNightVersion: true });
  });
});
