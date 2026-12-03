import { keyColor } from "@intell/shared";
import {
  buildMomentRow,
  buildTiesChip,
  fieldNoteVisible,
  groupChroniclesGrid,
  hasEndingGold,
  selectSimpleCardState,
  type GridCharacter,
} from "./state";

describe("selectSimpleCardState", () => {
  it("selects met / new / notMet grid and bubble", () => {
    expect(
      selectSimpleCardState({ met: true, seenAt: "2026-01-01", surface: "grid" }),
    ).toBe("met");
    expect(
      selectSimpleCardState({ met: true, seenAt: null, surface: "grid" }),
    ).toBe("new");
    expect(
      selectSimpleCardState({ met: false, seenAt: null, surface: "grid" }),
    ).toBe("notMetGrid");
    expect(
      selectSimpleCardState({ met: false, seenAt: null, surface: "bubble" }),
    ).toBe("notMetBubble");
  });
});

describe("hasEndingGold", () => {
  it("turns gold only after an ending featuring completion on site", () => {
    expect(
      hasEndingGold({
        featuringEndingFragmentIds: ["end-1"],
        completions: [{ fragment_id: "end-1", time_window: "day", on_site: 0 }],
      }),
    ).toBe(false);
    expect(
      hasEndingGold({
        featuringEndingFragmentIds: ["end-1"],
        completions: [{ fragment_id: "end-1", time_window: "day", on_site: 1 }],
      }),
    ).toBe(true);
  });
});

describe("fieldNoteVisible", () => {
  it("gates on field-note fragment completed on site", () => {
    expect(
      fieldNoteVisible({
        fieldNote: "Come walk.",
        fieldNoteFragmentId: "fn-1",
        completions: [],
      }),
    ).toBeNull();
    expect(
      fieldNoteVisible({
        fieldNote: "Come walk.",
        fieldNoteFragmentId: "fn-1",
        completions: [{ fragment_id: "fn-1", time_window: "day", on_site: 1 }],
      }),
    ).toBe("Come walk.");
  });
});

describe("buildMomentRow", () => {
  it("covers heard, unheard, unrevealed, and after dark when both windows exist", () => {
    const unrevealed = buildMomentRow({
      slot: 1,
      fragmentId: "h1",
      title: "River",
      teaser: "t",
      retired: false,
      revealed: false,
      completions: [],
      hasDayVersion: true,
      hasNightVersion: true,
    });
    expect(unrevealed.label).toBe("? Not revealed yet");
    expect(unrevealed.day).toBe("unrevealed");

    const unheard = buildMomentRow({
      slot: 1,
      fragmentId: "h1",
      title: "River",
      teaser: "t",
      retired: false,
      revealed: true,
      completions: [],
      hasDayVersion: true,
      hasNightVersion: true,
    });
    expect(unheard.label).toBe("Not heard yet");
    expect(unheard.canReplay).toBe(false);

    const afterDark = buildMomentRow({
      slot: 1,
      fragmentId: "h1",
      title: "River",
      teaser: "t",
      retired: false,
      revealed: true,
      completions: [{ fragment_id: "h1", time_window: "day", on_site: 1 }],
      hasDayVersion: true,
      hasNightVersion: true,
    });
    expect(afterDark.afterDark).toBe(true);
    expect(afterDark.hasDayVersion).toBe(true);
    expect(afterDark.hasNightVersion).toBe(true);
    expect(afterDark.day).toBe("heard");
    expect(afterDark.night).toBe("unheard");
    expect(afterDark.canReplay).toBe(true);
  });

  it("Day-only: sun mark only, never after dark", () => {
    const row = buildMomentRow({
      slot: 1,
      fragmentId: "h1",
      title: "Noon",
      teaser: "t",
      retired: false,
      revealed: true,
      completions: [{ fragment_id: "h1", time_window: "day", on_site: 1 }],
      hasDayVersion: true,
      hasNightVersion: false,
    });
    expect(row.hasDayVersion).toBe(true);
    expect(row.hasNightVersion).toBe(false);
    expect(row.afterDark).toBe(false);
    expect(row.day).toBe("heard");
    expect(row.canReplay).toBe(true);
  });

  it("Night-only: moon mark only, never after dark", () => {
    const row = buildMomentRow({
      slot: 1,
      fragmentId: "h1",
      title: "Dusk",
      teaser: "t",
      retired: false,
      revealed: true,
      completions: [{ fragment_id: "h1", time_window: "night", on_site: 1 }],
      hasDayVersion: false,
      hasNightVersion: true,
    });
    expect(row.hasDayVersion).toBe(false);
    expect(row.hasNightVersion).toBe(true);
    expect(row.afterDark).toBe(false);
    expect(row.night).toBe("heard");
    expect(row.canReplay).toBe(true);
  });
});

describe("buildTiesChip", () => {
  it("met shows initial + key colour; not met shows ?", () => {
    const met = buildTiesChip({
      characterId: "c1",
      name: "River",
      met: true,
      keyColor: keyColor("E minor"),
    });
    expect(met.initial).toBe("R");
    expect(met.keyColor).toBe("#817437");

    const notMet = buildTiesChip({
      characterId: "c2",
      name: "Stone",
      met: false,
      keyColor: null,
    });
    expect(notMet.initial).toBe("?");
    expect(notMet.met).toBe(false);
  });
});

describe("groupChroniclesGrid", () => {
  it("groups by homeGroveId and orders met then story order", () => {
    const chars: GridCharacter[] = [
      {
        id: "b",
        name: "B",
        homeGroveId: "g1",
        homeGroveKey: "E minor",
        introStoryOrder: 2,
        met: true,
        seenAt: null,
        simpleState: "new",
      },
      {
        id: "a",
        name: "A",
        homeGroveId: "g1",
        homeGroveKey: "E minor",
        introStoryOrder: 1,
        met: false,
        seenAt: null,
        simpleState: "notMetGrid",
      },
      {
        id: "c",
        name: "C",
        homeGroveId: "g2",
        homeGroveKey: "E minor",
        introStoryOrder: 1,
        met: true,
        seenAt: "x",
        simpleState: "met",
      },
    ];
    const sections = groupChroniclesGrid({
      characters: chars,
      groveNameById: new Map([
        ["g1", "Home"],
        ["g2", "Other"],
      ]),
      keyColorFor: (k) => (k ? keyColor(k) : null),
    });
    expect(sections).toHaveLength(2);
    expect(sections.map((s) => s.homeGroveId).sort()).toEqual(["g1", "g2"]);
    const home = sections.find((s) => s.homeGroveId === "g1")!;
    expect(home.characters.map((c) => c.id)).toEqual(["b", "a"]);
    expect(home.keyColor).toBe("#817437");
  });

  it("uses muted fallback from keyColorFor when key is missing", () => {
    const sections = groupChroniclesGrid({
      characters: [
        {
          id: "a",
          name: "A",
          homeGroveId: "g1",
          homeGroveKey: undefined,
          introStoryOrder: 1,
          met: true,
          seenAt: "x",
          simpleState: "met",
        },
      ],
      groveNameById: new Map([["g1", "Home"]]),
      keyColorFor: () => "#8FA4B0",
    });
    expect(sections[0]?.keyColor).toBe("#8FA4B0");
  });
});
