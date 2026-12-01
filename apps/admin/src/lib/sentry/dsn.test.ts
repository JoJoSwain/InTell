import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clientSentryDsn,
  serverSentryDsn,
  shouldInitSentry,
  trimDsn,
} from "./dsn";

describe("DSN empty-safe", () => {
  it("trims and treats blank as unset", () => {
    expect(trimDsn(undefined)).toBeUndefined();
    expect(trimDsn("")).toBeUndefined();
    expect(trimDsn("  ")).toBeUndefined();
    expect(trimDsn("  https://example.invalid/1  ")).toBe(
      "https://example.invalid/1",
    );
  });

  it("reads server vs client env names", () => {
    expect(serverSentryDsn({ SENTRY_DSN: "https://server.invalid/1" })).toBe(
      "https://server.invalid/1",
    );
    expect(
      clientSentryDsn({ NEXT_PUBLIC_SENTRY_DSN: "https://client.invalid/1" }),
    ).toBe("https://client.invalid/1");
    expect(serverSentryDsn({})).toBeUndefined();
    expect(clientSentryDsn({})).toBeUndefined();
  });

  it("shouldInitSentry is false without a DSN", () => {
    expect(shouldInitSentry(undefined)).toBe(false);
    expect(shouldInitSentry("https://example.invalid/1")).toBe(true);
  });

  it("default env objects name the literal Next public/server keys (F1)", () => {
    const src = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "dsn.ts"),
      "utf8",
    );
    expect(src).toContain("process.env.NEXT_PUBLIC_SENTRY_DSN");
    expect(src).toContain("process.env.SENTRY_DSN");
    expect(clientSentryDsn()).toBe(
      trimDsn(process.env.NEXT_PUBLIC_SENTRY_DSN),
    );
    expect(serverSentryDsn()).toBe(trimDsn(process.env.SENTRY_DSN));
  });
});
