import {
  buildEmbarkBody,
  requestEmbark,
  type EmbarkClientDeps,
} from "./embarkClient";

const DEVICE = "12345678-1234-4123-8123-123456789abc";
const GROVE = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const ORIGIN = { lat: 40.96, lng: -111.93 };

function baseInput(mode = "walk") {
  return {
    deviceId: DEVICE,
    groveId: GROVE,
    mode,
    origin: ORIGIN,
    lang: "en",
  };
}

function deps(fetchImpl: typeof fetch, log?: (line: string) => void): EmbarkClientDeps {
  return {
    supabaseUrl: "http://127.0.0.1:54321",
    publishableKey: "publishable",
    fetchImpl,
    log,
  };
}

test("buildEmbarkBody accepts walk bike transit", () => {
  for (const mode of ["walk", "bike", "transit"] as const) {
    const built = buildEmbarkBody(baseInput(mode));
    expect(built.ok).toBe(true);
    if (built.ok) expect(built.body.mode).toBe(mode);
  }
});

test("buildEmbarkBody rejects drive before fetch", () => {
  expect(buildEmbarkBody(baseInput("drive"))).toEqual({
    ok: false,
    error: "driveRejected",
  });
  expect(buildEmbarkBody(baseInput("car"))).toEqual({
    ok: false,
    error: "driveRejected",
  });
});

test("requestEmbark maps status codes and never logs origin", async () => {
  const lines: string[] = [];
  const cases: { status: number; error: string }[] = [
    { status: 429, error: "rateLimited" },
    { status: 403, error: "unregistered" },
    { status: 404, error: "noRoute" },
    { status: 400, error: "tooFar" },
    { status: 502, error: "unavailable" },
  ];
  for (const row of cases) {
    lines.length = 0;
    const fetchImpl = (async () =>
      ({
        ok: false,
        status: row.status,
        json: async () => ({ error: "x" }),
      }) as Response) as typeof fetch;
    const result = await requestEmbark(baseInput(), deps(fetchImpl, (l) => lines.push(l)));
    expect(result).toEqual({ ok: false, error: row.error });
    expect(lines.join("\n")).not.toMatch(/40\.96|-111\.93/);
    expect(lines.join("\n")).not.toContain("lat");
  }
});

test("requestEmbark success parses EmbarkResponse without logging origin", async () => {
  const lines: string[] = [];
  const payload = {
    mode: "walk",
    distanceM: 1200,
    durationS: 900,
    polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
    warnings: ["Walking routes are in beta."],
  };
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { origin: { lat: number } };
    expect(body.origin.lat).toBe(ORIGIN.lat);
    return {
      ok: true,
      status: 200,
      json: async () => payload,
    } as Response;
  }) as typeof fetch;
  const result = await requestEmbark(baseInput(), deps(fetchImpl, (l) => lines.push(l)));
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.response.distanceM).toBe(1200);
    expect(result.response.mode).toBe("walk");
  }
  expect(lines.join("\n")).not.toMatch(/40\.96|-111\.93/);
});

test("drive never reaches fetch", async () => {
  let called = false;
  const fetchImpl = (async () => {
    called = true;
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as typeof fetch;
  const result = await requestEmbark(baseInput("drive"), deps(fetchImpl));
  expect(result).toEqual({ ok: false, error: "driveRejected" });
  expect(called).toBe(false);
});
