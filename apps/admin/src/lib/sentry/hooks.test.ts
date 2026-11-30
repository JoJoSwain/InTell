import { describe, expect, it, vi } from "vitest";
import { sentryBeforeBreadcrumb, sentryBeforeSend } from "./hooks";

describe("sentryBeforeSend", () => {
  it("scrubs coords, marker paths, and device ids; clears user", () => {
    const out = sentryBeforeSend({
      message: "open /f/SecretCode",
      user: { id: "u1", email: "a@b.co", ip_address: "1.2.3.4" },
      extra: { lat: 40.1, deviceId: "abcdefghijklmnop" },
      contexts: { geo: { city: "X" } },
    } as never);
    expect(out).not.toBeNull();
    expect(out!.user).toBeUndefined();
    expect(out!.message).toBe("open /f/[code]");
    expect(out!.extra).toEqual({ deviceId: "abcdefgh" });
    expect((out!.contexts as { geo?: unknown } | undefined)?.geo).toBeUndefined();
  });

  it("fail-closed: scrubber throw drops the event (R5)", async () => {
    vi.resetModules();
    vi.doMock("@intell/shared", () => ({
      scrubEvent: () => {
        throw new Error("boom");
      },
      scrubBreadcrumb: (c: unknown) => c,
    }));
    const { sentryBeforeSend: failing } = await import("./hooks");
    expect(failing({ message: "x" } as never)).toBeNull();
    vi.doUnmock("@intell/shared");
    vi.resetModules();
  });
});

describe("sentryBeforeBreadcrumb", () => {
  it("scrubs breadcrumb messages", () => {
    const out = sentryBeforeBreadcrumb({
      category: "navigation",
      message: "go /f/Abc",
      data: { url: "https://x/f/Abc?q=1" },
    });
    expect(out).not.toBeNull();
    expect(out!.message).toBe("go /f/[code]");
    expect(out!.data).toEqual({ url: "https://x/f/[code]" });
  });

  it("fail-closed: scrubber throw drops the breadcrumb (R5)", async () => {
    vi.resetModules();
    vi.doMock("@intell/shared", () => ({
      scrubEvent: (e: unknown) => e,
      scrubBreadcrumb: () => {
        throw new Error("boom");
      },
    }));
    const { sentryBeforeBreadcrumb: failing } = await import("./hooks");
    expect(failing({ message: "x" })).toBeNull();
    vi.doUnmock("@intell/shared");
    vi.resetModules();
  });
});
