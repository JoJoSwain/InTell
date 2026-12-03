# AUDIO-ANCHOR-1 report (Lane B)

**Branch:** `b/audio-anchor-1`  
**PR:** #88  
**Context:** WALK-CHECK-HOME-GROVE-4 — Root chord crumb `anchor=none` before `startLoopGroup`.

## CI cause (simulator)

Holding chords until `musicLoopAnchorSec` is armed made the admin harness never arm: it has no decode path and never sent `buffersReady`, so the chord rail stayed null and “chord choice and proximity gain” failed.

## What changed

### Shared (item 1 / a)

- Hold fragment chords until `musicLoopAnchorSec` is set; `chordBarWhenSec` never falls back to a fake `audioClockSec` clock.
- Stems-ready arm unchanged (`buffersReady` → `audioClockSec + MUSIC_LOOP_START_LOOKAHEAD_S`).
- **Timeout fallback:** `CHORD_HOLD_TIMEOUT_S = 2`. While a playable chord is held with no anchor, after ~2 s arm with the same music-start formula (never raw play-now). Record `lastChordHoldWaitedMs` / `lastAnchorArmedAtSec` / `lastAnchorStemsReadyMs` for host crumbs.

### Admin simulator (item 1 / b + C)

- Harness dispatches `buffersReady` for current-cue stems after location (instant “stems ready”).
- `skipBuffersReady` patch for timeout-arm tests.
- Demo harness world uses `tempoBpm: 66` / `meterBeats: 4` for bar quantization.
- Admin `applyDirectorCommands` + `WebAudioEngine` pass `whenSec` on `startLoopGroup` / `startChord`.

### B — `stemClockOffsetMs` always 0.0

After `onMusicLoopStarted` rebinds `musicLoopAnchorSec` to the loop’s `startedAtSec`, `anchorSec === startedAtContextTime` → delta is **~0 by construction**. RNAA has no BufferSource playhead API beyond context time. The crumb is a **consistency check**, not a drift meter. No fake correction. Comment on `RNAudioApiEngine.stemClockOffsetMs` + a shared tautology unit test.

### C — layer → schedule → clock

| Layer | Schedule | Clock |
|---|---|---|
| Foundation + texture (`startLoopGroup`) | `whenSec` = armed anchor (or breath restart) | `AudioContext` |
| Fragment chord (`startChord`) | next bar on anchor (held until armed) | same |
| Accents | optional `whenSec` | same |
| Beds / narration | immediate | same context, **not** bar-locked |

### D — crumbs

- `layer start <music|chord> id=… whenSec=… ctxNow=… anchor=… barPhase=…`
- `anchor armed at=… stemsReadyMs=…`
- `chord held until anchor waitedMs=…` (timeout or non-zero hold)
- Existing `chord start … phase=… anchor=…` kept.

**Toolkit proof:** `local/walk-log-toolkit/audio-anchor-1-sim-slice.txt` → `checks.mjs` → `chord_anchor` PASS, `layer_bar_phase` PASS (gitignored under `local/`).

### F — CLICK-CHECK

**Deferred** (describe only): a `__DEV__` / `intell://dev/audio-click-check` mode that, on each map tap near a fragment, forces a director tick, logs the three crumb lines, and asserts `|barPhase|≤0.01` on screen. Follow-up for Primary/Secondary; existing audio diagnostics page can host it later.

## Tests

1. Shared: no `startChord` before arm; after `buffersReady`, chord on bar (`walkHomeFixes2`).
2. Shared: timeout arm after ≥2 s without `buffersReady`; `lastChordHoldWaitedMs` ≥ 2000; chord on bar.
3. Shared: stemClockOffset tautology when anchor === startedAt.
4. Admin harness: chord proximity still passes.
5. Admin harness: fresh tick arms anchor; `startChord.whenSec` on bar.
6. Toolkit simulated slice: `chord_anchor` + `layer_bar_phase` PASS.

## Commands

- `pnpm --filter @intell/shared test` — green
- `pnpm --filter @intell/admin test -- harness` — green
- `pnpm --filter @intell/mobile test` / typecheck / lint — as run below
- `node local/walk-log-toolkit/checks.mjs local/walk-log-toolkit/audio-anchor-1-sim-slice.txt` — chord_anchor + layer_bar_phase PASS

## Out of scope

- HomeScreen / unlock-reveal / homeModel / story progress (#87).
- Bed/narration bar locking.
- Fake stem-clock correction.
- CLICK-CHECK UI.
