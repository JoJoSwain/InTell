# A9 brief (Lane A): Sentry with privacy scrubbing (the M12 server side)

**Lane:** A · **Branch:** `a/a9-sentry`, cut from `master` after A8 merges. This brief is its first commit. · **Plan first:** write `docs/briefs/A9-plan.md`, push, open a PR titled "A9: Sentry scrubbing (plan)", and **stop for plan review.**

**Why:**
- TECH_SPEC lists Sentry, with PII scrubbed and never location (§1).
- Marker codes are never sent to Sentry, and no raw coordinates leave the device, the Embark origin included (§6).
- The admin and mobile configs already reserve `SENTRY_DSN`, but nothing is installed yet.
- BUILD_PLAN M12 starts with "Sentry scrubbing".

## Scope
1. **A shared scrubber** in `packages/shared/src/privacy/scrub.ts`. It's pure and fully tested; the admin uses it now and the phone (Lane B) later. On a Sentry event, its breadcrumbs and its extra/context data, it must:
   - **Remove coordinates:** any `lat`, `lng`, `latitude`, `longitude`, `coords`, `origin` or `point` values, and lat/lng-looking number pairs inside strings.
   - **Remove marker codes:** `/f/{code}` paths become `/f/[code]`, and any `markerCode` / `marker_code` / `code` field under a marker context is dropped.
   - **Shorten device ids:** `device_id` / `deviceId` values keep their first 8 characters only.
   - **Remove free text:** Journal bodies, transcripts, notes, Story Notes, Indigeny notes, `body`, `text` and `note` values become `[text]`.
   - **Remove emails:** they become `[email]`.
   - **Remove keys and tokens:** the `apikey`, `authorization` and `cookie` headers, and query strings, are dropped.
   - **Drop request bodies.**
   - **Be conservative:** when unsure, drop the value.
2. **Admin:** `@sentry/nextjs`, with:
   - `sendDefaultPii: false`
   - no session replay
   - performance tracing off or very low (propose a value)
   - `beforeSend` and `beforeBreadcrumb` running the shared scrubber
   - **empty-safe:** with no `SENTRY_DSN`, Sentry is fully off, and CI and local builds need no DSN
   - no source-map upload token in the repo (propose how, for later)
3. **Edge functions:** propose (plan only) whether to report function errors to Sentry, and how to scrub them. They already use `safeLog` / `deviceRef`.
4. **Docs:** a short "Monitoring" section in TECH_SPEC: what's sent, what's scrubbed, and where the DSN lives (Vercel env and the Supabase dashboard; never the repo).

## Tests
- Scrubber fixtures for every category above. Each one is scrubbed, and normal fields survive.
- An admin test that `beforeSend` scrubs a sample event.
- A test that, with no DSN, the admin builds and Sentry stays off.

## Accept when
- [ ] `pnpm lint` (for the packages you touched), `typecheck` and `test` pass, and both CI jobs are green.
- [ ] No secrets or DSNs are committed. Never edit `apps/mobile`. Nothing aimed at staging. No database reset without Jordan.

## Plan (stop after this)
`docs/briefs/A9-plan.md` covers:
- the scrubber rules and how they match values
- the admin wiring
- the edge-function proposal
- the test fixtures
- the new dependency and its size
- what Jordan sets up in Sentry and Vercel
- gaps (flag them; don't guess)
