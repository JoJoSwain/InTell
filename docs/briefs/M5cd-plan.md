# Lane B · M5c + M5d plan

Plan only (approved). No product code in this commit. Claude authorized a thin `nearestOpening` helper in `packages/shared` (see §5). Do **not** start `b/m5c-embark` / `b/m5d-first-run` until `#43` and the R2 PR have merged — cut those branches from that new `master` (R2b changed the same location explainer).

**Sources (priority):** PRODUCT_SPEC v3 §3.1 / §4 / §5.4 / FR-13 / FR-18; ADR 0005 §5–6; `docs/design/MOBILE_HOME_STANDARDS.md` (controls §2.2; Embark UI worksheets 4.2 / 4.4 still open); DESIGN.md §1.5 / §2 (welcome + location copy; v2 leftovers lose to ADR 0004/0005); TECH_SPEC §3.3 Embark row / §3.4 sync / §6 `embark` / §7 privacy; DATA_MODEL §12.3 index `opening` / grove `journeys`; A3 brief + `supabase/functions/embark` (already on master); M5a / M5b briefs and reports; R2b (HomeScreen explainer is the only permission asker).

**Depends on:** A3 Embark relay (shipped); M5a data layer + backup split; M5b map home. M6 exploring/narration already on other branches — M5c/d target `origin/master` and stay out of the M6 stack unless Claude says otherwise.

**Not this milestone:** Chronicle, Journal, Settings depth, splash brand animation file (placeholder OK), app icon (Ashley), aerial map style, spoken turn-by-turn, cars/parking/drive mode anywhere, phone or release builds in the plan PR.

---

## 0. What already exists on master

| Piece | State |
|---|---|
| Home bottom **Embark** pill | Routes to stub `app/embark/index.tsx` ("opens in a later milestone") |
| Location explainer | Interim card on `HomeScreen` when permission is undetermined; **only** call site for `requestForegroundPermissionsAsync` (R2b) |
| Welcome | Stub `app/welcome.tsx` (raw hex, Georgia); Stack screen exists; **not** gated on first launch |
| Splash | Expo default splash plugin; no Replaceplace animation yet |
| Pack index + sync + `installGrove` | M5a; sync updates **installed** packs only; first grove install is still a deliberate action (dev Data screen today) |
| Grove packs | `openingFragmentId`, optional `journeys.{walk,bike,transit}` L10n; index carries optional `opening:{lat,lng}` |
| `embark` relay | Publishable caller; modes `walk` \| `bike` \| `transit` only; opening from live pack build; origin never logged; 60/day/device; 150 km guard; `EmbarkRequest` / `EmbarkResponse` in shared |
| Map style | Transit / POI layers **off** (M5b); M5c may need a careful re-enable for transit readability — open question |

---

## 1. M5c — Embark on the phone

### 1.1 Product behavior (locked by ADR 0005 / PRODUCT_SPEC §5.4)

1. Tap **Embark** on the map (center pill). Stay on the home map — **not** a separate full-screen destination (today's `/embark` modal becomes an on-map card/sheet; the stub route goes away or redirects).
2. Camera widens to fit the listener (if located) and the **nearest grove's opening** (straight-line distance to each index `opening`; first root by story order on the server/pack).
3. Card: grove name, distance (feet / miles), three choices **On foot · By bike · By transit**. No drive, park, or car copy.
4. On mode pick: POST `{ deviceId, groveId, mode, origin, lang }` to `embark` **once**. Origin is in memory for that request only — never SQLite, telemetry, Sentry, breadcrumbs, or logs.
5. Draw the returned encoded polyline on InTell's map; show distance + duration; transit may list `steps`; show Google `warnings` plus ADR 0005's gentle walk/bike beta note.
6. Optional **journey passage** from the installed grove pack (`grove.journeys[mode]`) when that pack is present; missing passage never blocks.
7. Card collapses to a **slim bar** with **Refresh** (re-request; new origin from current fix). No spoken guidance.
8. Arriving within the opening root's trigger radius clears the route (story start is M6; M5c only clears Embark UI/state when the session/proximity path says the opening is in range — or clear on Stop exploring / dismiss; see open questions).
9. **Grove sheet** offers the same three mode choices for **that** grove (not only nearest).

### 1.2 Privacy (FR-13 / ADR 0005 §5)

- Origin leaves the device **only** in the Embark POST body (never query/URL).
- Client: no writing origin to kv/SQLite; no `console`/`pushAudioBreadcrumb` of coordinates; no analytics properties with lat/lng.
- Tests assert request builders and log helpers never stringify origin numbers.
- Refuse any UI or API path that implies driving.

### 1.3 Architecture (mobile)

```
src/embark/
  (shared) nearestOpening # pure helper + Vitest in packages/shared (Claude Q1)
  decodePolyline.ts      # Google encoded polyline → LatLng[] (unit-tested)
  embarkClient.ts        # POST to functions/v1/embark; maps errors; never logs origin
  embarkStore.ts         # Zustand (or equivalent): phase, groveId, mode, route, bar, error
  EmbarkCard.tsx         # mode picker + distance + beta note + journey passage
  EmbarkRouteBar.tsx     # slim bar + Refresh + dismiss
  formatEmbarkDistance.ts # feet / miles, duration
src/map/HomeMap.tsx      # render route polyline(s); fit bounds when Embark activates
src/map/HomeScreen.tsx   # Embark tap → store; wire card/bar; grove sheet modes
app/embark/index.tsx     # remove stub or hard-redirect to home (no second surface)
src/ui/strings.ts        # Embark copy, beta note, errors (rate limit, too far, no route)
```

**Relay:** already A3. Mobile uses publishable key + `deviceId` from Secure Store (M5a). No Routes API key on the phone.

**Nearest grove:** from **pack index** openings (TECH_SPEC), so Embark works before every grove pack is installed. Journey passage text needs the grove pack (or omit until installed).

**Polyline:** decode in JS; draw with `MapPolyline` on `PROVIDER_GOOGLE`. Transit optional: draw step polylines or one overview — prefer overview + step list in the card for v1.

**Location gate:** mode pick requires a current fix + foreground permission. If undetermined, send the listener through the **same** explainer path (M5d / R2b) — never a second asker. If denied, show a short string (no route call).

### 1.4 File-by-file (M5c)

| File | Change |
|---|---|
| `apps/mobile/src/embark/*` | New module as above |
| `apps/mobile/src/map/HomeMap.tsx` | Optional route coords prop; fit-to-route; keep markers cheap |
| `apps/mobile/src/map/HomeScreen.tsx` | Embark opens card (not `router.push("/embark")`); grove sheet Embark actions; clear route on arrival/dismiss |
| `apps/mobile/src/map/homeModel.ts` (or pack helpers) | Read index openings + installed `journeys` for the chosen grove |
| `apps/mobile/src/runtime/dataLayer.ts` | Expose a safe `fetchPackIndex()` / cache for nearest-opening (no origin logging) |
| `apps/mobile/src/ui/strings.ts` | Embark strings; remove `embarkLater` |
| `apps/mobile/app/embark/index.tsx` | Delete or redirect to `/` |
| `apps/mobile/app/_layout.tsx` | Drop embark Stack screen if unused |
| `apps/mobile/src/map/styles/*.json` | **No change** — keep transit layers off (Claude Q5) |
| Tests under `src/embark/*.test.ts` | See §3 |

**Lane B may add** `nearestOpening` (+ tests) in `packages/shared` per Claude. Leave `supabase/functions/embark/**` and existing `Embark*` schemas alone (A3).

---

## 2. M5d — First run

### 2.1 Product flow (PRODUCT_SPEC §3.1)

Cold start: **static splash → branded animation (≤ 2.5 s, skippable; reduced motion → final frame ~600 ms) → first-launch welcome (2 cards) → location explainer → home map**.

M5b already said splash / welcome / icon are M5d. Standards worksheets **6.3 / 6.4** are still "not reached" — plan ships **interim** UI with DESIGN.md copy and M5b tokens/Questrial, marked for Ashley replacement (same pattern as today's location explainer).

### 2.2 Welcome (2 cards)

| Card | Copy (DESIGN.md §2; ADR 0004 voice) |
|---|---|
| 1 | "Stories live in places. Walk to them to hear them." |
| 2 | Free, no account, works offline — rewrite DESIGN's `welcome.2` to drop "what you plant" / Grow language (ADR 0004). **Before building:** show Jordan the exact card-2 sentence in chat and wait for his copy approval (Claude Q3). |

Persist `welcome_done` (or similar) in kv / Secure Store so the flow runs once per install. Skip on later launches.

### 2.3 Location explainer (only permission asker)

- Move the ask into the first-run sequence **after** welcome, before the map is interactive with a puck — still the **only** `requestForegroundPermissionsAsync` call site (R2b). Remove the duplicate "prompt card" race on HomeScreen **or** keep HomeScreen as the single component used by both first-run and "permission still undetermined" (one function, one button).
- Copy: DESIGN `location.why` / current `strings.locationExplainer` — location stays on the phone; "While Using" only.
- Deny → map without puck; Embark and proximity unavailable; no second nag loop (Settings later can deep-link to system settings — out of scope unless trivial).

### 2.4 First sync

- `dataLayer` already syncs on app start / active / network (plus trailing join from R4). First-run should **await or clearly trigger** that sync after registration so the pack index is warm before the empty-state CTA.
- Sync does **not** auto-install every grove (M5a policy). Brand-new listener still has **zero installed packs** until they install one.

### 2.5 Brand-new listener, zero progress

What they see after first-run:

1. Map (day/night style) with **no grove polygons/markers** until a pack is installed.
2. Empty-state copy (Questrial): head toward a place / install a grove.
3. Bottom bar: Chronicle / Embark / Journal stubs or real Embark (M5c) — Chronicle/Journal stay "later" stubs.
4. **Install path for M5d:** a simple pack-index list (name + size) with Install (`installGrove`) on the empty state. Dev Data screen remains for walk tests; production path must not depend on `app/dev`.
5. Completions / unlocks empty → once a pack is in, markers follow unlock/timeWindow (locked at 35%, teasers only).

### 2.6 File-by-file (M5d)

| File | Change |
|---|---|
| `apps/mobile/app/welcome.tsx` | Two-card pager; tokens + Questrial; Continue; persist done |
| `apps/mobile/app/index.tsx` / `_layout.tsx` | Gate: welcome → explainer → home; splash hide after fonts + gate decision |
| `apps/mobile/src/onboarding/*` | Optional: `firstRun.ts` (kv flags), `LocationExplainer.tsx` shared with HomeScreen |
| `apps/mobile/src/map/HomeScreen.tsx` | Explainer only via shared component; empty-state when `packs.length === 0` |
| `apps/mobile/src/ui/strings.ts` | Welcome, empty state, install CTA |
| `apps/mobile/assets/animation/` | Placeholder wordmark fade if brand Lottie/file missing (DESIGN §1.5) |
| Splash config | Keep `expo-splash-screen`; wire hide; reduced-motion branch |
| Tests | First-run flag, explainer still sole permission asker, empty state with zero packs |

**Explicitly deferred without Ashley assets:** final app icon (1.6), final welcome/explainer art (6.3/6.4), brand animation file.

---

## 3. Tests

### M5c (unit / jest — no phone required)

- `nearestOpening`: picks closest index opening; ignores entries without `opening`; stable ties.
- `decodePolyline`: round-trip a fixture line.
- `embarkClient`: builds body with mode ∈ {walk,bike,transit}; **drive rejected** before fetch; on success never passes origin to a logger; maps 429/404/400/502 to stable string keys.
- Store: mode pick → pending → route; Refresh re-calls; dismiss clears polyline; arrival clear.
- Privacy grep test (optional): embark module sources must not contain `JSON.stringify(origin)` / breadcrumb templates with `lat`.

### M5d

- Welcome incomplete → welcome shown; after complete → not shown again (kv).
- Permission undetermined → exactly one asker path; `LocationService.ensureForegroundWatch` still never calls `request*`.
- Zero packs → empty state visible; after mocked install → empty state gone.

### CI / Lane A already covers

- Embark relay with Google stubbed; never logs origin (A3).

### Needs the phone (implementation report later — not this plan PR)

| Check | Why |
|---|---|
| Walk / bike / transit real route on Pixel | Routes API + map polyline + fit bounds |
| Origin absent from logcat / Sentry / SQLite after Embark | Privacy field check |
| Arrival clears route when walking to opening | With M6 session or a test harness fix |
| First-run cold start: splash → welcome → explainer → map | Timing + reduced motion |
| Deny location → map usable, Embark blocked gracefully | |
| Install first grove from empty state on device | End-to-end sync + install |

---

## 4. Implementation order (after plan approval)

**Only after `#43` + R2 are on `master`:**

1. Cut `b/m5c-embark` from that master. Shared `nearestOpening` + tests; mobile `embarkClient` / decode / store tests.
2. On-map interim Embark card/bar (§2.2) + polyline + grove sheet actions; clear on opening-radius arrival / Stop / dismiss; delete stub modal. Keep basemap transit off.
3. Cut `b/m5d-first-run` after M5c merges (or from master once M5c lands). First-run gate + welcome (Jordan-approved card 2) + sole explainer (on top of R2b).
4. Empty state + index list + Install.
5. Privacy audit pass + string pass (no car words).
6. Phone checks on Android (separate prompt; release build only when Primary asks).

Keep `pnpm --filter @intell/mobile lint && typecheck && test` (and shared tests when touching `nearestOpening`) green. Ask before new dependencies (e.g. polyline package vs in-repo decoder).

---

## 5. Claude's answers (plan approved)

1. **Yes — `nearestOpening` in `packages/shared`**, pure helper with Vitest tests.
2. **Interim Embark card/bar** with MOBILE_HOME_STANDARDS §2.2 control sizes and tokens. Worksheets 4.2 / 4.4 stay open for Ashley.
3. **Welcome card 2:** show Jordan the sentence in chat and get his copy approval **before** building it.
4. **Clear the route** on arrival inside the opening root's radius, **or** on Stop exploring / dismiss.
5. **Keep the basemap clean** (no transit layers). Rely on our polyline and step list.
6. **Simple pack-index list + Install** is enough for M5d empty state.
7. **Show the route without a journey passage** until the grove pack is installed; never block Embark on a missing passage.
8. **Two PRs:** `b/m5c-embark` first, then `b/m5d-first-run`.
9. **Android first** for device checks.

**Gate:** do not cut implementation branches until `#43` and the R2 PR are on `master`. Next Secondary action after `#43` merges: open the R2 PR (Claude will prompt).

---

## 6. Accept when (implementation — not this plan)

- Embark from the center pill routes walk/bike/transit via `embark`, draws on the home map, shows beta note + warnings, Refresh works, no drive mode, origin never in logs/SQLite/telemetry.
- Grove sheet can Embark to that grove's opening.
- First launch: welcome (2) → location explainer (sole permission ask) → map; later launches skip welcome.
- Brand-new device with zero packs: clear empty state + a way to install from the index; after install, map markers follow existing unlock/opacity rules.
- Unit tests above green; phone checklist recorded in the implementation report.

---

## 7. Out of scope (reminders)

No phone and no release builds for this plan update. No M5c/M5d implementation until the gate in §5. No M6 narration changes. No Chronicle/Journal. No cars. No `supabase/` edits. Shared edit limited to approved `nearestOpening` (+ tests) when M5c starts.
