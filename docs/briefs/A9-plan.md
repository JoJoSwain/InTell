# A9: Sentry scrubbing (plan)

**Lane:** A · **Branch:** `a/a9-sentry` · **Plan only** (no packages, no code until Claude approves).  
**Sources:** `docs/briefs/A9-sentry-scrubbing.md`, TECH_SPEC §1 / §6 / §7 / §8, BUILD_PLAN M12, `supabase/functions/_shared/keys.ts` (`safeLog` / `redactSecrets`), `deviceRef` / `format*Log` (first 8 of `device_id`).

**Baseline today:** `SENTRY_DSN=` is reserved in admin `.env.example` and TECH_SPEC §7 (admin + mobile `extra`). No `@sentry/*` dependency. Edge functions log via `safeLog` (redacts known Supabase key material) and truncate `device_id` to 8 chars; they do not talk to Sentry. A8 is on `origin/master` (`214be04` Merge PR #39 `a/a8-cleanup`).

**Out of scope for A9 implementation:** `apps/mobile` (Lane B), staging deploys, database resets, any DSN/token values in repo or chat.

```mermaid
flowchart LR
  subgraph shared [packages_shared]
    Scrub["privacy/scrub.ts"]
  end
  subgraph admin [apps_admin]
    Init["Sentry.init if DSN set"]
    Hooks["beforeSend + beforeBreadcrumb"]
  end
  subgraph edge [edge_functions_propose]
    Safe["safeLog + deviceRef today"]
    Later["Optional Sentry later"]
  end
  Scrub --> Hooks
  Init --> Hooks
  Safe --> Later
```

---

## 1. Scrubber rules (`packages/shared/src/privacy/scrub.ts`)

**Approach:** One pure module exported from `@intell/shared`. Input is a plain JSON-like tree (Sentry event / breadcrumb / extras). Output is a deep-cloned scrubbed tree (or `null` when the whole event must be dropped — admin `beforeSend` only). Never throw on odd shapes; when unsure, drop the value.

### 1.1 Matching (propose)

| Rule | How we match | Replacement / action |
|---|---|---|
| Coordinates (keys) | Case-insensitive key in `{lat,lng,latitude,longitude,coords,origin,point}` | Drop key (or replace value with `[coords]`) |
| Lat/lng in strings | Regex for number pairs that look like `lat,lng` (decimal degrees) inside string values | Replace match with `[coords]` |
| Marker paths | `/f/` + non-empty path segment | Rewrite to `/f/[code]` |
| Marker fields | Key in `{markerCode,marker_code}` anywhere; key `code` only when a parent key/path suggests marker/QR/physical (e.g. parent key matches `/marker/i` or breadcrumb category `marker`) | Drop key |
| Device id | Keys `device_id` / `deviceId` (string values) | Keep **first 8 characters** only (same as `deviceRef`) |
| Free text | Keys in `{body,text,note,transcript,notes}` plus Journal / Story Notes / Indigeny-shaped keys if present (`journalBody`, `storyNote`, `indigenyNote`, etc.) | `[text]` |
| Emails | RFC-lite email regex in string values; keys `email` / `user.email` | `[email]` |
| Headers / auth | Object keys `apikey`, `authorization`, `cookie` (case-insensitive), including nested `request.headers` / `headers` | Drop |
| Query strings | `request.query_string`, URL `?…` on `request.url` / `url`, and keys `query` / `queryString` | Drop query; keep path |
| Request bodies | `request.data` / `request.body` / `http.request.body` | Drop |
| Conservative default | Unknown nested blobs that look like free-form user content after the above passes | Drop value → `[redacted]` |

**Surviving fields (must keep in fixtures):** error `type` / `value` (message) when already safe, stack frames' `filename` / `function` / `lineno` (after path scrub of `/f/{code}`), event `level`, `tags` that are non-PII (e.g. `environment`), breadcrumb `category` / `timestamp`, truncated `deviceId`.

**Not guessed here:** whether staff `user.id` (Supabase auth uuid) may appear in Sentry `user` — see §7 gaps. Plan default for A9: do **not** call `Sentry.setUser` with email; if the SDK attaches anything, scrub emails and leave uuid optional only if Claude confirms.

### 1.2 API shape (propose)

```ts
scrubValue(value: unknown): unknown
scrubEvent(event: Record<string, unknown>): Record<string, unknown> | null
scrubBreadcrumb(crumb: Record<string, unknown>): Record<string, unknown> | null
```

Walk `event.breadcrumbs`, `event.extra`, `event.contexts`, `event.request`, `event.tags`, `event.user`, exception values. Drop breadcrumb entirely (`null`) if nothing useful remains after scrub.

**Files:** `packages/shared/src/privacy/scrub.ts`, `scrub.test.ts`, export from `packages/shared/src/index.ts`. Sync into edge `_shared/from-shared` **only if** edge adopts the scrubber in a later brief (not required for A9 admin-only).

---

## 2. Admin wiring (`@sentry/nextjs`)

**Approach:** Add `@sentry/nextjs` (current v10 line compatible with Next 15.5). Init **only** when `process.env.SENTRY_DSN` is a non-empty string after trim. Empty / unset → no `Sentry.init`, no client bundle hooks that send — CI and local builds stay DSN-free (already documented empty-safe in admin README).

### 2.1 Options (propose)

| Option | Value | Why |
|---|---|---|
| `dsn` | env `SENTRY_DSN` or omit init | Empty-safe |
| `sendDefaultPii` | `false` | Brief + TECH_SPEC §6 |
| Session replay | off (`replaysSessionSampleRate: 0`, `replaysOnErrorSampleRate: 0`; do not register Replay integration) | No session UI / DOM |
| `tracesSampleRate` | **`0`** (tracing off for A9) | Errors first; revisit in hardening if needed |
| `beforeSend` | run `scrubEvent`; return `null` if scrub drops | Shared scrubber |
| `beforeBreadcrumb` | run `scrubBreadcrumb`; return `null` to drop | Shared scrubber |

Pin a concrete `@sentry/nextjs` version in the implementation PR after `pnpm` resolve (ask Jordan before adding — AGENTS.md §3). Prefer a v10 release that still documents `sendDefaultPii`; if the pinned release has moved to `dataCollection`, mirror `sendDefaultPii: false` with explicit opt-outs (`userInfo: false`, empty `httpBodies`, deny sensitive headers) — **do not invent DSNs**.

### 2.2 Files (propose)

- `apps/admin/sentry.client.config.ts` / `sentry.server.config.ts` / `sentry.edge.config.ts` (or the instrumentation entrypoints the chosen SDK version expects)
- `apps/admin/next.config.ts` — wrap with `withSentryConfig` **only** in a way that does not require auth tokens when DSN/token absent
- Thin wrappers: `apps/admin/src/lib/sentry/scrubHooks.ts` importing `@intell/shared` scrubbers
- Keep `SENTRY_DSN=` in `.env.example` (no value)

### 2.3 Source maps (propose for later — not A9)

- No auth token in the repo.
- Later: Vercel project env `SENTRY_AUTH_TOKEN` (and org/project slugs) used **only** at build time by `withSentryConfig` upload; local/CI without the token skips upload.
- A9 ships without map upload (readable stack frames may be minified until Jordan enables the token).

### 2.4 Dependency size (order of magnitude)

- `@sentry/nextjs` client bundle ≈ **45–50 KB** gzipped (upstream release notes).
- npm package tarball ≈ **270–310 KB**; installs pull a wider `@sentry/*` tree (expected monorepo cost).
- With `tracesSampleRate: 0` and no Replay, runtime cost is error SDK path only.

---

## 3. Edge functions (propose only)

**Recommendation for A9: do not send edge errors to Sentry yet.**

| Today | Keep |
|---|---|
| `safeLog` / `redactSecrets` | Redacts Supabase secret + publishable key material from log lines |
| `deviceRef` / `format*Log` | Logs at most 8 chars of `device_id` |
| Embark / ingest / delete-device-data | Outcome strings without bodies, coords, or marker codes |

**Why defer:** Deno/Supabase Functions need a separate SDK and a **function secret** `SENTRY_DSN` (never in repo). Origin coords must never appear in embark logs or Sentry (TECH_SPEC §6). Wiring now duplicates scrub paths before the shared scrubber is proven on admin.

**Later path (not this PR):**

1. Reuse `scrubEvent` from shared (sync into `_shared/from-shared` or a tiny Deno-compatible copy).
2. Optional `SENTRY_DSN` secret; init only when set.
3. Capture unhandled errors in function wrappers after scrub; never log Embark origins or route polylines.
4. Continue `safeLog` for console; Sentry is additive.

**Ask Claude / Jordan:** confirm deferral, or require a minimal Deno capture in the same implementation PR.

---

## 4. Tests

| Layer | Cases |
|---|---|
| Shared scrubber | One fixture per rule in §1.1; assert scrubbed + that safe fields survive |
| Shared | Lat/lng string inside a breadcrumb message; `/f/AbCd1234` → `/f/[code]` |
| Shared | Full `device_id` → length-8 prefix; email → `[email]`; `authorization` header dropped; `request.data` dropped |
| Admin | Unit-test `beforeSend` wrapper with a sample event containing coords + marker path + device id |
| Admin | Build/init helper: empty DSN → Sentry not initialized / no send (mock or spy); no env required in CI |

No Playwright dependency for A9. No staging calls.

---

## 5. Docs (implementation PR)

Add a short **Monitoring** subsection to TECH_SPEC (after §6 or under §7):

- What is sent: admin exception events (and breadcrumbs) when `SENTRY_DSN` is set in Vercel.
- What is scrubbed: pointer to shared scrubber rules (coords, marker codes, device id truncation, free text, emails, auth headers, query strings, request bodies).
- Where DSN lives: Vercel env (admin); future Supabase function secret for edge; **never** the git repo. Mobile `SENTRY_DSN` remains reserved for Lane B.
- Explicit: marker codes and raw coordinates are never sent to Sentry (TECH_SPEC §6).

---

## 6. What Jordan sets up (no values in chat/repo)

1. Create a Sentry project for the **admin** (Next.js).
2. Put the project DSN in **Vercel** env as `SENTRY_DSN` (Preview/Production as desired). Leave local empty unless debugging.
3. Optional later: `SENTRY_AUTH_TOKEN` + org/project for source-map upload on Vercel only.
4. Do **not** put DSNs in `.env` commits, PR descriptions, or agent chat.
5. Staging/prod Supabase: no A9 migration; edge Sentry secret only if/when edge capture is approved.

---

## 7. Gaps (flagged — do not guess)

1. **Staff identity in Sentry `user`:** may we set `id` to the Supabase auth uuid (no email)? Or leave `user` empty always?
2. **Key `code` scrubbing:** scrub every `code` key, or only under marker-ish parents? (Plan default: parent-scoped — see §1.1.)
3. **Edge Sentry in A9 vs defer:** plan recommends defer (§3).
4. **`tracesSampleRate`:** plan proposes `0`; confirm if Jordan wants a low sample (e.g. `0.05`) instead.
5. **SDK major:** pin `@sentry/nextjs` v10 vs wait for v11 `dataCollection`-only — confirm at implementation ask-before-dependency.
6. **Mobile:** Lane B brief later; shared scrubber must stay usable from React Native without Node APIs.
7. **Whether `origin` key scrubbing collides** with non-geo meanings (e.g. HTTP `Origin` header already dropped via headers; JS `error.stack` unrelated). Confirm dropping all `origin` **values** in extras is acceptable.

---

## 8. Implementation sketch (after plan approval — not this PR)

1. Shared scrubber + Vitest fixtures.
2. Ask Jordan → add `@sentry/nextjs`; wire empty-safe admin init + hooks + tests.
3. TECH_SPEC Monitoring blurb.
4. `pnpm lint` / `typecheck` / `test` on touched packages; CI green.
5. STOP; Jordan configures Vercel DSN.

**No migration. No db reset. No staging. Never edit `apps/mobile`.**

---

## Stop criteria for this plan PR

- Only `docs/briefs/A9-sentry-scrubbing.md` and `docs/briefs/A9-plan.md` on `a/a9-sentry` (plus this plan commit).
- No application code, no new dependencies, no DSN/token material.
- Claude reviews; a later brief schedules implementation.
