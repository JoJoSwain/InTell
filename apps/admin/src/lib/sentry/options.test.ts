import { describe, expect, it } from "vitest";
import { sentryBuildOptions, sentryInitOptions } from "./options";

describe("sentryBuildOptions (R6)", () => {
  it("disables telemetry, source maps, and does not set auth or tunnel", () => {
    expect(sentryBuildOptions.telemetry).toBe(false);
    expect(sentryBuildOptions.sourcemaps.disable).toBe(true);
    expect(sentryBuildOptions).not.toHaveProperty("authToken");
    expect(sentryBuildOptions).not.toHaveProperty("tunnelRoute");
    expect(sentryBuildOptions).not.toHaveProperty("org");
    expect(sentryBuildOptions).not.toHaveProperty("project");
  });
});

describe("sentryInitOptions", () => {
  it("turns off PII defaults, tracing, and replay", () => {
    const opts = sentryInitOptions("https://example.invalid/1");
    expect(opts.dsn).toBe("https://example.invalid/1");
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.tracesSampleRate).toBe(0);
    expect(opts.replaysSessionSampleRate).toBe(0);
    expect(opts.replaysOnErrorSampleRate).toBe(0);
    expect(typeof opts.beforeSend).toBe("function");
    expect(typeof opts.beforeBreadcrumb).toBe("function");
  });
});
