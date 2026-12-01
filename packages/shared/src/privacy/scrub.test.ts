import { describe, expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubString, scrubValue } from "./scrub";

describe("scrubString", () => {
  it("rewrites /f/{code} paths", () => {
    expect(scrubString("open /f/AbCd1234 now")).toBe("open /f/[code] now");
    expect(scrubString("https://intell.replaceplace.com/f/xyz99")).toBe(
      "https://intell.replaceplace.com/f/[code]",
    );
  });

  it("redacts emails", () => {
    expect(scrubString("mail me@example.com please")).toBe("mail [email] please");
  });

  it("redacts lat/lng pairs and labeled degrees (R4)", () => {
    expect(scrubString("39.73915,-104.9847")).toBe("[coords]");
    expect(scrubString("39.73915, -104.9847")).toBe("[coords]");
    expect(scrubString("lat=39.73915&lng=-104.9847")).toBe(
      "lat=[coords]&lng=[coords]",
    );
  });

  it("redacts longitude-first pairs with 1–3 integer digits (F2)", () => {
    expect(scrubString("-104.9847,39.73915")).toBe("[coords]");
    expect(scrubString("[-104.9847,39.73915]")).toBe("[[coords]]");
  });

  it("leaves version numbers and short decimals alone (R4)", () => {
    expect(scrubString("version 1.2.3")).toBe("version 1.2.3");
    expect(scrubString("gain 0.5 dB")).toBe("gain 0.5 dB");
  });

  it("strips query strings from URLs", () => {
    expect(scrubString("https://example.com/path?token=secret")).toBe(
      "https://example.com/path",
    );
  });
});

describe("scrubValue keys", () => {
  it("drops coordinate keys and origin", () => {
    expect(
      scrubValue({
        lat: 40.1,
        lng: -111.9,
        origin: { lat: 1, lng: 2 },
        point: [1, 2],
        ok: true,
      }),
    ).toEqual({ ok: true });
  });

  it("drops extended geo keys including nested route and h3 (F2)", () => {
    expect(
      scrubValue({
        route: [[-104.98, 39.73]],
        h3: "8928308280fffff",
        keep: "safe",
      }),
    ).toEqual({ keep: "safe" });
  });

  it("truncates device_id / deviceId to 8 chars", () => {
    expect(scrubValue({ device_id: "abcdefghijklmnop" })).toEqual({
      device_id: "abcdefgh",
    });
    expect(scrubValue({ deviceId: "1234567890abcdef" })).toEqual({
      deviceId: "12345678",
    });
  });

  it("replaces free text and emails", () => {
    expect(
      scrubValue({
        body: "journal thoughts",
        transcript: "hello",
        note: "n",
        email: "a@b.co",
        keep: 1,
      }),
    ).toEqual({
      body: "[text]",
      transcript: "[text]",
      note: "[text]",
      email: "[email]",
      keep: 1,
    });
  });

  it("drops marker fields and parent-scoped code", () => {
    expect(
      scrubValue({
        markerCode: "secret",
        marker_code: "secret2",
        marker: { code: "qr1", label: "ok" },
        other: { code: "keep-me" },
      }),
    ).toEqual({
      marker: { label: "ok" },
      other: { code: "keep-me" },
    });
  });

  it("drops auth headers, query keys, and request bodies", () => {
    expect(
      scrubValue({
        request: {
          url: "https://x.test/a?q=1",
          headers: {
            Authorization: "Bearer x",
            apikey: "k",
            cookie: "c",
            Accept: "application/json",
          },
          data: { password: "no" },
          body: "raw",
          query_string: "a=1",
        },
      }),
    ).toEqual({
      request: {
        url: "https://x.test/a",
        headers: { Accept: "application/json" },
      },
    });
  });
});

describe("scrubEvent", () => {
  it("keeps a normal TypeError stack usable", () => {
    const event = {
      level: "error",
      exception: {
        values: [
          {
            type: "TypeError",
            value: "x is undefined",
            stacktrace: {
              frames: [
                {
                  filename: "app:///src/page.ts",
                  function: "render",
                  lineno: 12,
                  colno: 4,
                  vars: { secret: 1 },
                  pre_context: ["a"],
                  context_line: "throw",
                  post_context: ["b"],
                },
              ],
            },
          },
        ],
      },
      tags: { environment: "test" },
    };
    const out = scrubEvent(event);
    expect(out).not.toBeNull();
    expect(out!.level).toBe("error");
    expect(out!.tags).toEqual({ environment: "test" });
    const frame = (
      out!.exception as {
        values: { type: string; value: string; stacktrace: { frames: Record<string, unknown>[] } }[];
      }
    ).values[0]!;
    expect(frame.type).toBe("TypeError");
    expect(frame.value).toBe("x is undefined");
    expect(frame.stacktrace.frames[0]).toEqual({
      filename: "app:///src/page.ts",
      function: "render",
      lineno: 12,
      colno: 4,
    });
  });

  it("scrubs breadcrumbs, extras, marker paths, and drops user + geo (R1)", () => {
    const out = scrubEvent({
      user: {
        id: "uuid",
        email: "a@b.co",
        ip_address: "1.2.3.4",
        username: "staff",
      },
      contexts: { geo: { city: "Denver" }, app: { name: "admin" } },
      extra: { origin: { lat: 1, lng: 2 }, deviceId: "abcdefghijkl" },
      message: "hit /f/Code99 at 39.73915,-104.9847",
      breadcrumbs: [
        {
          category: "navigation",
          message: "to /f/AbCd",
          data: { from: "/a?x=1", to: "/f/AbCd", url: "https://x/f/AbCd?y=2" },
          timestamp: 1,
        },
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.user).toBeUndefined();
    expect((out!.contexts as { geo?: unknown; app: unknown }).geo).toBeUndefined();
    expect((out!.contexts as { app: { name: string } }).app).toEqual({ name: "admin" });
    expect(out!.extra).toEqual({ deviceId: "abcdefgh" });
    expect(out!.message).toBe("hit /f/[code] at [coords]");
    const crumbs = out!.breadcrumbs as Record<string, unknown>[];
    expect(crumbs).toHaveLength(1);
    expect(crumbs[0]!.message).toBe("to /f/[code]");
    expect(crumbs[0]!.data).toEqual({
      from: "/a",
      to: "/f/[code]",
      url: "https://x/f/[code]",
    });
  });
});

describe("scrubBreadcrumb", () => {
  it("returns a scrubbed crumb", () => {
    const out = scrubBreadcrumb({
      category: "marker",
      data: { code: "secret", label: "x" },
      timestamp: 9,
    });
    expect(out).toEqual({
      category: "marker",
      data: { label: "x" },
      timestamp: 9,
    });
  });
});

describe("isolation (no Node APIs)", () => {
  it("imports the scrubber module in isolation", async () => {
    const mod = await import("./scrub");
    expect(typeof mod.scrubEvent).toBe("function");
    expect(typeof mod.scrubString).toBe("function");
    // Smoke: no process/Buffer required to scrub
    expect(mod.scrubString("ok")).toBe("ok");
  });
});
