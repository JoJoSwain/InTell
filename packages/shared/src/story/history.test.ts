import { describe, expect, it } from "vitest";
import {
  collapseEarlierContingencyEpochs,
  droppedHistoryContingencies,
  earlierContingencyNosFromPackFragment,
  historyAssetsForGrove,
  historyBytesTotal,
  historyPinShas,
  historyUnlockedForFragment,
} from "./history";

describe("collapseEarlierContingencyEpochs", () => {
  it("collapses Corrections into their Contingency epoch, newest earlier first", () => {
    const revs = [
      { revisionNo: 1, contingencyRevisionNo: 1, changeKind: "contingency" as const },
      { revisionNo: 2, contingencyRevisionNo: 1, changeKind: "correction" as const },
      { revisionNo: 3, contingencyRevisionNo: 3, changeKind: "contingency" as const },
      { revisionNo: 4, contingencyRevisionNo: 3, changeKind: "correction" as const },
      { revisionNo: 5, contingencyRevisionNo: 5, changeKind: "contingency" as const },
    ];
    // Current contingency is 5 → earlier epochs 3 and 1, newest first; pack correction 4 and 2.
    expect(collapseEarlierContingencyEpochs(revs, 5)).toEqual([
      { revisionNo: 4, contingencyRevisionNo: 3, changeKind: "correction" },
      { revisionNo: 2, contingencyRevisionNo: 1, changeKind: "correction" },
    ]);
  });

  it("keeps Contingency alone when no Corrections", () => {
    const revs = [
      { revisionNo: 1, contingencyRevisionNo: 1, changeKind: "contingency" as const },
      { revisionNo: 2, contingencyRevisionNo: 2, changeKind: "contingency" as const },
    ];
    expect(collapseEarlierContingencyEpochs(revs, 2)).toEqual([
      { revisionNo: 1, contingencyRevisionNo: 1, changeKind: "contingency" },
    ]);
  });
});

describe("droppedHistoryContingencies", () => {
  it("lists previous epochs missing from proposed", () => {
    expect(droppedHistoryContingencies([1, 3, 5], [1, 5])).toEqual([3]);
    expect(droppedHistoryContingencies([1], [1, 2])).toEqual([]);
  });
});

describe("earlierContingencyNosFromPackFragment", () => {
  it("unions contingency nos from earlierRevisions", () => {
    expect(
      earlierContingencyNosFromPackFragment({
        earlierRevisions: [
          { contingencyRevisionNo: 3 },
          { contingencyRevisionNo: 1 },
          { contingencyRevisionNo: 3 },
        ],
      }),
    ).toEqual([1, 3]);
    expect(earlierContingencyNosFromPackFragment({})).toEqual([]);
  });
});

describe("historyPinShas", () => {
  it("unions version asset shas", () => {
    expect(
      historyPinShas([
        { versions: [{ assetSha: "b" }, { assetSha: "a" }] },
        { versions: [{ assetSha: "a" }] },
      ]),
    ).toEqual(["a", "b"]);
  });
});

describe("historyUnlockedForFragment", () => {
  it("unlocks when an on-site completion satisfies the current contingency", () => {
    expect(
      historyUnlockedForFragment({
        fragmentId: "f1",
        currentContingencyRevisionNo: 3,
        completions: [
          { fragmentId: "f1", revisionNo: 3, onSite: true },
        ],
      }),
    ).toBe(true);
    expect(
      historyUnlockedForFragment({
        fragmentId: "f1",
        currentContingencyRevisionNo: 3,
        completions: [
          { fragmentId: "f1", revisionNo: 4, onSite: true },
        ],
      }),
    ).toBe(true);
  });

  it("stays locked for off-site, other fragments, or pre-epoch revisions", () => {
    expect(
      historyUnlockedForFragment({
        fragmentId: "f1",
        currentContingencyRevisionNo: 3,
        completions: [
          { fragmentId: "f1", revisionNo: 3, onSite: false },
          { fragmentId: "f2", revisionNo: 3, onSite: true },
          { fragmentId: "f1", revisionNo: 2, onSite: true },
        ],
      }),
    ).toBe(false);
  });
});

const rev = (
  revisionNo: number,
  changeKind: "contingency" | "correction",
) => ({
  revisionNo,
  contingencyRevisionNo: revisionNo,
  changeKind,
});

describe("historyAssetsForGrove", () => {
  const fixture = {
    fragments: [
      {
        revisions: [
          rev(1, "contingency"),
          rev(2, "correction"),
          rev(3, "contingency"),
        ],
        currentContingencyNo: 3,
        assets: [
          { revisionNo: 1, sha: "old", bytes: 10_000_000 },
          { revisionNo: 2, sha: "tip", bytes: 5_000_000 },
          { revisionNo: 3, sha: "current", bytes: 1_000_000 },
        ],
      },
      {
        revisions: [rev(1, "contingency"), rev(2, "contingency")],
        currentContingencyNo: 2,
        assets: [
          { revisionNo: 1, sha: "tip", bytes: 5_000_000 },
          { revisionNo: 1, sha: "also", bytes: 100 },
          { revisionNo: 2, sha: "current", bytes: 1_000_000 },
        ],
      },
    ],
    installerShas: new Set(["current"]),
  };

  it("keeps the epoch tip, drops installer shas, and counts a sha once", () => {
    expect(historyAssetsForGrove(fixture).map((a) => a.sha)).toEqual([
      "also",
      "tip",
    ]);
    expect(historyBytesTotal(fixture)).toBe(5_000_100);
  });
});
