# Lane B · M6-R1 report

## What changed

- **Serial queue** on `ExploringRuntime`: every public method and engine callback goes through `serial()` / `…Now()`; `whenIdle()` for tests. `reloadSettings` is queued too.
- **`handlePlay` abandon guards** after each await; if focus was acquired and the session is no longer exploring, stop the audio session.
- **Director:** `directorSessionEffect` applies `[...story.commands, ...sessionEffect.commands]`; `onNarrationProgress` applies its commands.
- **Pause ownership** (in-memory only): listener (overlay, lock-screen remotes, becoming-noisy / `noisyPaused` / `userPaused`) vs system (focus loss). Listener-owned interruption-ended is deferred until resume so remount cannot start audio while paused.
- **Process singleton:** `getExploringRuntime()`; `ExploringProvider` never disposes on unmount. F1 still force-ends persisted `playing` on a real process restart and clears director narration so no orphan `playNarration`.
- **Tests 1–7** plus existing suites updated to `await whenIdle()` after engine-driven events.

## Review fixes

- **Optimistic pause:** `togglePause()` flips `overlay.paused` at tap time, then enqueues `pauseNow` / `resumeNow` with that intent (no overlay re-read).
- **Prefetch loads** in `applyDirectorCommands` no longer await decode; failures enqueue `reportAssetFailed` via `serial()`.
- **Coalesce** ticks and progress (one queued task each; latest value when run).
- **Provider:** clear `processStart` on start failure so the next mount retries (`engine.init` is idempotent).
- **`whenIdle()`** loops until `this.chain` stops changing.
- **Tests 8–12:** pause-during-load, never-resolving prefetch, late prefetch failure → `failedShas`, tick coalesce, rapid pause/resume/pause.

## Commands

```
pnpm --filter @intell/mobile lint      # pass (1 pre-existing warning)
pnpm --filter @intell/mobile typecheck # pass
pnpm --filter @intell/mobile test      # 137 passed
```

- PR: https://github.com/JoJoSwain/InTell/pull/43 — review-fix push: CI `check` + `db` green (earlier `db` pack-storage Object not found flake was F1 / Lane A).
- Release build (after review fixes): `SKIP_INSTALL=1 SKIP_PREBUILD=1` — ALL BUILD CHECKS PASSED; APK not installed.

## Not done

- Phone re-check (A2/A4/A6/A10/A11) — waiting until Jordan’s walk logs are saved and the phone is free.
- No `packages/shared` changes.
- Resume seek tuning stays at last breath point (listening pass).

## Decode-rate fix (walk: 2× / chipmunk)

Narration was decoded at an explicit 24 kHz and played at the AudioContext rate (~48 kHz), so a 105.6 s asset ended in ~52.8 s. Fix: never pass `sampleRate` into `engine.load` (playNarration + prefetch); `m6World.narrationDecodeHz` is 48_000 (document native rate only). After decode, if buffer duration drifts >2% from pack `durationMs`, breadcrumb `decode-duration-mismatch`, invalidate, and decode once more without a rate.

## Open questions

None for R1 scope. Native focus machine unchanged; ownership lives in ExploringRuntime.

**R2 note:** `b/m6-r2-location` was not present locally or on origin when this fix landed — nothing to WIP-commit or merge into.

**Decode-rate push:** `43dd298` — CI `check` + `db` green. APK (not installed): `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
