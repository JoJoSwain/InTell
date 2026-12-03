/**
 * ADR 0015 Prior Tellings model — epoch × window rows + month-year groups.
 */
import { useSessionStore, resetProgressBumpForTests } from "../session/SessionStore";
import {
  buildPriorTellings,
  groupPriorTellings,
  unlockedHistoryBytesForGrove,
  type PriorTellingCompletion,
  type PriorTellingRow,
} from "./priorTellings";
import type { GrovePack } from "@intell/shared";

const shaNow = "a".repeat(64);
const shaDay = "b".repeat(64);
const shaNight = "c".repeat(64);
const shaDay2 = "d".repeat(64);
const groveId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const fragId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const charId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";

function grovePack(extraEarlier?: GrovePack["fragments"][0]["earlierRevisions"]): GrovePack {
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
        earlierRevisions: extraEarlier ?? [
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            tellingTitle: "First light",
            publishedAt: "2027-06-15T18:00:00.000Z",
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay,
                durationMs: 1000,
                bytes: 100,
                transcript: "day old",
              },
              {
                lang: "en",
                timeWindow: "night",
                title: { en: "Beginning" },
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
      { sha: shaDay2, ext: "m4a", bytes: 50_000, kind: "narration" },
    ],
  } as GrovePack;
}

function unlocked(): PriorTellingCompletion[] {
  return [{ fragment_id: fragId, revision_no: 3, on_site: 1 }];
}

function labelsHaveNoRevisionNumbers(rows: readonly PriorTellingRow[]) {
  for (const r of rows) {
    expect(r.title).not.toMatch(/\bRev\b/i);
    expect(r.title).not.toMatch(/\brevision\b/i);
    // Contingency numbers must not appear as the label.
    expect(r.title).not.toBe(String(r.contingencyRevisionNo));
  }
}

describe("buildPriorTellings", () => {
  it("uses tellingTitle for both Day and Night; Day before Night when unlocked", () => {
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
    expect(rows[1]?.title).toBe("First light");
    expect(rows.every((r) => r.markFilled)).toBe(true);
    labelsHaveNoRevisionNumbers(rows);
  });

  it("falls back to version title when tellingTitle is null", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [
        grovePack([
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay,
                durationMs: 1000,
                bytes: 100,
                transcript: "day old",
              },
            ],
          },
        ]),
      ],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe("Beginning");
    labelsHaveNoRevisionNumbers(rows);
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

describe("groupPriorTellings", () => {
  it("groups by month-year across year boundaries; newest group first", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [
        grovePack([
          {
            revisionNo: 4,
            contingencyRevisionNo: 3,
            retired: false,
            tellingTitle: "Winter telling",
            publishedAt: "2028-01-10T12:00:00.000Z",
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay2,
                durationMs: 1000,
                bytes: 50,
                transcript: "w",
              },
            ],
          },
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            tellingTitle: "Summer telling",
            publishedAt: "2027-06-15T18:00:00.000Z",
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay,
                durationMs: 1000,
                bytes: 100,
                transcript: "s",
              },
              {
                lang: "en",
                timeWindow: "night",
                title: { en: "Beginning" },
                assetSha: shaNight,
                durationMs: 1000,
                bytes: 100,
                transcript: "sn",
              },
            ],
          },
        ]),
      ],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    const groups = groupPriorTellings(rows, "en-US");
    expect(groups).toHaveLength(2);
    expect(groups[0]?.heading).toBe("January 2028");
    expect(groups[1]?.heading).toBe("June 2027");
    expect(groups[0]?.rows[0]?.title).toBe("Winter telling");
    expect(groups[1]?.rows.map((r) => r.timeWindow)).toEqual(["day", "night"]);
    labelsHaveNoRevisionNumbers(rows);
  });

  it("orders Day before Night for the same telling inside a group", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [grovePack()],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    const groups = groupPriorTellings(rows, "en-US");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.heading).toBe("June 2027");
    expect(groups[0]?.rows.map((r) => r.timeWindow)).toEqual(["day", "night"]);
  });

  it("puts null publishedAt in a last unheaded group", () => {
    const rows = buildPriorTellings({
      characterId: charId,
      groves: [
        grovePack([
          {
            revisionNo: 2,
            contingencyRevisionNo: 1,
            retired: false,
            tellingTitle: "Legacy",
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay,
                durationMs: 1000,
                bytes: 100,
                transcript: "old",
              },
            ],
          },
          {
            revisionNo: 4,
            contingencyRevisionNo: 3,
            retired: false,
            tellingTitle: "Dated",
            publishedAt: "2027-06-01T00:00:00.000Z",
            versions: [
              {
                lang: "en",
                timeWindow: "day",
                title: { en: "Beginning" },
                assetSha: shaDay2,
                durationMs: 1000,
                bytes: 50,
                transcript: "d",
              },
            ],
          },
        ]),
      ],
      completions: unlocked(),
      assetUriBySha: new Map(),
    });
    const groups = groupPriorTellings(rows, "en-US");
    expect(groups).toHaveLength(2);
    expect(groups[0]?.heading).toBe("June 2027");
    expect(groups[0]?.rows[0]?.title).toBe("Dated");
    expect(groups[1]?.heading).toBeNull();
    expect(groups[1]?.rows[0]?.title).toBe("Legacy");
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
