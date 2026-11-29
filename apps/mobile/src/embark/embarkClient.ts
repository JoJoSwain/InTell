import {
  EmbarkMode,
  EmbarkRequest,
  EmbarkResponse,
  type EmbarkMode as EmbarkModeT,
} from "@intell/shared";

export type EmbarkErrorKey =
  | "driveRejected"
  | "rateLimited"
  | "tooFar"
  | "noRoute"
  | "noOpening"
  | "unregistered"
  | "network"
  | "invalid"
  | "unavailable";

export type EmbarkClientResult =
  | { ok: true; response: EmbarkResponse }
  | { ok: false; error: EmbarkErrorKey };

export type EmbarkClientInput = {
  deviceId: string;
  groveId: string;
  mode: string;
  origin: { lat: number; lng: number };
  lang?: string;
};

export type EmbarkClientDeps = {
  supabaseUrl: string;
  publishableKey: string;
  fetchImpl?: typeof fetch;
  /** Safe log lines only — never pass origin or coordinates. */
  log?: (line: string) => void;
  timeoutMs?: number;
};

const TIMEOUT_MS = 15_000;

/**
 * Build the Embark POST body. Rejects non-walk/bike/transit before fetch.
 * Origin is included in the body only — never logged here.
 */
export function buildEmbarkBody(
  input: EmbarkClientInput,
):
  | { ok: true; body: EmbarkRequest }
  | { ok: false; error: EmbarkErrorKey } {
  if (input.mode === "drive" || input.mode === "car" || input.mode === "parking") {
    return { ok: false, error: "driveRejected" };
  }
  const modeParsed = EmbarkMode.safeParse(input.mode);
  if (!modeParsed.success) {
    return { ok: false, error: "invalid" };
  }
  const parsed = EmbarkRequest.safeParse({
    deviceId: input.deviceId,
    groveId: input.groveId,
    mode: modeParsed.data,
    origin: input.origin,
    lang: input.lang ?? "en",
  });
  if (!parsed.success) {
    return { ok: false, error: "invalid" };
  }
  return { ok: true, body: parsed.data };
}

export async function requestEmbark(
  input: EmbarkClientInput,
  deps: EmbarkClientDeps,
): Promise<EmbarkClientResult> {
  const built = buildEmbarkBody(input);
  if (!built.ok) {
    deps.log?.(`embark:reject ${built.error}`);
    return built;
  }

  const url = `${deps.supabaseUrl.replace(/\/+$/, "")}/functions/v1/embark`;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    deps.timeoutMs ?? TIMEOUT_MS,
  );

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        apikey: deps.publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(built.body),
      signal: controller.signal,
    });

    if (response.status === 429) {
      deps.log?.("embark:rate-limited");
      return { ok: false, error: "rateLimited" };
    }
    if (response.status === 403) {
      deps.log?.("embark:unregistered");
      return { ok: false, error: "unregistered" };
    }
    if (response.status === 404) {
      deps.log?.("embark:no-route-or-opening");
      // Relay uses 404 for no opening and no Google route.
      return { ok: false, error: "noRoute" };
    }
    if (response.status === 400) {
      deps.log?.("embark:bad-request");
      // Origin too far or invalid body after our pre-check.
      return { ok: false, error: "tooFar" };
    }
    if (response.status === 502 || response.status >= 500) {
      deps.log?.(`embark:upstream status=${response.status}`);
      return { ok: false, error: "unavailable" };
    }
    if (!response.ok) {
      deps.log?.(`embark:http status=${response.status}`);
      return { ok: false, error: "network" };
    }

    const payload: unknown = await response.json();
    const parsed = EmbarkResponse.safeParse(payload);
    if (!parsed.success) {
      deps.log?.("embark:bad-response");
      return { ok: false, error: "unavailable" };
    }
    deps.log?.(`embark:ok mode=${parsed.data.mode as EmbarkModeT}`);
    return { ok: true, response: parsed.data };
  } catch {
    deps.log?.("embark:network");
    return { ok: false, error: "network" };
  } finally {
    clearTimeout(timer);
  }
}
