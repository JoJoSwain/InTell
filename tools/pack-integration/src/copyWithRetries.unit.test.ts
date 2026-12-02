/**
 * Pack-copy fail-closed retries (no Deno APIs — safe under Node/vitest).
 */
import { describe, expect, it, vi } from "vitest";
import {
  copyWithRetries,
  formatCopyFailure,
} from "../../../supabase/functions/_shared/copyWithRetries.ts";

describe("copyWithRetries", () => {
  it("succeeds on the first attempt without sleeping", async () => {
    const sleep = vi.fn(async () => {});
    const copyOnce = vi.fn(async () => {});
    await copyWithRetries(
      copyOnce,
      { sha: "abc", ext: "m4a", kind: "audio" },
      { sleep, attempts: 3, delayMs: 10 },
    );
    expect(copyOnce).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a transient failure then succeeds", async () => {
    const sleep = vi.fn(async () => {});
    let n = 0;
    const copyOnce = vi.fn(async () => {
      n += 1;
      if (n < 3) throw new Error("staging download failed for abc.m4a: missing");
    });
    await copyWithRetries(
      copyOnce,
      { sha: "abc", ext: "m4a", kind: "audio" },
      { sleep, attempts: 3, delayMs: 5 },
    );
    expect(copyOnce).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls[0]?.[0]).toBe(5);
    expect(sleep.mock.calls[1]?.[0]).toBe(10);
  });

  it("throws a clear message when every attempt fails (job must not publish)", async () => {
    const sleep = vi.fn(async () => {});
    const copyOnce = vi.fn(async () => {
      throw new Error("public upload failed for a/deadbeef.m4a: boom");
    });
    await expect(
      copyWithRetries(
        copyOnce,
        { sha: "deadbeef", ext: "m4a", kind: "audio" },
        { sleep, attempts: 3, delayMs: 1 },
      ),
    ).rejects.toThrow(
      /pack asset copy failed after 3 attempt\(s\): kind=audio sha=deadbeef ext=m4a: public upload failed/,
    );
    expect(copyOnce).toHaveBeenCalledTimes(3);
  });

  it("formatCopyFailure includes sha, ext, and storage error", () => {
    const msg = formatCopyFailure(
      { sha: "aa", ext: "png", kind: "image" },
      new Error("staging-images download failed for aa.png: missing"),
      3,
    );
    expect(msg).toContain("kind=image");
    expect(msg).toContain("sha=aa");
    expect(msg).toContain("ext=png");
    expect(msg).toContain("staging-images download failed");
  });
});
