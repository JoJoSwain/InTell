# Lane B - Secondary · M6-R2 / R2b report

Branch `b/m6-r2-location` from `b/m6-r1-runtime` @ `f1773e9`, then merged `d85df7d` (decode at context.sampleRate), then `origin/master` after #43. No release builds for this PR.

## 3009d24 — R2 / R3 (director Day·Night)

1. **Director location:** on each accepted fix and on `windowChanged`, feed the director a `location` input (point, month, timeWindow, insideGrove, depthM). Coordinates stay in memory only; `directorJsonForDisk` still scrubs them.
2. **Decode-once:** coalesce concurrent `engine.load` of the same sha so prefetch + `playNarration` share one decode. After the `d85df7d` merge, coalesce still joins when both callers pass `context.sampleRate`.

## R2b — location audit + walk findings (11-27)

### Part 1 — location rules

1. `LocationService.ensureForegroundWatch` only calls `getForegroundPermissionsAsync` (never `requestForegroundPermissionsAsync`). HomeScreen explainer remains the only asker.
2. `ExploringRuntime` `startNow` / `reloadSettingsNow`: without foreground permission, `locationAvailable` is false (user switch still applies when granted). Re-read on app active through the serial queue.
3. `emitFix` drops fixes older than 30 s; breadcrumb `fix stale` at most once per 10 s, no coordinates.

### Part 2 — walk findings

4. **Stop inside a grove:** user `stop` gates auto-start for `currentGroveId` until a fix lands outside that grove’s boundary (`suppressStartInGroveIds` on the shared session machine). Scans still start. Admin simulator matches.
5. **Map / wrongTime copy:** when prerequisites are met but there is no version for the current window, show `playsByDay` / `playsAtNight` (from `ui/strings.ts`) instead of the authored “Requires …” teaser. Authored teaser stays for unmet prerequisites.

**Note:** item 4 required a `packages/shared` session change (Claude’s R2b brief). Lane B normally stops for shared; this brief scoped it here so the simulator stays aligned.

## Merge — `d85df7d` into this branch

Merge commit of `b/m6-r1-runtime` (decode at context.sampleRate, `decode-rate-mismatch` re-decode, `playback-rate-mismatch` field check). Conflict resolution kept R2 coalesce + R1 rate guards; coalesce now tracks inflight loads even when `sampleRate` is set.

## R4 (MOB-9) — single-flight pack sync

`syncContent` is single-flight: a caller while a sync is running joins the same promise and returns its result; breadcrumb `sync:join`. Covers every `runSync` / `syncNow` path (app start, AppState active, network reconnect, deep link, installGrove follow-up).

**Trailing re-run:** if anyone joins, run once more after the flight with the latest args (at most one queued). A mid-sync install deep link is never served by a stale index. Join → two fetches; no join → one.

## MOB-3 — audio-session import on iOS

`audio-session` uses `requireOptionalNativeModule` and only attempts the native load on Android. iOS (and Android without the binary) get a no-op session whose breadcrumbs report `not supported`. Import no longer throws when the native module is absent.

## Listening-pass follow-ups

1. **Level meter (`out=`):** rolling ~1.5 s RMS window; −100 dB only when the whole window is silent (pauses between phrases no longer snap the diag).
2. **Resume point:** last breath ≥2 s before the pause, never more than 12 s back (`resumePointMs` in shared). 15 s breath grid unit-tested. (Shared change — listening-pass brief.)
3. **MOB-7:** `init` wires session/AppState only; AudioContext starts on exploring session / first play and suspends when the session ends. Launch with no session leaves the context unstarted.

## R1 re-check fixes (after #43)

1. **Lock-screen Play:** `remote:play` after a listener pause uses the same `resumeNow` path as the overlay — remount at `resumePointMs` (2–12 s back).
2. **`playback-rate-mismatch`:** wall time is measured from the most recent `playNarration` mount only (vs `durationMs − startAtMs`), so interruption gaps no longer false-positive (A10).
3. **Remount before output:** `resumeNow` remounts while still paused, then `userPlay` (F2: `start` → remount → `narrationResumed`). Remote pause calls `userPlay`'s counterpart `userPause`. Old voice cancelled before master restore.

## Checks (PR)

| Command | Result |
|---|---|
| `pnpm --filter @intell/mobile lint` | Pass (existing spike require-imports warning) |
| `pnpm --filter @intell/mobile typecheck` | Pass |
| `pnpm --filter @intell/mobile test` | Pass — 34 suites, 162 tests |

## Tests (R2b + R4 + MOB-3 + listening-pass + re-check)

- First launch with permission undetermined → no `requestForegroundPermissionsAsync`
- 60 s-old fix never reaches the listener; `fix stale` breadcrumb
- Permission denied → scan plays physical; proximity / accessible do not
- Stop inside grove → no restart until leave + return (shared)
- Day-only unlocked fragment at night → map card is `Plays by day`, not “Requires …”
- Overlapping `syncContent` → join + trailing → two `fetchIndex`; no join → one
- Sync after the first finishes → second `fetchIndex`
- Native audio-session absent / iOS → resolve does not throw; breadcrumbs say `not supported`
- Rolling level meter holds through short pauses; −100 only when window is silent
- `resumePointMs` on 15 s grid: never >12 s back; skips breath &lt;2 s before pause
- Runtime start with no exploring session → `isContextStarted() === false`
- Remote pause at 30 s → remote play remounts in the 2–12 s window (`remount` → `userPlay`; no old-voice frames after resume)
- Interruption + remount mid-story → no `playback-rate-mismatch`; 9% fast still fires

## Not done

- No phone / release APK for this PR
