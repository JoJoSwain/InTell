import { describe, expect, it } from "vitest";
import { computeTies } from "./ties";

const A = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";
const B = "aaaaaaaa-bbbb-4ccc-8ddd-000000000021";
const C = "aaaaaaaa-bbbb-4ccc-8ddd-000000000022";
const D = "aaaaaaaa-bbbb-4ccc-8ddd-000000000023";
const F1 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const F2 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000032";
const F3 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000033";
const F4 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000034";

const chars = [
  { id: A, englishName: "River", hasCard: true },
  { id: B, englishName: "Keeper", hasCard: true },
  { id: C, englishName: "Willow", hasCard: true },
  { id: D, englishName: "Moss", hasCard: false },
];

describe("computeTies", () => {
  it("orders by shared count desc, then English name, then id", () => {
    const links = [
      { fragmentId: F1, characterId: A, fragmentStatus: "published" },
      { fragmentId: F1, characterId: B, fragmentStatus: "published" },
      { fragmentId: F1, characterId: C, fragmentStatus: "published" },
      { fragmentId: F2, characterId: A, fragmentStatus: "published" },
      { fragmentId: F2, characterId: B, fragmentStatus: "published" },
      { fragmentId: F3, characterId: A, fragmentStatus: "published" },
      { fragmentId: F3, characterId: C, fragmentStatus: "published" },
    ];
    // B shares 2 (F1,F2); C shares 2 (F1,F3); name Keeper < Willow
    expect(computeTies(A, chars, links)).toEqual([B, C]);
  });

  it("excludes self and uncarded characters", () => {
    const links = [
      { fragmentId: F1, characterId: A, fragmentStatus: "published" },
      { fragmentId: F1, characterId: D, fragmentStatus: "published" },
      { fragmentId: F1, characterId: B, fragmentStatus: "published" },
    ];
    expect(computeTies(A, chars, links)).toEqual([B]);
  });

  it("ignores retired and draft fragments", () => {
    const links = [
      { fragmentId: F1, characterId: A, fragmentStatus: "published" },
      { fragmentId: F1, characterId: B, fragmentStatus: "published" },
      { fragmentId: F2, characterId: A, fragmentStatus: "retired" },
      { fragmentId: F2, characterId: C, fragmentStatus: "retired" },
      { fragmentId: F3, characterId: A, fragmentStatus: "draft" },
      { fragmentId: F3, characterId: C, fragmentStatus: "draft" },
    ];
    expect(computeTies(A, chars, links)).toEqual([B]);
  });

  it("caps at 3", () => {
    const extra = "aaaaaaaa-bbbb-4ccc-8ddd-000000000024";
    const more = [
      ...chars,
      { id: extra, englishName: "Ash", hasCard: true },
    ];
    const links = [
      { fragmentId: F1, characterId: A, fragmentStatus: "published" },
      { fragmentId: F1, characterId: B, fragmentStatus: "published" },
      { fragmentId: F1, characterId: C, fragmentStatus: "published" },
      { fragmentId: F1, characterId: extra, fragmentStatus: "published" },
      { fragmentId: F4, characterId: A, fragmentStatus: "published" },
      { fragmentId: F4, characterId: B, fragmentStatus: "published" },
      { fragmentId: F4, characterId: C, fragmentStatus: "published" },
      { fragmentId: F4, characterId: extra, fragmentStatus: "published" },
    ];
    const ties = computeTies(A, more, links);
    expect(ties).toHaveLength(3);
    // Ash, Keeper, Willow — name order when counts equal
    expect(ties).toEqual([extra, B, C]);
  });

  it("returns empty when no shared published fragments", () => {
    expect(computeTies(A, chars, [])).toEqual([]);
  });
});
