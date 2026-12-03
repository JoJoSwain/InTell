# AUDIO-ANCHOR-1 report (Lane B)

**Branch:** `b/audio-anchor-1` from `origin/master` @ `d10fe60` (#86)  
**Context:** WALK-CHECK-HOME-GROVE-4 — Root chord crumb `anchor=none` before `startLoopGroup`.

## What changed

- `chordBarWhenSec` no longer falls back to `audioClockSec` when `musicLoopAnchorSec` is null.
- Target mix holds fragment chords until the music-loop bar clock is armed (stems decoded + lookahead).
- `director.test` `boot()` feeds `buffersReady` for cue stems so tests follow the production arm path.
- Regression in `walkHomeFixes2.test`: no `startChord` before buffers; after arm, chord `whenSec` ≥ loop whenSec.

## Commands

- `pnpm --filter @intell/shared test` — expect green
- `pnpm --filter @intell/shared typecheck` — green
