import { describe, expect, it } from "vitest";
import { historyBytesTotal } from "@intell/shared";
import {
  HISTORY_LARGE_BYTES,
  HISTORY_QUERY_PAGE,
  estimateHistoryBytes,
  formatHistoryMb,
  historyBytesByGrove,
  historyLargeMessage,
  historyLargeWarning,
} from "./history-size";

const rev = (
  revisionNo: number,
  changeKind: "contingency" | "correction",
) => ({
  revisionNo,
  contingencyRevisionNo: revisionNo,
  changeKind,
});

/** One grove: a corrected earlier epoch, plus a current telling already in the installer. */
function fixtureGrove() {
  return {
    fragments: [
      {
        revisions: [
          rev(1, "contingency"),
          rev(2, "correction"),
          rev(3, "contingency"),
        ],
        currentContingencyNo: 3,
        assets: [
          { revisionNo: 1, sha: "epoch-start", bytes: 8_000_000 },
          { revisionNo: 2, sha: "epoch-tip", bytes: 12_000_000 },
          { revisionNo: 3, sha: "installer", bytes: 2_000_000 },
          { revisionNo: 2, sha: "installer", bytes: 2_000_000 },
        ],
      },
    ],
    installerShas: new Set(["installer"]),
  };
}

describe("estimateHistoryBytes", () => {
  it("on a fixture grove, the admin estimate equals buildGrovePack's historyBytesTotal", () => {
    const grove = fixtureGrove();
    const packHistoryBytesTotal = historyBytesTotal(grove);
    expect(estimateHistoryBytes(grove)).toBe(packHistoryBytesTotal);
    expect(packHistoryBytesTotal).toBe(12_000_000);
  });
});

describe("historyBytesByGrove", () => {
  it("counts a revision_versions row past the 1,000-row page", async () => {
    const historyCount = HISTORY_QUERY_PAGE + 1;
    const versions = Array.from({ length: historyCount }, (_, i) => ({
      revision_id: "rev-old",
      narration_asset_id: `asset-${i}`,
    }));
    versions.push({
      revision_id: "rev-current",
      narration_asset_id: "asset-current",
    });
    const assets = Array.from({ length: historyCount }, (_, i) => ({
      id: `asset-${i}`,
      sha256: `sha-${i}`,
      bytes: 10,
    }));
    assets.push({ id: "asset-current", sha256: "sha-current", bytes: 1 });
    const tables: Record<string, Record<string, unknown>[]> = {
      fragments: [{ id: "frag-1", grove_id: "grove-1" }],
      fragment_revisions: [
        {
          id: "rev-old",
          fragment_id: "frag-1",
          revision_no: 1,
          change_kind: "contingency",
        },
        {
          id: "rev-current",
          fragment_id: "frag-1",
          revision_no: 2,
          change_kind: "contingency",
        },
      ],
      revision_versions: versions,
      audio_assets: assets,
    };
    const supabase = {
      from(name: string) {
        const rows = tables[name] ?? [];
        let filtered = rows;
        return {
          select() {
            return this;
          },
          in(column: string, values: unknown[]) {
            const allowed = new Set(values);
            filtered = rows.filter((row) => allowed.has(row[column]));
            return this;
          },
          range(from: number, to: number) {
            return Promise.resolve({ data: filtered.slice(from, to + 1) });
          },
        };
      },
    };
    const bytes = await historyBytesByGrove(
      supabase as never,
      ["grove-1"],
    );
    expect(bytes.get("grove-1")).toBe(historyCount * 10);
  });
});

describe("historyLargeWarning", () => {
  it("stays quiet at and under 20 MB", () => {
    expect(historyLargeWarning("g", HISTORY_LARGE_BYTES)).toBeNull();
    expect(historyLargeWarning("g", HISTORY_LARGE_BYTES - 1)).toBeNull();
  });

  it("warns only the grove that is over, without failing the check", () => {
    const over = HISTORY_LARGE_BYTES + 1;
    const warnings = [
      historyLargeWarning("small", 100),
      historyLargeWarning("large", over),
    ].filter((w) => w !== null);
    expect(warnings.map((w) => w.grove_id)).toEqual(["large"]);
    expect(warnings[0]?.severity).toBe("warning");
    expect(warnings[0]?.code).toBe("HISTORY_LARGE");
    expect(warnings[0]?.message).toBe(historyLargeMessage(over));
  });

  it("formats megabytes to one decimal", () => {
    expect(formatHistoryMb(23.4 * 1024 * 1024)).toBe("23.4");
    expect(historyLargeMessage(23.4 * 1024 * 1024)).toContain("23.4 MB");
  });
});
