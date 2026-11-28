import { describe, expect, it, vi } from "vitest";
import {
  ARCHIVE_TTL_SEC,
  WHOLE_LIBRARY_DIR,
  archiveExpiresAt,
  buildManifestJson,
  exportAuditInsert,
  formatCharacterNotesMarkdown,
  handleExportArchive,
  parseStagingPath,
  partitionCharacters,
  partitionThreads,
  signManifestAssets,
  type ExportDeps,
} from "../../../supabase/functions/export-archive/handler.ts";

function baseDeps(overrides: Partial<ExportDeps> = {}): {
  deps: ExportDeps;
  logs: string[];
} {
  const logs: string[] = [];
  const deps: ExportDeps = {
    log: (event) => logs.push(`export-archive ${event}`),
    buildFiles: async () => ({
      files: [{ path: "manifest.json", content: '{"version":1}' }],
      scope: { regionId: null },
    }),
    zip: async () => new Uint8Array([0x50, 0x4b]),
    audit: async () => undefined,
    ...overrides,
  };
  return { deps, logs };
}

describe("export-archive handler", () => {
  it("returns 400 for a bad body", async () => {
    const { deps, logs } = baseDeps();
    const res = await handleExportArchive({ regionId: "not-a-uuid" }, deps);
    expect(res.status).toBe(400);
    expect(logs.some((l) => l.includes("invalid-body"))).toBe(true);
  });

  it("returns a zip on success", async () => {
    const { deps, logs } = baseDeps();
    const res = await handleExportArchive({}, deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/zip");
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf[0]).toBe(0x50);
    expect(logs.some((l) => l.endsWith(" ok"))).toBe(true);
  });

  it("records an audit row with the actor, export_archive, and scope", async () => {
    const actor = "bbbbbbbb-bbbb-4ccc-8ddd-000000000099";
    const regionId = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
    const rows: ReturnType<typeof exportAuditInsert>[] = [];
    const { deps } = baseDeps({
      buildFiles: async () => ({
        files: [{ path: "manifest.json", content: "{}" }],
        scope: { regionId },
      }),
      audit: async (scope) => {
        rows.push(exportAuditInsert(actor, scope));
      },
    });
    const res = await handleExportArchive({ regionId }, deps);
    expect(res.status).toBe(200);
    expect(rows).toEqual([
      {
        actor,
        action: "export_archive",
        entity: "region",
        entity_id: regionId,
        detail: { scope: regionId },
      },
    ]);

    const all = exportAuditInsert(actor, { regionId: null });
    expect(all.action).toBe("export_archive");
    expect(all.detail.scope).toBe("all");
    expect(all.actor).toBe(actor);
  });

  it("signs every manifest asset via per-bucket batches", async () => {
    const expiresAt = archiveExpiresAt(1_700_000_000_000, ARCHIVE_TTL_SEC);
    expect(parseStagingPath("staging-audio/abc.m4a")).toEqual({
      bucket: "staging-audio",
      objectPath: "abc.m4a",
    });
    const signBatch = vi.fn(
      async (bucket: string, objectPaths: string[]) => {
        const map = new Map<string, string | null>();
        for (const p of objectPaths) {
          map.set(p, `https://signed.test/${bucket}/${p}?token=1`);
        }
        return map;
      },
    );
    const signed = await signManifestAssets(
      [
        {
          sha256: "aaa",
          kind: "narration",
          storagePath: "staging-audio/aaa.m4a",
          media: "audio",
          isPublic: false,
          ext: "m4a",
        },
        {
          sha256: "ccc",
          kind: "bed",
          storagePath: "staging-audio/ccc.m4a",
          media: "audio",
          isPublic: false,
          ext: "m4a",
        },
        {
          sha256: "bbb",
          kind: "image",
          storagePath: "staging-images/bbb.png",
          media: "image",
          isPublic: true,
          ext: "png",
        },
      ],
      expiresAt,
      signBatch,
    );
    expect(signed).toHaveLength(3);
    for (const asset of signed) {
      expect(asset.url).toMatch(/^https:\/\/signed\.test\//);
      expect(asset.expiresAt).toBe(expiresAt);
    }
    // One batch call per bucket — not one request per asset.
    expect(signBatch).toHaveBeenCalledTimes(2);
    expect(signBatch).toHaveBeenCalledWith("staging-audio", [
      "aaa.m4a",
      "ccc.m4a",
    ]);
    expect(signBatch).toHaveBeenCalledWith("staging-images", ["bbb.png"]);
  });

  it("returns 404 when region is missing", async () => {
    const { deps } = baseDeps({
      buildFiles: async () => ({ error: "region not found", status: 404 }),
    });
    const res = await handleExportArchive(
      { regionId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001" },
      deps,
    );
    expect(res.status).toBe(404);
  });
});

describe("DB-2 region story-notes scope", () => {
  const groveA = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
  const groveB = "aaaaaaaa-bbbb-4ccc-8ddd-0000000000c0";

  it("region export character notes omit other-region homes; unscoping goes to whole-library", () => {
    const chars = [
      {
        id: "c-a",
        name: "River A",
        notes: "REGION_A_NOTE",
        home_grove_id: groveA,
      },
      {
        id: "c-b",
        name: "Bridge B",
        notes: "REGION_B_NOTE",
        home_grove_id: groveB,
      },
      {
        id: "c-none",
        name: "Wanderer",
        notes: "NO_HOME_NOTE",
        home_grove_id: null,
      },
    ];
    const { inRegion, wholeLibrary } = partitionCharacters(
      chars,
      new Set([groveA]),
    );
    const scopedMd = formatCharacterNotesMarkdown(inRegion);
    expect(scopedMd).toContain("REGION_A_NOTE");
    expect(scopedMd).not.toContain("REGION_B_NOTE");
    expect(scopedMd).not.toContain("NO_HOME_NOTE");
    expect(wholeLibrary.map((c) => c.notes)).toEqual(["NO_HOME_NOTE"]);
    expect(formatCharacterNotesMarkdown(wholeLibrary)).toContain("NO_HOME_NOTE");
    expect(formatCharacterNotesMarkdown(wholeLibrary)).not.toContain(
      "REGION_B_NOTE",
    );
  });

  it("threads linked only outside the region are omitted from the archive", () => {
    const threads = [
      { id: "t-in", title: "In", notes: "IN_REGION_THREAD" },
      { id: "t-out", title: "Out", notes: "OTHER_REGION_THREAD" },
      { id: "t-free", title: "Free", notes: "UNLINKED_THREAD" },
    ];
    const { inRegion, wholeLibrary } = partitionThreads(
      threads,
      new Set(["t-in"]),
      new Set(["t-in", "t-out"]),
    );
    expect(inRegion.map((t) => t.notes)).toEqual(["IN_REGION_THREAD"]);
    expect(wholeLibrary.map((t) => t.notes)).toEqual(["UNLINKED_THREAD"]);
    expect(inRegion.find((t) => t.notes === "OTHER_REGION_THREAD")).toBeUndefined();
    expect(
      wholeLibrary.find((t) => t.notes === "OTHER_REGION_THREAD"),
    ).toBeUndefined();
  });

  it("manifest declares whole-library paths when a region export includes them", () => {
    const json = JSON.parse(
      buildManifestJson({
        regionId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
        assets: [],
        wholeLibraryPaths: [
          `${WHOLE_LIBRARY_DIR}/story-notes/character-notes.md`,
        ],
        generatedAt: "2026-01-01T00:00:00.000Z",
      }),
    );
    expect(json.wholeLibrary.included).toBe(true);
    expect(json.wholeLibrary.paths[0]).toContain(WHOLE_LIBRARY_DIR);
  });
});
