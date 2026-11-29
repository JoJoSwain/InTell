import { EmbarkResponse } from "@intell/shared";
import { resetEmbarkStoreForTests, useEmbarkStore } from "./embarkStore";

const GROVE = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const DEVICE = "12345678-1234-4123-8123-123456789abc";
const OPENING = { lat: 40.97, lng: -111.92, radiusM: 10.67 };
const ORIGIN = { lat: 40.96, lng: -111.93 };
const POLY = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

beforeEach(() => {
  resetEmbarkStoreForTests();
});

function picking() {
  useEmbarkStore.getState().openPicking({
    groveId: GROVE,
    groveName: "Demo Grove",
    straightDistanceM: 400,
    opening: OPENING,
  });
}

test("mode pick → pending → routed; dismiss clears", async () => {
  picking();
  expect(useEmbarkStore.getState().phase).toBe("picking");

  const payload = EmbarkResponse.parse({
    mode: "walk",
    distanceM: 500,
    durationS: 400,
    polyline: POLY,
    warnings: [],
  });
  const fetchImpl = (async () =>
    ({
      ok: true,
      status: 200,
      json: async () => payload,
    }) as Response) as typeof fetch;

  const pending = useEmbarkStore.getState().pickMode("walk", {
    deviceId: DEVICE,
    origin: ORIGIN,
    lang: "en",
    journeyPassage: "A short walk.",
    client: {
      supabaseUrl: "http://127.0.0.1:54321",
      publishableKey: "k",
      fetchImpl,
    },
  });
  expect(useEmbarkStore.getState().phase).toBe("pending");
  await pending;

  const routed = useEmbarkStore.getState();
  expect(routed.phase).toBe("routed");
  expect(routed.bar).toBe(true);
  expect(routed.route?.coordinates.length).toBeGreaterThan(0);
  expect(routed.route?.journeyPassage).toBe("A short walk.");

  useEmbarkStore.getState().dismiss();
  expect(useEmbarkStore.getState().phase).toBe("idle");
  expect(useEmbarkStore.getState().route).toBeNull();
});

test("refresh re-calls embark; clearRoute drops polyline", async () => {
  picking();
  let calls = 0;
  const payload = EmbarkResponse.parse({
    mode: "bike",
    distanceM: 800,
    durationS: 300,
    polyline: POLY,
    warnings: ["Bicycling routes are in beta."],
  });
  const fetchImpl = (async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      json: async () => payload,
    } as Response;
  }) as typeof fetch;
  const client = {
    supabaseUrl: "http://127.0.0.1:54321",
    publishableKey: "k",
    fetchImpl,
  };
  await useEmbarkStore.getState().pickMode("bike", {
    deviceId: DEVICE,
    origin: ORIGIN,
    lang: "en",
    journeyPassage: null,
    client,
  });
  await useEmbarkStore.getState().refresh({
    deviceId: DEVICE,
    origin: { lat: 40.961, lng: -111.931 },
    lang: "en",
    journeyPassage: null,
    client,
  });
  expect(calls).toBe(2);
  expect(useEmbarkStore.getState().phase).toBe("routed");

  useEmbarkStore.getState().clearRoute();
  expect(useEmbarkStore.getState().route).toBeNull();
  expect(useEmbarkStore.getState().phase).toBe("picking");
});

test("arrival clear via dismiss from routed", () => {
  picking();
  useEmbarkStore.setState({
    phase: "routed",
    bar: true,
    route: {
      mode: "walk",
      distanceM: 1,
      durationS: 1,
      coordinates: [{ latitude: 1, longitude: 2 }],
      steps: undefined,
      warnings: [],
      journeyPassage: null,
    },
  });
  useEmbarkStore.getState().dismiss();
  expect(useEmbarkStore.getState().route).toBeNull();
  expect(useEmbarkStore.getState().phase).toBe("idle");
});
