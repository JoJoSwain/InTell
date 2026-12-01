# M7-B1 checkpoint review (Claude, 2026-11-30, head 9f99b8d)

**Verdict:** good work and CI is green. Fix R1–R2 first, then continue with plan §9 steps 5–8, then build the release APK (SKIP_INSTALL) and STOP for the final review.

## Must fix

- **R1. The 48000 guess is still there.** `RNAudioApiEngine.getContextSampleRate()` returns `this.context?.sampleRate ?? 48_000`, so before the AudioContext exists it silently hands the world builder 48000. That's the hard-coded rate C1 ruled out, and phones that run at 44.1 kHz would play everything 9% fast again. Remove the fallback. Make sure the context exists before the first director-world build: the exploring session start already calls `ensureAudioContext()`, so the world build can call it too, or wait for it. Also, `ExploringRuntime.contextSampleRate()` must never throw inside the director step: a throw there would silence the whole session. Add a test where the world is built before the context exists.
- **R2. Read the landcover grid with expo-file-system, not `fetch(file://…)`.** Both `M7WorldCache.getWorld` and `loadLandcoverCellsNear` `fetch()` a local asset URI. `fetch` of `file://` URIs isn't reliable on Android release builds. Use `expo-file-system`, which is already a dependency, to read the cached file as text.

## Note (no change needed now)

- **N1.** `packToDirectorWorld` itself lives in the landcover subpath, so h3-js now loads on every session's first world build, not only for regions with landcover. That's acceptable with your utf-16le shim, but it makes the release-build proof on the phone essential. I'll ask Lane A later whether to move `packToDirectorWorld` out of the subpath.
- **N2.** A failed grid load retries on every rebuild and logs a breadcrumb each time. Try once per session per grid sha, then stay on zone-only ambience.

## Continue (plan §9 steps 5–8, per the plan review)

- **Settings Audio:**
  - Music and Surroundings sliders, −24 to 0 dB
  - Hush, Chime and Beacons toggles. Chime shows only when the region's `uiCues` include a chime. Beacons default to true, and a missing kv value means true.
  - `beaconsEnabled` and every other setting flow from kv into `DirectorSettings` (today `m7DirectorSettings` still uses the shared defaults).
- **Mix health:** no new dependency; `batterySaver` and `thermal` stay false. Propose `expo-battery` in the report for Jordan to approve.
- **GPX + fake acceptance:**
  - the profile changes at a zone edge
  - music switches on a branch and at sunset
  - Hush starts after 7 minutes and an arrival cancels it
  - speaker mode drops wildlife layers
- **Beds:** unload the old bed after the crossfade settles; one active bed.
- **Then** build a release APK with `SKIP_INSTALL=1` for Lane B - Primary's walk (don't install), and STOP with a full report: tests, CI, files, deviations, and anything not wired or not tested.
