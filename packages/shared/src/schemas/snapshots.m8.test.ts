import { describe, expect, it } from "vitest";
import {
  CharacterSnapshot,
  FragmentSnapshot,
  parseSnapshot,
} from "./snapshots";

const fragBase = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
  groveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
  tier: "root" as const,
  isEnding: false,
  title: { en: "Meeting" },
  teaser: { en: "A soft hello" },
  location: { type: "Point" as const, coordinates: [-111.9, 40.9] as [number, number] },
  visibility: "standard" as const,
  storyOrder: 1,
  status: "published" as const,
  requires: [],
  threadIds: [],
};

const charBase = {
  id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000020",
  publicName: { en: "River" },
  publicIntro: { en: "You meet River." },
  status: "published" as const,
};

describe("M8 snapshot schemas", () => {
  it("FragmentSnapshot accepts character links without cardLine", () => {
    const parsed = FragmentSnapshot.parse({
      ...fragBase,
      characters: [
        {
          characterId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000020",
          prominence: "major",
          introduces: true,
        },
      ],
    });
    expect(parsed.characters[0]?.cardLine).toBeUndefined();
  });

  it("FragmentSnapshot still accepts legacy cardLine on character links", () => {
    const parsed = FragmentSnapshot.parse({
      ...fragBase,
      characters: [
        {
          characterId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000020",
          prominence: "major",
          introduces: true,
          cardLine: { en: "legacy" },
        },
      ],
    });
    expect(parsed.characters[0]?.cardLine).toEqual({ en: "legacy" });
  });

  it("CharacterSnapshot accepts pre-M8 shape (no hasCard / highlights)", () => {
    const parsed = parseSnapshot("character", charBase);
    expect(parsed.hasCard).toBeUndefined();
    expect(parsed.highlights).toBeUndefined();
  });

  it("CharacterSnapshot accepts M8 fields including highlights", () => {
    const parsed = CharacterSnapshot.parse({
      ...charBase,
      hasCard: true,
      homeGroveId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
      leitmotifAssetId: null,
      leitmotifDescription: { en: "a warm horn call" },
      highlights: [
        {
          slot: 1,
          fragmentId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
          title: { en: "Meeting" },
        },
      ],
    });
    expect(parsed.hasCard).toBe(true);
    expect(parsed.highlights).toHaveLength(1);
    expect(parsed.highlights?.[0]?.slot).toBe(1);
  });

  it("CharacterSnapshot accepts ADR 0011 card fields", () => {
    const parsed = CharacterSnapshot.parse({
      ...charBase,
      hasCard: true,
      cardRole: { en: "Guide" },
      cardQuote: { en: "Come walk with me." },
      cardQuoteFragmentId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
    });
    expect(parsed.cardRole).toEqual({ en: "Guide" });
    expect(parsed.cardQuoteFragmentId).toBe(
      "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
    );
  });

  it("CharacterSnapshot rejects highlight slot outside 1–3", () => {
    expect(() =>
      CharacterSnapshot.parse({
        ...charBase,
        highlights: [
          {
            slot: 4,
            fragmentId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
            title: { en: "bad" },
          },
        ],
      }),
    ).toThrow();
  });
});
