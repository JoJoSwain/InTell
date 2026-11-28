# Lane B - Secondary · M6-R2 / R2b report

Branch `b/m6-r2-location` from `b/m6-r1-runtime` @ `f1773e9`. No release builds. No PR until #43 merges.

## 3009d24 — R2 / R3 (director Day·Night)

1. **Director location:** on each accepted fix and on `windowChanged`, feed the director a `location` input (point, month, timeWindow, insideGrove, depthM). Coordinates stay in memory only; `directorJsonForDisk` still scrubs them.
2. **Decode-once:** coalesce concurrent `engine.load` of the same sha so prefetch + `playNarration` share one decode.

## R2b — location audit + walk findings (11-27)

### Part 1 — location rules

1. `LocationService.ensureForegroundWatch` only calls `getForegroundPermissionsAsync` (never `requestForegroundPermissionsAsync`). HomeScreen explainer remains the only asker.
2. `ExploringRuntime` `startNow` / `reloadSettingsNow`: without foreground permission, `locationAvailable` is false (user switch still applies when granted). Re-read on app active through the serial queue.
3. `emitFix` drops fixes older than 30 s; breadcrumb `fix stale` at most once per 10 s, no coordinates.

### Part 2 — walk findings

4. **Stop inside a grove:** user `stop` gates auto-start for `currentGroveId` until a fix lands outside that grove’s boundary (`suppressStartInGroveIds` on the shared session machine). Scans still start. Admin simulator matches.
5. **Map / wrongTime copy:** when prerequisites are met but there is no version for the current window, show `playsByDay` / `playsAtNight` (from `ui/strings.ts`) instead of the authored “Requires …” teaser. Authored teaser stays for unmet prerequisites.

**Note:** item 4 required a `packages/shared` session change (Claude’s R2b brief). Lane B normally stops for shared; this brief scoped it here so the simulator stays aligned.

## Checks

| Command | Result |
|---|---|
| `pnpm --filter @intell/shared test` | Pass — 348 tests |
| `pnpm --filter @intell/mobile lint` | Pass (existing spike require-imports warning) |
| `pnpm --filter @intell/mobile typecheck` | Pass |
| `pnpm --filter @intell/mobile test` | Pass — 31 suites, 146 tests |

## Tests (R2b)

- First launch with permission undetermined → no `requestForegroundPermissionsAsync`
- 60 s-old fix never reaches the listener; `fix stale` breadcrumb
- Permission denied → scan plays physical; proximity / accessible do not
- Stop inside grove → no restart until leave + return (shared)
- Day-only unlocked fragment at night → map card is `Plays by day`, not “Requires …”

## Not done

- No phone / release APK
- No PR (wait for #43)
