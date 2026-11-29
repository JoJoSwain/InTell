import { parsePackIndexEntries } from "./parseIndex";

const valid = {
  scope: "grove" as const,
  id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
  version: 1,
  manifestPath: "packs/grove/x/1.json",
  manifestSha256: "a".repeat(64),
  bytesTotal: 10,
  name: { en: "Grove" },
  bbox: [-111.93, 40.96, -111.91, 40.97] as [number, number, number, number],
};

describe("parsePackIndexEntries", () => {
  it("keeps valid entries and skips invalid with pack-index-skip breadcrumb", () => {
    const skips: string[] = [];
    const bad = {
      ...valid,
      id: "bbbbbbbb-bbbb-4ccc-8ddd-000000000099",
      scope: "region" as const,
      bbox: null,
    };
    const out = parsePackIndexEntries([valid, bad, { nope: true }], (m) => {
      skips.push(m);
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.id).toBe(valid.id);
    expect(skips).toHaveLength(2);
    expect(skips[0]).toMatch(/^pack-index-skip region bbbbbbbb bbox$/);
    expect(skips[1]).toMatch(/^pack-index-skip \? unknown /);
  });

  it("throws when the payload is not an array", () => {
    expect(() => parsePackIndexEntries({ entries: [] })).toThrow(
      /not an array/,
    );
  });
});
