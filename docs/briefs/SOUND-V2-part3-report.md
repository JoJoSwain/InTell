# Lane B · SOUND-V2 Part 3 — report

## Summary
Bar clock, Day/Night breath on **loop-group + chord gains** (not the music bus), scheduled swells, accent sides, foundation turn wobble via shared `HeadingService`. Part 2 pack fields parsed as optional (`grove.music`, `panMode`/`panAmount`).

## Review fixes (pre-merge #75)

1. **Breath timing on the audio clock.** Fade-out also schedules old-group `stop(whenSec=+6s)` and new `startLoopGroup(whenSec=+8s, fadeInMs=6000)`. Window flip-back cancels the pending start and restores old group gain. FSM phases still tick for bookkeeping only. Test: pre-schedule asserts `whenSec = fadeAt+8` with no further ticks.
2. **`stopChord(whenSec)`.** Gain hold → ramp to silence → `source.stop(whenSec+fade)`; no `setTimeout`.
3. **Dedicated `swellGain`.** Music bus → swell GainNode (unity) → master. Swell automation only on that node; lift = `min(SWELL_LIFT_DB, duck)`. `cancelSwells` resets swell to unity and never cancels music-bus ducking.
4. **Damped wobble.** Shared `foundationWobblePanCurve` + Vitest; engine applies via `setValueCurveAtTime` from current pan.
5. **`courseDeg` reverted.** Location events pass `courseDeg: null` again. `HeadingService` drives wobble kicks directly (≥5°, ≤4/s, speaker / Reduce Motion gated). Heading never logged, stored, or sent.

### `courseDeg` consumers (unchanged roles)
| Path | Role |
|---|---|
| `packages/shared/.../directorTypes.ts` | State + location input field |
| `packages/shared/.../director.ts` | Stores location `courseDeg` only (no wobble) |
| `packages/shared/.../beacon.ts` | `beaconMix` relative pan (legacy; director no longer emits beacons) |
| `packages/shared/.../director.test.ts`, `directorWalk.test.ts` | Test inputs |
| `apps/mobile/.../ExploringRuntime.ts` | Always feeds `null` on location |
| `apps/mobile/.../persist.ts` (+ test) | Scrubs to `null` on disk |
| `apps/mobile/.../m7DirectorAcceptance.test.ts` | Test inputs |
| `apps/admin/.../simulate/harness.ts` | Simulator feeds `0` |
| Briefs `A5`/`A6` docs | Spec notes only |

## CI / tests (review fixes)
- Local: shared **406**, mobile **236**, admin harness green; lint/typecheck green
- PR **#75** CI green on `3727d86` (`check` + `db` + Vercel)
- Extra: admin `harness.test.ts` Day/Night assertion advances through breath (shared behavior change)

## Code vs spec
- Breath multiplies with the music bus (group/chord fades) so ducking/swell/Hush do not fight.
- Swells are AudioParam schedules on the swell node, not the ducking bus.
- Pixel FGS heading: not device-verified here (Secondary).

## § Phone test list
1. Fragment music enters on the beat with the texture.
2. A switch waits for the bar.
3. A swell lifts the music at its mark; cancel mid-narration leaves duck in place.
4. Accents alternate clearly L/R on headphones.
5. Turning the phone: foundation gentle sway that settles; speaker: no wobble.
6. Stay in grove across sunset: music fades out/in with night music; never during a story.

## Not done
Part 2 platform fields still empty in packs until Lane A fills them; without tempo, chords start immediately (Part 1). Do not merge until CI green on this push.
