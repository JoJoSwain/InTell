import { describe, expect, it } from "vitest";
import {
  chronicleReplay,
  completedEpochForWindow,
  effectiveRevealedIds,
  isRevealed,
  isUnlocked,
  markerState,
  memberSatisfied,
  pickVersion,
  revealedFragmentIds,
  revealsToWrite,
  unlockedFragmentIds,
  unlocksToWrite,
  type CompletionRow,
  type FragmentInput,
} from "./unlock";

function fragment(overrides: Partial<FragmentInput> = {}): FragmentInput {
  return {
    id: "frag-a",
    groveId: "grove-1",
    tier: "leaf",
    visibility: "standard",
    retired: false,
    lat: 40.98,
    lng: -111.9,
    radiusM: 10,
    requires: [],
    threadIds: [],
    contingencyRevisionNo: 1,
    versions: [
      { lang: "en", timeWindow: "day" },
      { lang: "en", timeWindow: "night" },
    ],
    ...overrides,
  };
}

function completion(
  fragmentId: string,
  revisionNo: number,
  timeWindow: "day" | "night" = "day",
  onSite = true,
): CompletionRow {
  return { fragmentId, revisionNo, timeWindow, onSite };
}

describe("pickVersion", () => {
  const versions = [
    { lang: "en", timeWindow: "day" as const },
    { lang: "es", timeWindow: "day" as const },
    { lang: "en", timeWindow: "night" as const },
  ];

  it("prefers the device language, then en, then any version for the window", () => {
    expect(pickVersion(versions, "day", "es")?.lang).toBe("es");
    expect(pickVersion(versions, "day", "fr")?.lang).toBe("en");
    expect(pickVersion([{ lang: "es", timeWindow: "day" }], "day", "fr")?.lang).toBe(
      "es",
    );
    expect(pickVersion(versions, "night", "es")?.lang).toBe("en");
    expect(pickVersion([{ lang: "en", timeWindow: "day" }], "night", "en")).toBeUndefined();
  });
});

describe("memberSatisfied", () => {
  const needed = fragment({ id: "needed", contingencyRevisionNo: 3 });
  const other = fragment({ id: "other", contingencyRevisionNo: 1 });

  it("accepts a completion at or after the member's epoch, in either window", () => {
    expect(
      memberSatisfied("needed", [needed], [], [completion("needed", 3, "night")]),
    ).toBe(true);
    expect(
      memberSatisfied("needed", [needed], [], [completion("needed", 4, "day")]),
    ).toBe(true);
    expect(
      memberSatisfied("needed", [needed], [], [completion("needed", 2)]),
    ).toBe(false);
  });

  it("uses externalPrerequisites and treats an unknown member as never completed", () => {
    expect(
      memberSatisfied(
        "bridge",
        [other],
        [{ fragmentId: "bridge", groveId: "grove-2", contingencyRevisionNo: 2 }],
        [completion("bridge", 2)],
      ),
    ).toBe(true);
    expect(
      memberSatisfied("missing", [other], [], [completion("missing", 9)]),
    ).toBe(false);
  });

  it("rejects an off-site completion for the group (ADR 0014)", () => {
    expect(
      memberSatisfied("needed", [needed], [], [completion("needed", 3, "day", false)]),
    ).toBe(false);
  });
});

describe("isUnlocked and unlocksToWrite", () => {
  const a = fragment({ id: "a" });
  const b = fragment({ id: "b", requires: [["a"]] });
  const either = fragment({ id: "either", requires: [["a", "missing"]] });
  const both = fragment({ id: "both", requires: [["a"], ["b"]] });
  const emptyGroup = fragment({ id: "empty", requires: [[]] });
  const fragments = [a, b, either, both, emptyGroup];

  it("unlocks a fragment with no groups and asks for a row", () => {
    expect(isUnlocked(a, fragments, [], [], [])).toEqual({
      unlocked: true,
      shouldWriteUnlock: true,
    });
  });

  it("is an AND of OR groups", () => {
    const doneA = [completion("a", 1)];
    expect(isUnlocked(either, fragments, [], doneA, []).unlocked).toBe(true);
    expect(isUnlocked(both, fragments, [], doneA, []).unlocked).toBe(false);
    expect(
      isUnlocked(both, fragments, [], [...doneA, completion("b", 1)], []).unlocked,
    ).toBe(true);
  });

  it("keeps an unlocks row after a prerequisite contingency, and does not ask to write it again", () => {
    const reset = fragment({ id: "a", contingencyRevisionNo: 3 });
    const child = fragment({ id: "b", requires: [["a"]] });
    const held = isUnlocked(
      child,
      [reset, child],
      [],
      [completion("a", 1)],
      [{ fragmentId: "b" }],
    );
    expect(held).toEqual({ unlocked: true, shouldWriteUnlock: false });
    expect(isUnlocked(child, [reset, child], [], [completion("a", 1)], []).unlocked).toBe(
      false,
    );
  });

  it("treats an empty group as unsatisfied", () => {
    expect(isUnlocked(emptyGroup, fragments, [], [], []).unlocked).toBe(false);
  });

  it("builds unlockedFragmentIds from completions and unlock rows", () => {
    expect([...unlockedFragmentIds(fragments, [], [], [])]).toEqual(["a"]);
    expect(
      [...unlockedFragmentIds(fragments, [], [completion("a", 1)], [])].sort(),
    ).toEqual(["a", "b", "either"]);
  });

  it("lists every new unlock in input order", () => {
    expect(unlocksToWrite(fragments, [], [completion("a", 1)], [])).toEqual([
      "a",
      "b",
      "either",
    ]);
    expect(unlocksToWrite(fragments, [], [], [{ fragmentId: "a" }])).toEqual([]);
  });
});

describe("revealedFragmentIds (ADR 0010)", () => {
  const root = fragment({ id: "root", tier: "root", requires: [] });
  const branch = fragment({ id: "branch", tier: "branch", requires: [["root"]] });
  const andLeaf = fragment({
    id: "and-leaf",
    tier: "leaf",
    requires: [["root"], ["branch"]],
  });
  const cross = fragment({
    id: "cross",
    groveId: "grove-2",
    tier: "branch",
    requires: [["bridge"]],
  });

  it("always reveals roots with no prerequisites", () => {
    expect(isRevealed(root, [root], [], [])).toBe(true);
    expect([...revealedFragmentIds([root, branch], [], [])]).toEqual(["root"]);
  });

  it("reveals a simple child when its parent is completed", () => {
    const done = [completion("root", 1)];
    expect(isRevealed(branch, [root, branch], [], done)).toBe(true);
    expect(isUnlocked(branch, [root, branch], [], done, []).unlocked).toBe(true);
  });

  it("AND-prerequisites: one parent completed → revealed but locked", () => {
    const frags = [root, branch, andLeaf];
    const done = [completion("root", 1)];
    expect(isRevealed(andLeaf, frags, [], done)).toBe(true);
    expect(isUnlocked(andLeaf, frags, [], done, []).unlocked).toBe(false);
    expect([...revealedFragmentIds(frags, [], done)].sort()).toEqual([
      "and-leaf",
      "branch",
      "root",
    ]);
  });

  it("a story stopped early (no completion) reveals nothing further", () => {
    // No completion row for root — branch stays unrevealed.
    expect(isRevealed(branch, [root, branch], [], [])).toBe(false);
    expect([...revealedFragmentIds([root, branch, andLeaf], [], [])]).toEqual([
      "root",
    ]);
  });

  it("cross-grove prerequisites use external epochs", () => {
    const external = [
      { fragmentId: "bridge", groveId: "grove-1", contingencyRevisionNo: 1 },
    ];
    expect(isRevealed(cross, [cross], external, [])).toBe(false);
    expect(
      isRevealed(cross, [cross], external, [completion("bridge", 1)]),
    ).toBe(true);
  });
});

describe("markerState", () => {
  const base = {
    external: [],
    unlocks: [],
    timeWindow: "day" as const,
    lang: "en",
  };

  it("is full opacity and playable when unlocked, in window, and unheard", () => {
    const frag = fragment();
    expect(
      markerState({ ...base, fragment: frag, fragments: [frag], completions: [] }),
    ).toEqual({ opacity: 1, playableNow: true, pulse: "tier", hidden: false });
  });

  it("is 35% when locked or out of window", () => {
    const locked = fragment({ id: "locked", requires: [["missing"]] });
    expect(
      markerState({
        ...base,
        fragment: locked,
        fragments: [locked],
        completions: [],
      }).opacity,
    ).toBe(0.35);
    const dayOnly = fragment({ versions: [{ lang: "en", timeWindow: "day" }] });
    expect(
      markerState({
        ...base,
        fragment: dayOnly,
        fragments: [dayOnly],
        completions: [],
        timeWindow: "night",
      }),
    ).toMatchObject({ opacity: 0.35, playableNow: false });
  });

  it("stays at full opacity once completed in window, without playing again", () => {
    const frag = fragment();
    expect(
      markerState({
        ...base,
        fragment: frag,
        fragments: [frag],
        completions: [completion("frag-a", 1)],
      }),
    ).toEqual({ opacity: 1, playableNow: false, pulse: "none", hidden: false });
  });

  it("Day done leaves Night first listen playable (ADR 0014)", () => {
    const frag = fragment();
    expect(
      markerState({
        ...base,
        fragment: frag,
        fragments: [frag],
        completions: [completion("frag-a", 1, "day")],
        timeWindow: "night",
      }),
    ).toMatchObject({ opacity: 1, playableNow: true, pulse: "tier" });
    expect(completedEpochForWindow(frag, [completion("frag-a", 1, "day")], "night")).toBe(
      false,
    );
  });

  it("Night done leaves Day first listen playable (ADR 0014)", () => {
    const frag = fragment();
    expect(
      markerState({
        ...base,
        fragment: frag,
        fragments: [frag],
        completions: [completion("frag-a", 1, "night")],
        timeWindow: "day",
      }),
    ).toMatchObject({ playableNow: true, pulse: "tier" });
  });

  it("pulses changed only while playable, and tier while unexplored", () => {
    const frag = fragment({ contingencyRevisionNo: 3 });
    expect(
      markerState({
        ...base,
        fragment: frag,
        fragments: [frag],
        completions: [completion("frag-a", 1)],
      }),
    ).toMatchObject({ opacity: 1, playableNow: true, pulse: "changed" });
    const dayOnly = fragment({
      contingencyRevisionNo: 3,
      versions: [{ lang: "en", timeWindow: "day" }],
    });
    expect(
      markerState({
        ...base,
        fragment: dayOnly,
        fragments: [dayOnly],
        completions: [completion("frag-a", 1)],
        timeWindow: "night",
      }),
    ).toMatchObject({ opacity: 0.35, playableNow: false, pulse: "none" });
  });

  it("does not pulse a locked fragment", () => {
    const locked = fragment({ requires: [["missing"]] });
    expect(
      markerState({
        ...base,
        fragment: locked,
        fragments: [locked],
        completions: [],
      }).pulse,
    ).toBe("none");
  });

  it("hides a retired fragment", () => {
    const frag = fragment({ retired: true });
    expect(
      markerState({ ...base, fragment: frag, fragments: [frag], completions: [] }),
    ).toEqual({ opacity: 0, playableNow: false, pulse: "none", hidden: true });
  });

  it("uses the language fallback when deciding there is a version", () => {
    const frag = fragment({ versions: [{ lang: "en", timeWindow: "day" }] });
    expect(
      markerState({
        ...base,
        fragment: frag,
        fragments: [frag],
        completions: [],
        lang: "es",
      }).playableNow,
    ).toBe(true);
  });
});

describe("chronicleReplay", () => {
  const frag = fragment({ contingencyRevisionNo: 3 });

  it("replays only the on-site window completed since the current epoch", () => {
    const rows = [
      completion("frag-a", 1, "day"),
      completion("frag-a", 4, "day"),
      completion("frag-a", 3, "night", false),
    ];
    expect(chronicleReplay(frag, rows, "day")).toBe(true);
    expect(chronicleReplay(frag, rows, "night")).toBe(false);
    expect(chronicleReplay(frag, [completion("frag-a", 2, "day")], "day")).toBe(false);
  });
});

describe("effectiveRevealedIds sticky (ADR 0014)", () => {
  const root = fragment({ id: "root", tier: "root", requires: [] });
  const branch = fragment({ id: "branch", tier: "branch", requires: [["root"]] });

  it("keeps a stored reveal after a parent Contingency hides live reveal", () => {
    const resetRoot = fragment({
      id: "root",
      tier: "root",
      contingencyRevisionNo: 3,
    });
    const child = fragment({ id: "branch", tier: "branch", requires: [["root"]] });
    const stored = [{ fragmentId: "branch" }];
    const done = [completion("root", 1)]; // old epoch — live isRevealed false
    expect(isRevealed(child, [resetRoot, child], [], done)).toBe(false);
    expect(
      [...effectiveRevealedIds({
        fragments: [resetRoot, child],
        external: [],
        completions: done,
        unlocks: [{ fragmentId: "branch" }],
        storedReveals: stored,
      })].sort(),
    ).toEqual(["branch", "root"]);
  });

  it("revealsToWrite includes unlocked and live-revealed ids not yet stored", () => {
    const done = [completion("root", 1)];
    expect(
      revealsToWrite([root, branch], [], done, [], []),
    ).toEqual(["root", "branch"]);
    expect(
      revealsToWrite([root, branch], [], done, [], [{ fragmentId: "root" }]),
    ).toEqual(["branch"]);
  });
});
