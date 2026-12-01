# Lane B · M7-B1 plan — sound layers on

**Branch:** `b/m7-b1` · **Brief:** `docs/briefs/M7-B1.md` · **Plan only — stop for Claude review before code.**

**Sources:** BUILD_PLAN M7; AUDIO_SPEC v4; TECH_SPEC device audio budget; M7-platform-gaps §1.7 / §2.6; M7-A1-report ("Lane B will consume"); A5 (sound features / mix ladder); current mobile `m6World`, `sessionWorld`, `applyDirectorCommands`, `ExploringRuntime`, settings kv.

**Depends on:** M7-A1 (#52) and M7-A2 (#57) on master — `packToDirectorWorld` / `landcoverCellsAt` on `@intell/shared/landcover`, defaults on package root, seed sound kit. **Does not** edit `packages/shared` or `supabase/` (Lane A). If the shared converter is wrong for the phone, stop and report.

**Not this milestone:** new content/schema; iOS; phone/adb walks (Primary later); Chronicles (M8).

---

## 0. What exists today (baseline)

| Piece | State |
|---|---|
| `M6_LAYERS` | All false; `isM6BlockedCommand` drops music / surroundings beds+accents / beacons |
| `buildM6DirectorWorld` | Empty ambience/music/landcover/beacons/hush sha; hush interval **20**; depth fallback **10** |
| `sessionWorld` | Region: `sunReference` + `timezone` only. Grove: motifs + depthBloom + fragment A5 fields; no region sound, no `groveBeaconByTier` |
| `applyDirectorCommands` | Narration / moment / story oneshot / bus / suspend. **No** `crossfadeBed`, `startLoopGroup`, `setStemGain`, beacon cmds; surroundings `playOneShot` hard-breaks |
| Engine | `crossfadeBed` + `startLoopGroup` exist as **decoded BufferSource** paths; MediaElement spike not production |
| Settings | Exploring toggles only; `beaconsEnabled` in kv but never reaches `DirectorSettings` (forced off) |
| Decode cache | Shared `DECODE_CACHE_CAP_BYTES` = 96 MB; product ceiling &lt; 150 MB |

---

## 1. Region / grove pack → director world

### Approach
1. Keep `PackedSession` as the on-device pack cache, but stop hand-building an empty `DirectorWorld`.
2. On each director step that needs a world, call **`packToDirectorWorld(grovePack, regionPack, options)`** from **`@intell/shared/landcover`** (lazy — see §2), with:
   - `listener` / fix when available so `landcoverCellsAt` can fill the 7-cell ring
   - `engineCaps: { canStreamBeds: <from §6>, narrationDecodeHz: 48_000 }` (keep phone narration decode at context rate; do not silently drop to the shared default 24 kHz)
   - hush interval / depth bloom from pack or **`DEFAULT_HUSH_INTERVAL_MIN` (7)** / **`DEFAULT_DEPTH_BLOOM_TEXTURE_M` (15)** from the **package root**
3. Extend `sessionWorld` / `PackedSession` only as needed to retain parsed **grove + region device packs** (or enough of them) so the converter gets real data without re-parsing JSON every tick. Prefer holding `GrovePackDevice` + `RegionPackDevice` (or the fields the converter needs) alongside existing meta/markers.
4. Map `uiCues.hush_listen` → `hushListenSha` and grove `soundCues` beacon_* → `groveBeaconByTier` via the shared converter (already does this).
5. Wire `DirectorSettings` from kv (§5) into `directorStep` instead of `m6DirectorSettings()` forcing layers off.

### Files
- `apps/mobile/src/session/sessionWorld.ts` — ingest region sound + keep packs for converter
- `apps/mobile/src/audio/director/m6World.ts` → introduce `m7World.ts` (or evolve in place) using `packToDirectorWorld`
- `apps/mobile/src/session/ExploringRuntime.ts` — every `buildM6DirectorWorld` call site → M7 world builder; settings → director
- Unit tests: seed-shaped grove+region → world has profiles, zones, cues, hush sha, beacon map

### Risks
- **Memory:** holding full region pack + landcover grid JSON in RAM; mitigate by not duplicating large arrays, relying on asset LRU for PCM.
- **Battery:** rebuilding world every heartbeat with a heavy converter — cache world keyed by `(groveId, regionVersion, landcoverCellKey, timeWindow, settings hash)` and only rebuild on change.
- **Shared mismatch:** if phone needs converter options Lane A did not expose, **stop and report** (do not edit shared).

### Open questions
- Q1: Cache policy — rebuild world every location tick vs only when H3 center cell / grove / settings change?
- Q2: Multiple installed region packs — which region feeds `packToDirectorWorld` when several match? (Centroid / current grove's `regionId`?)

---

## 2. Landcover on the phone

### Approach
1. When the installed region pack has `landcover.gridSha`, resolve the grid through the existing content-addressed asset cache (same as narration).
2. **Lazy-import** `@intell/shared/landcover` only on that path (dynamic `import()`), never from the app root graph that loads `@intell/shared` for schemas. Lane A's `h3RootImport.guard.test.ts` must stay green.
3. Parse grid → call `landcoverCellsAt(grid, listener)` → pass cells into `packToDirectorWorld` options (or mutate world.landcoverCells after).
4. **TextDecoder:** add a small polyfill **only if** a release build crash/log proves Hermes needs it for h3-js 4.5.0 (per M7-A1-report / uber/h3-js#203). Prove landcover import in a **release** APK (Primary walk / Secondary build when Claude asks — not this plan PR).
5. If no landcover on the region, never import the subpath; cells stay seven `null`s (zone-only ambience).

### Files
- New helper e.g. `apps/mobile/src/audio/landcover/loadLandcover.ts` (lazy import + parse)
- `sessionWorld` / runtime wiring for grid sha → local uri
- Unit test with a tiny fixture grid (no USGS); optional jest test that the landcover module is not statically imported from `ExploringRuntime.ts`

### Risks
- **Memory:** grid JSON size for a real region; seed synthetic grid should be small. Cap / stream parse if needed later.
- **Hermes:** eager import of h3 via root would break release — lazy subpath is mandatory.
- **Battery:** H3 lookup is cheap if not done more often than location fixes (~1 Hz).

### Open questions
- Q3: Is a TextDecoder polyfill required on current RN/Hermes for pinned h3-js 4.5.0, or only on older runtimes? Prefer "add only if release reproves need."
- Q4: Grid file format on disk — confirm exact bytes shape the shared `LandcoverGrid` parser expects from `public-media/landcover/{sha}` (A1 seed).

---

## 3. Replace the M6 gate

### Approach
1. Replace `M6_LAYERS` with **`M7_LAYERS`** (or drop the flag object): surroundings, music, beacons, hush **on**, subject to `DirectorSettings` and route.
2. Delete / stop using `isM6BlockedCommand` in `ExploringRuntime.applyCommands`.
3. **Extend `applyDirectorCommands`** to apply (using existing engine APIs):
   - `crossfadeBed` → `engine.crossfadeBed`
   - surroundings `playOneShot` (remove the hard `break`)
   - `startLoopGroup` / `setStemGain` → music stems
   - `startBeacon` / `updateBeacon` / `stopBeacon` → beacon voice on surroundings (headphones only — shared rules + settings)
4. Keep **one story voice**: narration / story-bus moments win; ducking via existing `DuckingPolicy` / bus gains per AUDIO_SPEC.
5. Prefetch: director `load` commands for bed/music/beacon shas through the same decode-at-context-rate path; extend `resolveDurationMs` beyond narration-only where needed for diagnostics.

### Files
- `apps/mobile/src/audio/director/m6World.ts` / new `m7World.ts` + tests
- `apps/mobile/src/audio/director/applyDirectorCommands.ts` (+ tests for each new command type)
- `apps/mobile/src/session/ExploringRuntime.ts`
- Fake engine: ensure bed/loop/beacon methods are stubbed for runtime tests

### Risks
- **Memory / 12 voices:** turning all layers on can exceed budget without mix shedding (§7).
- **Battery:** continuous beds + 4 stems + accents — accept criterion is &lt;12% / 60 min (device; Primary).
- **Regress M6 narration:** serial queue + one-narration invariant must stay covered by existing ExploringRuntime tests.

### Open questions
- Q5: Rename module to `m7World` vs flip flags inside `m6World` for smaller diff?
- Q6: Should teaser oneshots on story bus remain unrestricted while beacon is headphones-gated only in shared logic (expected yes)?

---

## 4. Shared defaults

### Approach
- Import `DEFAULT_DEPTH_BLOOM_TEXTURE_M` (15) and `DEFAULT_HUSH_INTERVAL_MIN` (7) from `@intell/shared` root.
- Remove local `10` depth fallback in `sessionWorld` / PackedSession construction and the hard-coded `20` hush interval in `m6World`.
- Prefer pack values when present; else defaults.

### Files
- `sessionWorld.ts`, `m6World.ts` / `m7World.ts`, any tests asserting 10 or 20

### Risks
- Behavioural change vs M6 walks (hush more frequent: 7 min vs 20) — intentional per A1.

### Open questions
- None beyond confirming pack omission of default depth (A5) still yields 15 on device.

---

## 5. Settings Audio page

### Approach
1. Extend `settingsKeys.ts` + `ExploringSettings` (or a sibling `AudioSettings`) with:
   - mixer: bus gains allowed by AUDIO_SPEC (story / music / surroundings / ui — exact set per spec § buses; no inventing buses)
   - `hushOn` (default true)
   - `chimeOn` (default per shared / AUDIO_SPEC — confirm)
   - `beaconsEnabled` (default **true**; headphones only at mix time)
2. Persist in **kv** like today; `reloadSettings` pushes into `DirectorSettings` (`busGainDb`, `hushOn`, `beaconsEnabled`, `chimeOn`, route from engine).
3. UI on `apps/mobile/app/settings` — Audio section (interim tokens/Questrial; no new design system). Toggles + simple level controls.
4. Do **not** call location permission from Settings (R2b / M5d sole asker stays).

### Files
- `apps/mobile/src/session/settingsKeys.ts`
- `apps/mobile/app/settings/index.tsx` (or `settings/audio` if split keeps the file small)
- `ExploringRuntime.reloadSettingsNow` → director settings
- Unit tests: round-trip kv → `DirectorSettings`

### Risks
- Default beacons **true** vs current exploring default **false** — brief wins (on by default).
- Battery: user can lower surroundings/music in Settings if walk is heavy.

### Open questions
- Q7: Exact mixer knobs — all four content buses, or only music + surroundings (+ master)? AUDIO_SPEC "mixer levels AUDIO_SPEC allows" — please confirm the list for v1 Settings.
- Q8: `chimeOn` default true or false in shared `defaultDirectorSettings` today?

---

## 6. Bed-streaming proposal

### Context
- AUDIO_SPEC: beds are **stereo**, warn if &gt; 2 minutes; seed/local kit beds are short loops (tens of seconds).
- WORKFLOW: **MediaElement path was not viable on Android**; bed streaming listed under M7.
- Engine today: `crossfadeBed` decodes full buffer into LRU (`DECODE_CACHE_CAP_BYTES` 96 MB).
- `engineCaps.canStreamBeds` exists but is always `false`.

### Proposal (B1 vs B2)

**B1 (this milestone) — buffer beds, no MediaElement**
1. Keep `canStreamBeds: false`.
2. Play beds only via existing `crossfadeBed` + decode LRU.
3. Bound memory:
   - Prefer **one** active bed (shed second bed via `mixLevelFor` under stress — §7).
   - Do not prefetch every profile's beds; load on profile/zone change; unload previous bed sha after crossfade settles.
   - Seed kit beds (≤ ~60 s stereo AAC) fit comfortably under 150 MB with narration + stems if LRU stays at 96 MB PCM + JS heap headroom.
4. If a published bed exceeds a soft threshold (e.g. **&gt; 90 s** decoded estimate), log a breadcrumb `bed:long-buffer` (no coordinates) and still play — publish already warns `BED_LONG`.

**B2 (follow-up if needed) — true streaming**
1. Only if device walks show RSS/PCM pressure or &gt;2 min beds become common.
2. Investigate **non-MediaElement** streaming: e.g. chunked decode into a rotating buffer, or platform-native streaming APIs that work under `react-native-audio-api` constraints — **not** resurrecting the failed MediaElement spike without new evidence.
3. Flip `canStreamBeds: true` only when the engine implements a real stream path and director/diff agree.

**Recommendation:** implement **B1 buffer path** in this PR series after plan approval; do **not** block M7 accept on streaming. Document B2 as a contingency if Primary's 60-minute memory profile fails.

### Open questions
- Q9: Agree B1 = buffer-only with LRU discipline, B2 = streaming only if walks fail the 150 MB budget?
- Q10: Soft threshold for `bed:long-buffer` breadcrumb — 90 s or stick to publish's 2-minute warning only?

---

## 7. Mix health

### Approach
1. Shared `mixLevelFor` / `shedLayers` already exist (`MIX_SHED_ORDER`: accents → beacon → extra stems → second bed → music).
2. Feed **battery / thermal / clock** into `DirectorSettings` (`batterySaver`, `thermal`) from coarse React Native / Expo signals where available without new native modules; if signals are weak, at least honor Settings "battery saver" style toggle later — for B1, wire whatever the director already reads on each step.
3. Ensure director steps run with updated settings so shedding actually drops accents/beacon/second bed under stress.
4. Unit-test: forced degraded settings → commands omit shed layers in order.

### Files
- `ExploringRuntime` (or a small `mixHealthHost.ts`) polling/subscribing battery if Expo API is already a dependency; else Settings-driven `batterySaver` only in B1
- Director settings plumbing
- Tests with fakes

### Risks
- Over-shedding on false thermal positives — recover slowly per `MIX_RECOVER_STEP_MS`.
- **Battery accept** still needs Primary's 60-minute walk.

### Open questions
- Q11: Is Expo/React Native battery API enough for B1, or Settings-only `batterySaver` until a native signal exists?
- Q12: Confirm mobile should call shared `mixLevelFor` only inside `directorStep` (already) vs also pre-filter in `applyDirectorCommands`.

---

## 8. Tests (brief § Tests)

### Unit
- World from seed-shaped grove + region packs (profiles, zones, music, hush sha, beacons, landcover cells fixture)
- `applyDirectorCommands` with layers on (bed, oneshot surroundings, loop group, beacon)
- Settings kv ↔ `DirectorSettings`
- Landcover lookup fixture + lazy import guard

### GPX acceptance with fakes (extend beyond today's session-shell `gpxAcceptance.test.ts`)
Director/runtime-level harness (fake engine + packed session), not a phone:
1. Profile changes at an ambience zone edge
2. Music switches when a branch plays and at sunset / timeWindow change
3. Hush starts after interval; arrival/trigger cancels it
4. Speaker route drops wildlife / non-`speaker_safe` layers

### Device (Primary later — not this plan)
BUILD_PLAN M7 accept: real GPX walk, battery &lt; 12% / 60 min, memory &lt; 150 MB, landcover import in **release** build.

---

## 9. Implementation order (after plan approval)

1. Defaults (15 / 7) + PackedSession/region ingest fields needed by converter.
2. Lazy landcover loader + unit fixture (no release build in the code PR unless Claude asks).
3. `m7World` via `packToDirectorWorld` + cache; wire ExploringRuntime.
4. Unlock `applyDirectorCommands` for bed / music / beacon / surroundings oneshot; remove M6 command filter.
5. Settings Audio + director settings plumbing.
6. Mix health host (batterySaver / thermal as agreed).
7. GPX+fake acceptance tests for the four accept behaviours.
8. Bed path = B1 buffer discipline; B2 only if flagged in review.

Keep `pnpm --filter @intell/mobile lint && typecheck && test` green. Ask before any new dependency. No db reset / supabase / staging / keys / adb.

---

## 10. Open questions (summary for Claude)

1. World rebuild cache key / frequency?
2. Which region pack when several are installed?
3. TextDecoder polyfill now vs only after release repro?
4. Confirm on-disk landcover asset shape for the shared parser.
5. New `m7World` module vs flip `m6World`?
6. Teaser vs beacon gating confirmation.
7. Exact mixer knobs for Settings v1.
8. `chimeOn` default.
9. Approve B1 buffer beds / B2 streaming split?
10. Long-bed breadcrumb threshold?
11. Battery signal source for mix health in B1?
12. Shedding only inside `directorStep`?

---

## 11. Out of scope (reminders)

No product code in this plan PR. No `packages/shared` or `supabase/` edits. No phone/adb. No db reset. Local M7 kit: if Primary's machine lacks seed sound assets, report and ask Jordan — do not run `db:setup-local`.
