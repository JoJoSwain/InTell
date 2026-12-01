# InTell — Technical Spec (v3)

Behavior: `PRODUCT_SPEC.md`. Schema: `DATA_MODEL.md`. Sound: `AUDIO_SPEC.md`. This doc covers architecture and implementation. v3 incorporates ADR 0002 (Google Maps, online) and ADR 0004 (product realignment).

---

## 1. Stack
| Layer | Choice | Notes |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | `apps/mobile`, `apps/admin`, `packages/shared`, `tools/` |
| Language | TypeScript strict (`strict`, `noUncheckedIndexedAccess`) | |
| Mobile | Expo (current stable SDK), **EAS dev builds** | Native modules; no Expo Go |
| Navigation | Expo Router | The map is the root; Chronicle, Journal and Settings are full-height sheets/stacks |
| Map | `react-native-maps` with `PROVIDER_GOOGLE` on iOS and Android (ADR 0002) | Online base map with JSON map styles kept in the repo (a plan drawing by day, a blueprint by night; ADR 0006, `docs/design/MOBILE_HOME_STANDARDS.md`); image markers with pre-rendered pulse frames, animated only on screen; no offline tiles |
| Audio | `AudioEngine` interface over `react-native-audio-api` (**spike in M1**), with a custom Expo Module as the fallback | AUDIO_SPEC §2 |
| Load animation | `lottie-react-native` (or Rive) + `expo-splash-screen` | |
| Location | `expo-location` + `expo-task-manager` | While Using only |
| Sun times | `suncalc` | Day/Night for fragments, ambience and music (region sun reference) |
| Geo | `@turf/*`, `h3-js` | Point-in-polygon, distance, H3 landcover lookup |
| Storage | `expo-sqlite`, `expo-file-system`, `expo-secure-store` | DATA_MODEL §14 |
| Recording | `expo-audio` recorder (voice Journal entries) | AAC mono 96 kbps |
| State | Zustand (session, mixer), TanStack Query (network) | |
| Drawing | `react-native-svg` (Journal tree; Skia if needed) | |
| Lists | `@shopify/flash-list` | |
| i18n | `i18next`, `react-i18next`, `expo-localization` | |
| Validation | `zod` in `packages/shared` | Shared by every app and edge function |
| Backend | Supabase: Postgres + PostGIS, Auth (email + password, invite-only staff), Storage, Edge Functions, pg_cron, pg_net | Local stack for development; hosted `staging` and `prod` projects from M3 |
| Admin | Next.js App Router, Tailwind, shadcn/ui, `@supabase/ssr`, Google Maps JavaScript API (`@vis.gl/react-google-maps`) + `terra-draw` with its Google Maps adapter for polygons, `qrcode` for printable physical markers, Web Audio (simulator, loudness meter, waveform via `wavesurfer.js`) | Hosted (Vercel proposed) |
| Tools | Python script `tools/landcover/` (`rasterio`, `h3`) to build landcover grids from NLCD | Run by staff; output uploaded |
| Monitoring | Sentry (scrub PII; never location) | |
| Tests | Vitest (shared, admin), Jest + RNTL (mobile), Playwright (admin E2E), Maestro (mobile E2E), pgTAP and Vitest-on-local-Supabase (RLS, packs) | |

---

## 2. Repository layout
```
intell/
├─ apps/mobile/
│  ├─ app/
│  │  ├─ _layout.tsx            # splash → animation gate → root stack; global audio + session providers
│  │  ├─ index.tsx              # MAP
│  │  ├─ welcome.tsx
│  │  ├─ chronicle/index.tsx · chronicle/character/[id].tsx · chronicle/fragment/[id].tsx
│  │  ├─ journal/index.tsx · journal/new.tsx · journal/terms.tsx
│  │  ├─ settings/… (index, audio, accessibility, downloads, privacy, staff, about)
│  │  └─ f/[code].tsx           # physical-marker QR universal link
│  ├─ assets/{animation,map-style,fonts,sounds}/   # sounds: chime, growth motif (bundled)
│  └─ src/
│     ├─ audio/engine/          # AudioEngine interface + implementation
│     ├─ audio/director/        # binds shared ambience/music/hush logic to the engine (ticks, fades)
│     ├─ map/                   # Google MapView, markers, sheets, teaser pop-up
│     ├─ location/              # permission flow, background task, fix stream
│     ├─ session/               # exploring state machine
│     ├─ packs/                 # pack index, download, sync, asset cache
│     ├─ chronicle/  journal/  preview/  recording/  analytics/  api/  ui/  i18n/
├─ apps/admin/
│  └─ src/app/(dash)/{dashboard,regions,groves,groves/[id],fragments/[id],characters,story-notes,
│                     releases,releases/[id],assets,images,ambience/{profiles,zones},music/{zones,cues},
│                     simulate/[groveId],journal,questions,audit,staff}
│     src/app/print/marker/[fragmentId]     # printable QR for a physical marker
├─ packages/shared/src/
│  ├─ schemas/      # zod: packs, conditions, events, endpoints, L10n
│  ├─ story/        # unlock.ts, trigger.ts, revisions.ts, contingency.ts
│  ├─ time/         # timeWindow.ts (Day/Night from region sunrise/sunset)
│  ├─ audio/        # ambience.ts, music.ts, hush.ts, rng.ts, loudness.ts
│  ├─ chronicle/    # characterCards.ts, replay.ts, related.ts
│  ├─ journal/      # lineage.ts, eligibility.ts (age gate)
│  ├─ geo/          # polygons, distance, h3 lookup
│  └─ db.ts         # generated types
├─ supabase/{migrations,functions,seed.sql,config.toml}
├─ tools/landcover/
├─ docs/  (+ docs/adr/)
└─ .cursor/rules/
```
**Rule:** every piece of decision logic (unlock, trigger, contingency, time window, ambience, music, hush, Chronicle, eligibility) is a pure function in `packages/shared`, used by the mobile app *and* the admin Listening Simulator, and unit-tested.

---

## 3. Mobile architecture

### 3.1 Runtime modules
```
LocationService ──fix──► SessionStore ──state──► AudioDirector ──► AudioEngine
       │                      │  ▲                     ▲
       │                      ▼  │                     │
       └──────────────► MapLayers (100% / 35% markers, halos)   PackStore (SQLite + files)
```
- **PackStore:** installed manifests, asset cache, `completions`, `unlocks`, `visits` and so on (DATA_MODEL §14).
- **SessionStore** (Zustand, persisted to `kv`): the session state machine (§3.2) and `StoryState` (AUDIO_SPEC §4.1).
- **AudioDirector:** pure `directorStep` in `packages/shared` (A6). Wakes on the engine's silent-heartbeat **session clock** (`startSessionClock` / `stopSessionClock`; roughly every 5 s) plus state changes (location, session effects, engine events). Composes ambience, music, hush, ducking and the A5 rules into a target mix, then diffs to engine commands.
- **MapLayers:** derived from the pack, `completions`, the current time window and the session, via `unlock.ts` and `timeWindow.ts`.

### 3.2 Session state machine
A pure reducer in `packages/shared` (`story/session.ts`, A4): events in, state and effects out. The phone persists the state to `kv` (`parseSessionState`) and carries out the effects. Hush belongs to the AudioDirector (`directorStep` / `hush.ts`), which reads `storyStateOf(...)`, not to the session machine. Time arrives on each session event as epoch ms (`at`). The session and AudioDirector clock is the engine's silent-heartbeat **session clock** (`startSessionClock` / `stopSessionClock`). It runs while exploring and never requests audio focus. Location fixes also drive `tick` as a backup. The time window is recomputed on every dispatch. Wall-clock ms still ride on every director input for hush, afterglow and mix recovery.
```
idle
 ├─ fix (inside a grove piece) | scan | manualStart → exploring  (needs sessionId on the event)
 │         auto fix skips groves in suppressStartInGroveIds (R2b); manualStart clears that gate
exploring { groveIds, currentGroveId, playing?, queued?, afterglowEndsAt?, lastInsideGroveAt, startedAt }
 ├─ fix → proximityCandidates → chooseTrigger → queueAfterTrigger
 │         → play { fragmentId, revisionNo, version, via }  (or queue of one)
 │         (exactly one narration voice ever; a queued fragment never interrupts)
 ├─ scan → scanDecision; locked → showTeaser{reason:"locked"}; no version → showTeaser{reason:"wrongTime"};
 │         else play (physical only; scan replaces the queue)
 ├─ narrationPaused / narrationResumed → playing stays set; pausedTotalMs accumulates; queue waits
 ├─ narrationEnded(natural) → recordCompletion → writeUnlocks → metCharacters → analytics
 │                            → startAfterglow{endsAt,fragmentId,tier}  (growthMoment is an M9 hook)
 ├─ afterglowElapsed (8 s) → play queued if still in range (or if it came from a scan)
 ├─ narrationEnded(stopped|interrupted) → recordProgress (no completion); stopped clears the queue;
 │                                        interrupted keeps a queued scan only
 ├─ groveEntered { groveId } the first time each grove becomes currentGroveId
 ├─ stop | 15 min outside | 3 h → idle (writeVisit per grove; stopNarration + computed playedMs if playing;
 │         sessionEnded.reason = stop | outside | session_max; stop may set suppressStartInGroveIds)
```

### 3.3 Location
- Foreground ("While Using") permission only. iOS `UIBackgroundModes: ["audio","location"]`, `showsBackgroundLocationIndicator: true`, `activityType: fitness`. No `ACCESS_BACKGROUND_LOCATION`.
- **During a session**, location runs at **High accuracy for the whole session** (5 m distance interval, roughly 2–5 s). There is no Balanced ↔ High switching. Android 14+ will not let the location foreground service restart from the background, and expo-location refuses to start it unless the app is in the foreground; on Android, Balanced is roughly 100 m (network-level) and never meets the trigger tolerance.
- **Without a session**, there is an on-screen watch, also at High accuracy, for the puck and Grove entry.
- **A session can only start while the app is on screen.** Once it has started, the phone can be locked and pocketed.
- **Two foreground services:**
  - **media playback** (the `audio-session` module): playback controls, plus a **Stop exploring** custom command on the notification and the lock screen
  - **location** (expo-location): the notification "InTell is playing your Grove"; tapping it opens the app
- **One location source at a time**, and fixes must be strictly newer than the last one.
- **Embark (M5, ADR 0005 §5):** nearest grove = straight-line distance from the current fix to each grove's `opening` point in the pack index (no network needed). On a mode choice, the phone sends `{groveId, mode, origin}` to the `embark` relay and draws the returned polyline on the home map with Maps SDK; a slim bar shows mode, distance and time; Refresh re-requests. No spoken guidance. Arrival within the opening root's radius clears the route. The origin is never written to SQLite, telemetry or logs.
- **Backup (ADR 0005 §1; M5a decision D6):**
  - **The SQLite database (progress) is backed up.** It lives where the OS backup includes it: iOS Application Support, not marked excluded; Android Auto Backup, with the database included in `dataExtractionRules`/`fullBackupContent`.
  - **Downloaded packs and assets are excluded from backup.** They can be downloaded again. Apple's storage guidance keeps re-downloadable data out of backups, and Android's 25 MB Auto Backup limit would otherwise stop all backup, the database included.
  - **After a restore,** the app reconciles the `packs`/`assets` rows with the files on disk and downloads whatever is missing.
  - Tested in M12.

### 3.4 Packs, download and sync (DATA_MODEL §12)
1. `get_pack_index()` → show Groves and sizes.
2. **Download:** fetch the manifest (verify its sha256) → fetch missing assets by sha (resumable, verified) → install atomically. The region pack follows on Wi-Fi. There are no map tiles to download (ADR 0002).
3. **Sync** (app foreground, Grove entry, connectivity regained):
   - flush queues
   - `GET /my-entries`
   - re-fetch the index
   - for newer versions, fetch the manifest and diff
   - download new current-revision assets (automatically on Wi-Fi, with a prompt on cellular)
   - **delete every local asset whose sha is not in any installed manifest** (mandatory)
   - Chronicle entries whose revision is no longer current leave replay (ADR 0004 §16)
   - Treat Storage **400** and **404** the same as missing (local Storage often returns `400 Object not found` instead of 404)
4. Only current revisions are in packs, so there's no cache of older revisions.
5. **Preview mode:** a signed-in staff device fetches a preview manifest from the `preview` function (DATA_MODEL §12.5) and keeps it apart from installed packs.

### 3.5 Recording (Journal entries)
- Hold-to-record UI → an `expo-audio` recorder → a temp file → stored in `my_entries`.
- Voice upload: the Journal endpoint returns a signed upload URL → upload when online (retry with backoff).
- Show a level meter while recording. Under-13 devices never see the Journal entry UI.

---

## 4. Admin architecture
- **Hosted** (Vercel proposed) against a hosted Supabase project; staff use their own computers. Server actions run with the staff user's session; RLS enforces roles (DATA_MODEL §13). The service role key is **never** used in the admin, in the browser or on the server: anything elevated goes through an edge function or a guarded SQL function.
- **Sign-in:** email and password, invite-only. An admin invites a staff member through the `invite-staff` edge function; they set their password from the email link. Deactivation is one switch. No two-factor (ADR 0004).
- **Audio upload:** the browser computes sha256, duration, channels, sample rate, bitrate, loudness and true peak (`loudness.ts` via Web Audio) → uploads to `staging-audio/{sha}.{ext}` → inserts the `audio_assets` row. Duplicate shas reuse the existing asset. Off-spec files get a visible warning.
- **Image upload:** sha256, dimensions and alt text → `staging-images/{sha}.{ext}` → `image_assets`.
- **Editors:**
  - Regions (timezone, sun reference, bounds)
  - Grove (Google map showing the grove's derived outline, read-only, with a far-piece warning (ADR 0006); Embark journey passages per mode (optional); fragments placed on the map or by coordinates; tier, visibility, radius in feet, teaser, story order; the prerequisite-group editor with fragments from any grove; validation badges)
  - Physical markers: generate the code and print a QR page (`/print/marker/[fragmentId]`)
  - Revision (Day/Night versions with narration, transcript and, when both versions exist, an other-time hint each; Story Contingency or Correction; a change teaser for every contingency after revision 1)
  - Story Notes (threads, private character notes, Indigeny notes) and characters (back story, required portrait, home grove, card lines per fragment link)
  - Releases (add items, run the checklist, publish now or schedule, see history)
  - Ambience (profiles, Day/Night layers with an audition button that runs the scheduler for 60 s) and music (Day/Night cues, condition builder → zod JSON; stems with state-gain rules; loop-point editor on a waveform) in M4
  - Zones (polygon drawing with layer toggles: groves, ambience, music, H3 landcover overlay) in M4
- **Listening Simulator:** AUDIO_SPEC §8, built on the shared logic and a Web Audio `AudioEngine` implementation (`apps/admin/src/lib/webAudioEngine.ts`) with the same interface as mobile.
- **Journal tools** (M9): the Journal inbox and questions.

---

## 5. Edge functions
**M5 note (physical markers):** when the phone opens `/f/{code}`, upper-case the scanned path segment before hashing (UTF-8 bytes of the upper-case Crockford base32 code) so it matches the pack `markerHash` produced from the stored upper-case `marker_code`.

| Function | Caller | Purpose |
|---|---|---|
| `publish` | Admin (editor+) or `run-jobs` for scheduled releases | Publish a release: check → copy → commit (DATA_MODEL §10) |
| `unpublish` | Admin (editor+) | Unpublish entities; warns about stranded prerequisites |
| `build-pack` | Internal | Builds a grove or region manifest from published snapshots (DATA_MODEL §12) |
| `purge-assets` | Internal | Reconciles public media to the live manifests |
| `run-jobs` | pg_cron via pg_net | The outbox worker: scheduled releases, rebuilds, reconciles |
| `invite-staff` | Admin (admin role) | Invites a staff member by email and creates their `staff` row; deactivates staff |
| `export-archive` | Admin (editor+) | A zip of revisions, transcripts, Story Notes and metadata for preservation outside InTell (M11) |
| `preview` | Staff JWT (writer, sound, editor, admin) | Returns a preview manifest for a `draft` / `scheduled` / `failed` release; 1-hour signed URLs for staged assets; published shas use public URLs (DATA_MODEL §12.5) |
| `embark` | Mobile (M5) | Embark route: `{groveId, mode: walk\|bike\|transit, origin}` → looks up the grove's published opening point itself (so it can only route to groves) → Google Routes API `computeRoutes` (`WALK` / `BICYCLE` / `TRANSIT`, minimal field mask) with a server-only key → `{mode, distanceM, durationS, polyline, steps?, warnings}`, where `steps` are the walk and transit legs of a transit route and `warnings` are Google's route warnings, passed through (the shared `EmbarkResponse`, A3). The phone also shows ADR 0005's gentle beta note on every walk and bike route. No `DRIVE`. Never stores or logs the origin; per-device daily cap via A1's `fn_device_rate_allow` (`'embark'`, 24 h) plus a Google quota cap (ADR 0005 §5) |
| `register-device` | Mobile | Upsert a device (platform, version, language, age gate) |
| `ingest-events` | Mobile | Batched events (≤ 200), idempotent, 600/h |
| `journal-entry`, `my-entries` | Mobile | Submit a Journal entry (text, or reserve a voice upload); list your entries and their lineage (M9) |
| `submit-checkin` | Mobile | Optional connection check-in, 5/day |
| `delete-device-data` | Mobile | Cascades a device's events, Journal entries (and voice files) and check-ins; returns counts |

Every mobile endpoint is zod-validated, rate limited per `device_id`, and returns only that device's data. **The service role key never ships to clients.** Removed in v3: `attest`, `vote`, `my-votes`, `plant-seed`, `seed-addendum`, `my-seeds`.

---

## 6. Security checklist
- `anon` has no table grants (only `get_pack_index`, public storage and the device edge functions).
- Marker codes never leave Postgres: packs carry sha256 hashes, and codes are never logged or sent to Sentry. QR codes are matched by hash.
- `device_id` is a bearer secret: never displayed, never logged in full.
- No raw coordinates leave the device, **except** the origin of an Embark route the listener asks for: it goes to the `embark` relay and on to Google, and is never stored, logged, put in telemetry or sent to Sentry. Journal entries send anchor ids.
- The Google Routes key is a Supabase function secret (`GOOGLE_ROUTES_API_KEY`), restricted to the Routes API, never in the app or the repo. `embark` accepts only `walk`, `bike` and `transit`.
- Journal voice files live in a private bucket on a retention schedule.
- Staff: invite-only accounts, Supabase password protections on (minimum length, leaked-password rejection, session expiry), an audit log on every publish, unpublish and staff change. No two-factor (ADR 0004).
- Preview manifests and signed URLs are issued only to writer/sound/editor/admin staff JWTs and expire in **1 hour** (DATA_MODEL §12.5).
- **`verify_jwt = false` only for service-called functions** (`run-jobs`, `build-pack`, `purge-assets`, `publish`) that validate a secret key in-function (`requireServiceCaller` / publish service path), with tests proving every other caller is refused. Staff-JWT-only functions (`invite-staff`, `unpublish`, `preview`) keep `verify_jwt = true`. Service callers send the secret in the `apikey` header (Bearer still accepted during the transition).
- **Mobile device endpoints** (`register-device`, A1; later `ingest-events`, `journal-entry`, `my-entries`, `submit-checkin`, `delete-device-data`) also run with `verify_jwt = false`. Each one:
  - checks the **publishable** key in-function (`requirePublishableCaller`), refusing a missing key (401) and a secret key or a lone staff JWT (403)
  - zod-validates its body
  - rate-limits per `device_id` through `fn_device_rate_allow` (A1)
  - never logs more than the first 8 characters of a `device_id`
- **Known limit:** `device_id` is generated by the client, so per-device limits don't stop a caller who rotates ids. Add a per-IP or global cap in M12 hardening.
- **Explicit API-role grants.** Supabase no longer auto-grants new `public` objects to API roles (`anon`, `authenticated`, `service_role`). Every migration grants what each role needs explicitly. `service_role` is covered by the default privileges from M3g. Local `supabase/config.toml` sets `auto_expose_new_tables = false` to match hosted.

---

## 7. Configuration
- Environments: `dev` (local Supabase), `staging` and `prod` (hosted Supabase + hosted admin), with separate EAS channels.
- **Mobile** `extra`: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), `GOOGLE_MAPS_API_KEY_IOS`, `GOOGLE_MAPS_API_KEY_ANDROID`, `GOOGLE_MAP_ID`, `SENTRY_DSN`, `LINK_DOMAIN`, `WEBSITE_URL`, `PRIVACY_URL`, `JOURNAL_GUIDE_URL`.
- **Edge function secrets (names only):** `GOOGLE_ROUTES_API_KEY` (M5, for `embark`; Supabase secrets, never in the repo). Hosted projects inject `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_PUBLISHABLE_KEYS` / `SUPABASE_ANON_KEY` automatically.
- **Admin:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAP_ID`, `NEXT_PUBLIC_LINK_DOMAIN`, `SENTRY_DSN` (server/edge), `NEXT_PUBLIC_SENTRY_DSN` (browser). No secret / service role key. No Sentry auth token in the repo.
- **Universal links:** `LINK_DOMAIN` is on replaceplace.com (proposed `intell.replaceplace.com`). It serves `apple-app-site-association` and `assetlinks.json`, plus a fallback web page at `/f/{code}` that points to the app stores.

### Monitoring (Sentry)

- **What is sent:** Admin exception events and breadcrumbs when a DSN is set. Tracing and session replay are off. Edge functions do not report to Sentry yet (`safeLog` / truncated `device_id` only).
- **What is scrubbed:** Shared scrubber in `@intell/shared` (`privacy/scrub`): coordinates and `origin`, marker `/f/{code}` paths and marker fields, `device_id` truncated to 8 characters, free text, emails, auth headers, query strings, request bodies, stack `vars` / context lines, and IP/geo fields. Fail-closed hooks drop the event if scrubbing throws. Marker codes and raw coordinates are never sent to Sentry (§6).
- **Where the DSN lives:** Vercel env `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (same project DSN; never the git repo). Mobile `SENTRY_DSN` stays reserved for Lane B. No source-map upload token in A9.
- **Jordan setup (names only, no values in docs/chat):**
  1. Create a Sentry project for the admin (Next.js).
  2. Set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` in Vercel to that project’s DSN.
  3. In the Sentry project → **Security & Privacy**, turn on **Prevent Storing of IP Addresses** and keep server-side data scrubbing defaults on.

---

## 8. Telemetry events (zod schemas in `packages/shared/src/schemas/events.ts`)
| Area | Events (props) |
|---|---|
| App | `app_opened`, `pack_downloaded {scope, bytes}` |
| Session | `grove_entered`, `session_started`, `session_ended {fragments_completed, minutes}` |
| Story | `fragment_triggered {trigger: proximity|scan|accessible, time_window}`, `fragment_completed {time_window, change_kind}`, `fragment_unlocked`, `teaser_opened`, `growth_moment_played` |
| Audio | `hush_started`, `hush_skipped`, `mixer_changed {bus}` (no values), `route_changed {route}` |
| Chronicle | `chronicle_opened`, `character_opened`, `replay_played {scope, time_window}`, `show_on_map_tapped` |
| Journal | `journal_opened`, `entry_submitted {kind, on_site, voice}`, `question_viewed`, `checkin_submitted`, `checkin_skipped` |

Never include coordinates, free text, credit names or audio.

---

## 9. Dashboard (SQL views; America/Denver months)
- **Visits:** `grove_entered` per grove, plus overall `session_started` counts. A session can span groves, and `session_started` has no grove. **Fragments completed** per grove, tier and time window.
- **Depth:** the share of sessions with ≥ 1 branch completed and with ≥ 1 leaf completed (show n).
- **Return (6 months):** cohort = devices first seen (first `session_started`) in month M with M + 6 ≤ today; returned = another session 1–183 days later. Show `returned/cohort`, captioned "Counts devices, not people."
- **Participation:** Journal entries by kind, unique contributors, % on site, % read within 14 days, % grown, median days to grown.
- **Contribution-return effect:** the return rate for Journal contributors vs non-contributors within the same cohort (n for each).
- **Check-ins:** n, response rate, mean before→now change (with n). Captioned "Self-reported, optional, not causal."
- CSV export for every view.

---

## 10. Testing
| Area | Must prove |
|---|---|
| Shared logic | Every rule in AUDIO_SPEC §9; unlock (AND of ORs across groves, completion per contingency, corrections carry forward, revealed stays revealed); trigger (tier priority, accuracy gate, 2-fix, physical excluded from proximity); Day/Night windows; Chronicle replay per completed version; age-gate eligibility |
| RLS | `anon` reads no tables; marker codes never reachable; each role's write limits; Story Notes never reachable outside staff |
| Publish and packs | Each checklist code; releases publish atomically across groves; scheduled releases publish or fail with a reason; staged edits don't reach packs until released; packs exclude forbidden fields (DATA_MODEL §12.4); unpublish → pack rebuilt and public object gone within 60 s |
| Edge functions | zod rejection, rate limits, idempotency, PII stripping, device scoping, age-gate enforcement, delete cascade; `invite-staff` admin-only; `preview` staff-only with expiring URLs |
| Admin E2E | Invite a writer → writer can't publish; grove → fragments (one physical, one cross-grove prerequisite) → Day/Night revisions → release → publish; a Story Contingency release; ambience profile → zone → simulator plays (M4) |
| Mobile E2E (Maestro + GPX) | Walk the route: root plays with ambience and music → branch unlocks → music stem change → leaf → Hush occurs → a locked marker's teaser → Chronicle replay of a completed fragment; a contingency resets the fragment for new unlocks |
| Device audio | 60-minute locked-screen run, route switch, call interruption, memory < 150 MB, battery < 12% |
| Field | Every real Grove on iOS and Android, phone in pocket, by day and by night |
