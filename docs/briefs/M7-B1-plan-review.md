# M7-B1 plan review (Claude, 2026-11-30)

**Verdict:** approved with the answers and corrections below. Implement in the plan's §9 order, on `b/m7-b1` (PR #59 becomes the implementation PR).

**Checkpoint:** after step 4 (layers unlocked in `applyDirectorCommands`, M6 filter removed), STOP and report for review before Settings and mix health.

## Correction (must fix)

- **C1. Narration decode rate.** §1 sets `engineCaps.narrationDecodeHz: 48_000`. Do not hard-code it. Pass the live `AudioContext.sampleRate`. M6 had two speed bugs from decode-rate assumptions: 24 kHz gave 2× speed, and the default rate gave 9% fast playback. The same rule applies to beds, stems, beacons and accents: decode everything at the context rate. Keep the `decode-rate-mismatch` and `playback-rate-mismatch` breadcrumbs working for the new layers.

## Answers

1. **World rebuild cache.** Rebuild the director world only when one of these changes: the grove, the region pack version, the time window, the director settings or the audio route. When only the listener's **H3 center cell** changes, recompute the 7 landcover cells and patch `landcoverCells`, with no full rebuild. Never rebuild per location tick.
2. **Which region.** Use the region pack whose id matches the current grove's `regionId`. If that pack isn't installed, run without region sound (grove music and narration only) and log a breadcrumb. Don't guess from centroids.
3. **TextDecoder.** Don't wait for a crash. Before the lazy `import()` of `@intell/shared/landcover`, check whether `new TextDecoder("utf-16le")` works. If it throws or `TextDecoder` is missing, install a tiny in-repo utf-16le shim, with no new dependency, and unit-test it. Lane B - Primary proves it on the phone during the walk.
4. **Landcover file format.** The grid asset is the JSON that `tools/landcover` writes: `{ h3Resolution, center, cells }`, where `cells` maps an H3 index to an NLCD code. It's compatible with the shared `LandcoverGrid` type; ignore `center`. Fetch it by `region.landcover.gridSha` through the content-addressed asset cache, and parse it with a small mobile zod schema. If the seeded asset doesn't match that shape, stop and report.
5. **Module.** Create a new `m7World.ts`. Delete `m6World.ts` and `isM6BlockedCommand` once their tests are migrated. Don't leave two worlds behind.
6. **Teasers vs beacons.** Confirmed. Locked teasers stay on the story bus and obey one voice at a time. Beacons are gated by the shared rules (headphones only) and by the Settings switch.
7. **Mixer knobs for v1.** Two sliders: **Music** and **Surroundings**, each from −24 dB to 0 dB (default 0). Narration (story) is fixed and never adjustable. `ui` and `moment` aren't exposed. Then three toggles: Hush, Chime, Beacons.
8. **`chimeOn`.** The default stays **false** (shared default; M6 decision: haptic on story start until a chime asset exists). Show the Chime toggle only when the region's `uiCues` include a chime asset.
9. **Beds.** Approved: B1 is the buffer path with decode-LRU discipline (one active bed, unload after the crossfade settles, no prefetching every profile). B2 streaming happens only if Lane B - Primary's 60-minute walk breaks the 150 MB budget.
10. **Long-bed breadcrumb.** Log it above **120 s**, matching the publish warning, so there is one threshold.
11. **Battery signal.** **No new native dependency in B1.** Wire whatever stress signal the director already reads, and leave `batterySaver` and `thermal` false. In the report, propose a battery signal (for example `expo-battery` low-power mode) for Jordan to approve later.
12. **Shedding.** Only inside `directorStep`. `applyDirectorCommands` applies what it's given.

## Also

- `beaconsEnabled` defaults to **true** (brief). A missing kv value means true.
- The 7-minute Hush interval (was 20) and the 15 m depth bloom (was 10) are intentional.
- Keep `pnpm --filter @intell/mobile lint && typecheck && test` green, and keep Lane A's `h3RootImport.guard.test.ts` green.
- At the end of B1 (not at the checkpoint), build a release APK with `SKIP_INSTALL=1` for Lane B - Primary's walk. Don't install it.
- Hard stops are unchanged: no db reset, supabase, staging, keys, adb or force-push. Ask before any new dependency.
