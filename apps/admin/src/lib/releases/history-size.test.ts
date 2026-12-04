import { describe, expect, it } from "vitest";
import { historyBytesTotal } from "@intell/shared";
import {
  HISTORY_LARGE_BYTES,
  estimateHistoryBytes,
  formatHistoryMb,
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
