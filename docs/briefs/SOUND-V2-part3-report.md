# Lane B · SOUND-V2 Part 3 — report

## Summary
Bar clock, Day/Night breath on **loop-group + chord gains** (not the music bus), scheduled swells, accent sides, foundation turn wobble via shared `HeadingService`. Part 2 pack fields parsed as optional (`grove.music`, `panMode`/`panAmount`).

## CI / tests (local)
- `@intell/shared` test **402**, typecheck green
- `@intell/mobile` test **236**, typecheck green
- `@intell/admin` typecheck green
- edge-shared `packs.ts` synced

## Code vs spec
- Breath multiplies with the music bus (group/chord fades) so ducking/swell/Hush do not fight — matches approval #2 (AUDIO_SPEC says “all music fades”; implementation is voice/group level, not bus).
- Swells are AudioParam schedules on narration start/resume, not per-tick `buildTargetMix`.
- Pixel FGS heading: not device-verified here (Secondary); see finding below.

## FGS / heading finding
Exploring location FGS is **GPS-only**. `HeadingService` uses one `watchHeadingAsync` (refcount) and **stops when AppState ≠ active**, same as M5f-B compass. Heading is never logged, stored, or sent. Confirm on Pixel whether any OEM keeps compass samples alive under the location FGS alone.

## § Phone test list
1. Fragment music enters on the beat with the texture.
2. A switch waits for the bar.
3. A swell lifts the music at its mark.
4. Accents alternate clearly L/R on headphones.
5. Turning the phone: foundation gentle sway that settles; speaker: no wobble.
6. Stay in grove across sunset: music fades out/in with night music; never during a story.

## Not done
Part 2 platform fields still empty in packs until Lane A fills them; without tempo, chords start immediately (Part 1).
