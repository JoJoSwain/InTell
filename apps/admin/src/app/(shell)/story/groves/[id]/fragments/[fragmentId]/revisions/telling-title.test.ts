import { describe, expect, it } from "vitest";
import {
  offersTellingTitleField,
  parseEarlierOriginalTitle,
  parseTellingTitle,
  tellingTitleForInsert,
  TELLING_TITLE_MAX,
} from "./telling-title";

describe("parseTellingTitle", () => {
  it("trims and accepts 1–60", () => {
    expect(parseTellingTitle("  Hello  ", { required: false })).toEqual({
      ok: true,
      value: "Hello",
    });
  });

  it("rejects over-long", () => {
    const r = parseTellingTitle("x".repeat(TELLING_TITLE_MAX + 1), {
      required: false,
    });
    expect(r.ok).toBe(false);
  });

  it("required empty fails", () => {
    expect(parseTellingTitle("  ", { required: true }).ok).toBe(false);
  });

  it("optional empty → null", () => {
    expect(parseTellingTitle("", { required: false })).toEqual({
      ok: true,
      value: null,
    });
  });
});

describe("tellingTitleForInsert", () => {
  it("Contingency after original requires title", () => {
    expect(
      tellingTitleForInsert({
        changeKind: "contingency",
        isFirst: false,
        tellingTitleRaw: "",
      }).ok,
    ).toBe(false);
  });

  it("original is optional", () => {
    expect(
      tellingTitleForInsert({
        changeKind: "contingency",
        isFirst: true,
        tellingTitleRaw: "",
      }),
    ).toEqual({ ok: true, value: null });
  });

  it("Correction always stores null", () => {
    expect(
      tellingTitleForInsert({
        changeKind: "correction",
        isFirst: false,
        tellingTitleRaw: "Should ignore",
      }),
    ).toEqual({ ok: true, value: null });
  });
});

describe("offersTellingTitleField", () => {
  it("hides the title field on a Correction", () => {
    expect(
      offersTellingTitleField({ isFirst: false, changeKind: "correction" }),
    ).toBe(false);
    expect(
      offersTellingTitleField({ isFirst: false, changeKind: "contingency" }),
    ).toBe(true);
    expect(
      offersTellingTitleField({ isFirst: true, changeKind: "contingency" }),
    ).toBe(true);
  });
});

describe("parseEarlierOriginalTitle", () => {
  it("requires earlier title on first Contingency when original blank", () => {
    expect(
      parseEarlierOriginalTitle({
        isFirstContingencyAfterOriginal: true,
        originalTitle: null,
        earlierTitleRaw: "",
      }).ok,
    ).toBe(false);
    expect(
      parseEarlierOriginalTitle({
        isFirstContingencyAfterOriginal: true,
        originalTitle: null,
        earlierTitleRaw: "  River then  ",
      }),
    ).toEqual({ ok: true, value: "River then" });
  });

  it("skips when original already named", () => {
    expect(
      parseEarlierOriginalTitle({
        isFirstContingencyAfterOriginal: true,
        originalTitle: "Already",
        earlierTitleRaw: "",
      }),
    ).toEqual({ ok: true, value: null });
  });

  it("skips when not the first Contingency after original", () => {
    expect(
      parseEarlierOriginalTitle({
        isFirstContingencyAfterOriginal: false,
        originalTitle: null,
        earlierTitleRaw: "",
      }),
    ).toEqual({ ok: true, value: null });
  });
});
