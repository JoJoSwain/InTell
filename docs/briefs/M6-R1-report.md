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

Narration was decoded at an explicit 24 kHz and played at the AudioContext rate (~48 kHz), so a 105.6 s asset ended in ~52.8 s. First pass (`43dd298`): stop passing 24 kHz; duration-mismatch guard.

## Decode-rate fix 2 (walk 11-28: ~9% fast)

AAC at 44.1 kHz decoded with **no** `sampleRate` kept 44.1 kHz; react-native-audio-api 1.0.1 plays at the context rate without resampling → 48000/44100 ≈ 1.088. Duration guard did not fire (buffer duration matched the pack). Fix: always pass `context.sampleRate` into `engine.load`; if `buffer.sampleRate !== context.sampleRate`, breadcrumb `decode-rate-mismatch`, invalidate, re-decode. Field check on `narrationEnded natural`: wall play time (excl. pauses + resume seek) vs remaining asset duration → `playback-rate-mismatch` when drift >3%.

## Open questions

None for R1 scope. Native focus machine unchanged; ownership lives in ExploringRuntime.

**R2:** paused; merge this tip into `b/m6-r2-location` after push + CI + SKIP_INSTALL build.
