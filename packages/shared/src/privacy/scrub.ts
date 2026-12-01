/**
 * Pure Sentry / telemetry scrubber (no Node APIs).
 * Shared by admin now; mobile later. When unsure, drop the value.
 */

const COORD_KEYS = new Set([
  "lat",
  "lng",
  "latitude",
  "longitude",
  "coords",
  "origin",
  "point",
  "location",
  "position",
  "center",
  "bbox",
  "geometry",
  "coordinates",
  "polyline",
  "route",
  "destination",
  "h3",
  "h3_index",
  "h3index",
  "cell",
]);

const DEVICE_KEYS = new Set(["device_id", "deviceid"]);

const TEXT_KEYS = new Set([
  "body",
  "text",
  "note",
  "transcript",
  "notes",
  "journalbody",
  "storynote",
  "indigenynote",
  "story_note",
  "indigeny_note",
  "journal_body",
]);

const MARKER_FIELD_KEYS = new Set(["markercode", "marker_code"]);

const HEADER_DROP_KEYS = new Set(["apikey", "authorization", "cookie"]);

const QUERY_KEYS = new Set(["query", "querystring", "query_string"]);

const REQUEST_BODY_KEYS = new Set(["data", "body"]);

const STACK_DROP_KEYS = new Set([
  "vars",
  "pre_context",
  "context_line",
  "post_context",
]);

const USER_DROP_KEYS = new Set(["email", "ip_address", "username", "geo", "id"]);

/**
 * Decimal-degree pair: 39.73915,-104.9847 (optional spaces).
 * No lookbehind (Hermes-safe for future mobile use).
 */
const LAT_LNG_PAIR =
  /(^|[^\d.])(-?\d{1,3}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})(?![\d.])/g;

/** Lone degree next to a lat/lng label: lat=39.73915 */
const LABELED_DEGREE =
  /\b(lat|lng|latitude|longitude)\s*[=:]\s*(-?\d{1,3}\.\d{4,})\b/gi;

const EMAIL_RE =
  /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+/g;

const MARKER_PATH_RE = /\/f\/[^/?#\s]+/gi;

function lowerKey(key: string): string {
  return key.toLowerCase();
}

function isMarkerParent(parentKey: string | null, category: string | null): boolean {
  if (category && /marker|qr|physical/i.test(category)) return true;
  if (parentKey && /marker|qr|physical/i.test(parentKey)) return true;
  return false;
}

function stripQueryFromUrl(s: string): string {
  const q = s.indexOf("?");
  if (q === -1) return s;
  return s.slice(0, q);
}

/** Apply string-level scrub rules (coords, marker paths, emails, query). */
export function scrubString(input: string): string {
  let s = input;
  s = s.replace(MARKER_PATH_RE, "/f/[code]");
  s = s.replace(EMAIL_RE, "[email]");
  s = s.replace(LAT_LNG_PAIR, "$1[coords]");
  s = s.replace(LABELED_DEGREE, "$1=[coords]");
  // Query on URLs / path-like strings
  if (s.includes("?") && (/^https?:\/\//i.test(s) || s.includes("/") || s.includes("="))) {
    s = stripQueryFromUrl(s);
  }
  return s;
}

type WalkCtx = {
  parentKey: string | null;
  category: string | null;
  inRequest: boolean;
  inHeaders: boolean;
  inUser: boolean;
  inStackFrame: boolean;
};

function walk(value: unknown, ctx: WalkCtx): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value !== "object") return "[redacted]";

  if (Array.isArray(value)) {
    return value.map((item) => walk(item, ctx));
  }

  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [rawKey, rawVal] of Object.entries(obj)) {
    const key = lowerKey(rawKey);

    if (COORD_KEYS.has(key)) continue;
    if (MARKER_FIELD_KEYS.has(key)) continue;
    if (key === "code" && isMarkerParent(ctx.parentKey, ctx.category)) continue;
    if (HEADER_DROP_KEYS.has(key)) continue;
    if (QUERY_KEYS.has(key)) continue;
    if (ctx.inRequest && REQUEST_BODY_KEYS.has(key)) continue;
    if (ctx.inHeaders && HEADER_DROP_KEYS.has(key)) continue;
    if (ctx.inUser && USER_DROP_KEYS.has(key)) continue;
    if (ctx.inStackFrame && STACK_DROP_KEYS.has(key)) continue;
    if (key === "geo" && (ctx.parentKey === "contexts" || ctx.inUser || rawKey === "geo")) {
      // contexts.geo and user.geo
      if (ctx.parentKey === "contexts" || ctx.inUser) continue;
    }
    if (rawKey === "geo" && ctx.parentKey === "contexts") continue;

    if (DEVICE_KEYS.has(key) && typeof rawVal === "string") {
      out[rawKey] = rawVal.slice(0, 8);
      continue;
    }

    if (TEXT_KEYS.has(key)) {
      out[rawKey] = "[text]";
      continue;
    }

    if (key === "email") {
      out[rawKey] = "[email]";
      continue;
    }

    if (key === "query_string" || key === "querystring") continue;

    const nextCategory =
      key === "category" && typeof rawVal === "string" ? rawVal : ctx.category;

    const next: WalkCtx = {
      parentKey: rawKey,
      category: nextCategory ?? ctx.category,
      inRequest: ctx.inRequest || key === "request",
      inHeaders: ctx.inHeaders || key === "headers",
      inUser: ctx.inUser || key === "user",
      inStackFrame: ctx.inStackFrame || key === "frames" || key === "stacktrace",
    };

    // Drop contexts.geo entirely
    if (key === "contexts" && rawVal && typeof rawVal === "object" && !Array.isArray(rawVal)) {
      const contexts = { ...(rawVal as Record<string, unknown>) };
      delete contexts.geo;
      out[rawKey] = walk(contexts, { ...next, parentKey: "contexts" });
      continue;
    }

    out[rawKey] = walk(rawVal, next);
  }

  return out;
}

const ROOT_CTX: WalkCtx = {
  parentKey: null,
  category: null,
  inRequest: false,
  inHeaders: false,
  inUser: false,
  inStackFrame: false,
};

/** Deep-scrub an arbitrary JSON-like value. */
export function scrubValue(value: unknown): unknown {
  return walk(value, ROOT_CTX);
}

function hasUsefulKeys(obj: Record<string, unknown>): boolean {
  return Object.keys(obj).length > 0;
}

/**
 * Scrub a Sentry breadcrumb. Returns null when nothing useful remains.
 */
export function scrubBreadcrumb(
  crumb: Record<string, unknown>,
): Record<string, unknown> | null {
  const category = typeof crumb.category === "string" ? crumb.category : null;
  const scrubbed = walk(crumb, {
    ...ROOT_CTX,
    category,
  }) as Record<string, unknown>;

  if (typeof scrubbed.message === "string") {
    scrubbed.message = scrubString(scrubbed.message);
  }
  if (scrubbed.data && typeof scrubbed.data === "object" && !Array.isArray(scrubbed.data)) {
    const data = scrubbed.data as Record<string, unknown>;
    for (const k of ["url", "to", "from"] as const) {
      if (typeof data[k] === "string") data[k] = scrubString(data[k]);
    }
  }

  if (!hasUsefulKeys(scrubbed)) return null;
  // Drop if only empty leftovers
  const keys = Object.keys(scrubbed).filter((k) => scrubbed[k] !== undefined);
  if (keys.length === 0) return null;
  return scrubbed;
}

function scrubExceptionValues(event: Record<string, unknown>): void {
  const exception = event.exception;
  if (!exception || typeof exception !== "object") return;
  const values = (exception as { values?: unknown }).values;
  if (!Array.isArray(values)) return;
  for (const v of values) {
    if (!v || typeof v !== "object") continue;
    const ev = v as Record<string, unknown>;
    if (typeof ev.value === "string") ev.value = scrubString(ev.value);
    const st = ev.stacktrace;
    if (st && typeof st === "object" && !Array.isArray(st)) {
      const frames = (st as { frames?: unknown }).frames;
      if (Array.isArray(frames)) {
        (st as { frames: unknown }).frames = frames.map((frame) => {
          if (!frame || typeof frame !== "object") return frame;
          const f = { ...(frame as Record<string, unknown>) };
          for (const k of STACK_DROP_KEYS) delete f[k];
          if (typeof f.filename === "string") f.filename = scrubString(f.filename);
          if (typeof f.abs_path === "string") f.abs_path = scrubString(f.abs_path);
          return f;
        });
      }
    }
  }
}

/**
 * Scrub a Sentry event. Returns null only when the event should be dropped
 * entirely (empty after scrub — rare; normally returns a scrubbed copy).
 */
export function scrubEvent(
  event: Record<string, unknown>,
): Record<string, unknown> | null {
  const copy = walk(structuredClone(event), ROOT_CTX) as Record<string, unknown>;

  // Always clear user (R1 / gap 1). beforeSend also sets undefined.
  delete copy.user;

  if (typeof copy.message === "string") copy.message = scrubString(copy.message);
  if (typeof copy.transaction === "string") {
    copy.transaction = scrubString(copy.transaction);
  }

  scrubExceptionValues(copy);

  if (copy.request && typeof copy.request === "object" && !Array.isArray(copy.request)) {
    const req = copy.request as Record<string, unknown>;
    delete req.data;
    delete req.body;
    delete req.query_string;
    if (typeof req.url === "string") req.url = scrubString(stripQueryFromUrl(req.url));
    if (req.headers && typeof req.headers === "object" && !Array.isArray(req.headers)) {
      const headers = { ...(req.headers as Record<string, unknown>) };
      for (const hk of Object.keys(headers)) {
        if (HEADER_DROP_KEYS.has(lowerKey(hk))) delete headers[hk];
      }
      req.headers = headers;
    }
  }

  if (Array.isArray(copy.breadcrumbs)) {
    copy.breadcrumbs = copy.breadcrumbs
      .map((b) =>
        b && typeof b === "object" && !Array.isArray(b)
          ? scrubBreadcrumb(b as Record<string, unknown>)
          : null,
      )
      .filter((b) => b !== null);
  } else if (
    copy.breadcrumbs &&
    typeof copy.breadcrumbs === "object" &&
    Array.isArray((copy.breadcrumbs as { values?: unknown }).values)
  ) {
    const bag = copy.breadcrumbs as { values: unknown[] };
    bag.values = bag.values
      .map((b) =>
        b && typeof b === "object" && !Array.isArray(b)
          ? scrubBreadcrumb(b as Record<string, unknown>)
          : null,
      )
      .filter((b) => b !== null);
  }

  if (copy.contexts && typeof copy.contexts === "object" && !Array.isArray(copy.contexts)) {
    const contexts = copy.contexts as Record<string, unknown>;
    delete contexts.geo;
  }

  return copy;
}
