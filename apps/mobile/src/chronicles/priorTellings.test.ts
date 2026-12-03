/**
 * ADR 0015 Prior Tellings model — epoch × window rows.
 */
import { useSessionStore, resetProgressBumpForTests } from "../session/SessionStore";
import {
  buildPriorTellings,
  unlockedHistoryBytesForGrove,
  type PriorTellingCompletion,
} from "./priorTellings";
import type { GrovePack } from "@intell/shared";

const shaNow = "a".repeat(64);
const shaDay = "b".repeat(64);
const shaNight = "c".repeat(64);
const groveId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const fragId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const charId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";

function grovePack(): GrovePack {
  return {
    schema: 4,
    groveId,
    regionId,
    packVersion: 1,
    builtAt: "2026-01-01T00:00:00.000Z",
    grove: {
      id: groveId,
      name: { en: "Home" },
      premise: { en: "p" },
      boundary: {
        type: "MultiPolygon",
        coordinates: [[[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]]],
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
        portraitSha: shaNow,
        portraitAlt: { en: "alt" },
        homeGroveId: groveId,
      },
    ],
    fragments: [
      {
        id: fragId,
        tier: "root",
        isEnding: false,
        requires: [],
        title: { en: "Beginning" },
        teaser: { en: "t" },
        visibility: "standard",
        storyOrder: 1,
        retired: false,
        lat: 40.76,
        lng: -111.89,
        threadIds: [],
        characters: [
          {
            characterId: charId,
            prominence: "major",
            introduces: true,
            isPrimary: true,
          },
        ],
        earlierRevisions: [
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "First light" },
                assetSha: shaDay,
                durationMs: 1000,
                bytes: 100,
                transcript: "day old",
              },
              {
                lang: "en",
                timeWindow: "night",
                title: { en: "First dark" },
                assetSha: shaNight,
                durationMs: 1000,
                bytes: 100,
                transcript: "night old",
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
        changeKind: "contingency",
        contingencyRevisionNo: 3,
        versions: [
          {
            lang: "en",
            timeWindow: "day",
            assetSha: shaNow,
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
    assets: [{ sha: shaNow, ext: "m4a", bytes: 10, kind: "narration" }],
    historyAssets: [
      { sha: shaDay, ext: "m4a", bytes: 100_000, kind: "narration" },
      { sha: shaNight, ext: "m4a", bytes: 100_000, kind: "narration" },
    ],
  } as GrovePack;
}

function unlocked(): PriorTellingCompletion[] {
  return [{ fragment_id: fragId, revision_no: 3, on_site: 1 }];
}

describe("buildPriorTellings", () => {
  it("expands epoch × window, Day before Night, title only, when unlocked", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [grovePack()],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.timeWindow).toBe("day");
    expect(rows[0]?.title).toBe("First light");
    expect(rows[1]?.timeWindow).toBe("night");
    expect(rows[1]?.title).toBe("First dark");
    expect(rows.every((r) => r.markFilled)).toBe(true);
    expect(rows.every((r) => !r.title.startsWith("Earlier"))).toBe(true);
  });

  it("returns empty when current epoch is not completed on site", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [grovePack()],
      completions: [{ fragment_id: fragId, revision_no: 3, on_site: 0 }],
      assetUriBySha: new Map(),
    });
    expect(rows).toEqual([]);
  });

  it("returns empty when character is not primary", () => {
    const g = grovePack();
    g.fragments[0]!.characters[0]!.isPrimary = false;
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [g],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    expect(rows).toEqual([]);
  });
});

describe("unlockedHistoryBytesForGrove soft cap", () => {
  it("sums missing history bytes", () => {
    const { shas, bytesMissing } = unlockedHistoryBytesForGrove({
      grove: grovePack(),
      completions: unlocked(),
      presentShas: new Set(),
    });
    expect(shas.sort()).toEqual([shaDay, shaNight].sort());
    expect(bytesMissing).toBe(200_000);
  });

  it("skips already-present shas", () => {
    const { shas, bytesMissing } = unlockedHistoryBytesForGrove({
      grove: grovePack(),
      completions: unlocked(),
      presentShas: new Set([shaDay, shaNight]),
    });
    expect(shas).toEqual([]);
    expect(bytesMissing).toBe(0);
  });
});

describe("progressVersion rebuilds Prior Tellings without remount", () => {
  beforeEach(() => {
    resetProgressBumpForTests();
  });

  it("shows priorTellings after completion bump (one model rebuild)", async () => {
    const grove = grovePack();
    let completions: PriorTellingCompletion[] = [];
    let rows = buildPriorTellings({
      characterId: charId,
      groves: [grove],
      completions,
      assetUriBySha: new Map(),
    });
    expect(rows).toEqual([]);

    let loads = 0;
    const skip = { current: true };
    const unsub = useSessionStore.subscribe((state, prev) => {
      if (state.progressVersion === prev.progressVersion) return;
      if (skip.current) {
        skip.current = false;
        return;
      }
      loads += 1;
      rows = buildPriorTellings({
        characterId: charId,
        groves: [grove],
        completions,
        assetUriBySha: new Map(),
      });
    });

    useSessionStore.getState().bumpProgressVersion("resume");
    await Promise.resolve();
    await Promise.resolve();
    expect(loads).toBe(0);

    completions = unlocked();
    useSessionStore.getState().bumpProgressVersion("completion");
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(loads).toBe(1);
    expect(rows).toHaveLength(2);
    unsub();
  });
});
