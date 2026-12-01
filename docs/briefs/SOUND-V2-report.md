# SOUND-V2 Part 1 — Lane B report

## PR
https://github.com/JoJoSwain/InTell/pull/73 (`b/sound-v2`)

## Tests (local)
- `@intell/shared`: **384** passed
- `@intell/mobile`: **235** passed
- `@intell/admin`: **72** passed (Listening Simulator wired to chords for CI)

## Edge fade investigation
- **`musicEdgeGain` forced to 1:** introduced in A6 director land (`4261941`, 2026-11-24) as unfinished wiring — `cueResult.edgeGain` was computed but never stored/applied; state stayed at the initial `1`. Not a workaround for a known bug; no special case to preserve.
- Part 1 now assigns `next.musicEdgeGain = cueResult.edgeGain` and multiplies the foundation stem by it.
- **Pack / DB `edgeFadeM`:** music cues carry an explicit `edgeFadeM` from Postgres (`music_zones.edge_fade_m`, default **60** on create; ambience zones default **40**). Pack schemas already include `edgeFadeM`. Grove-boundary foundation uses `GROVE_MUSIC_EDGE_FADE_M` (**15**) when the cue has no fade of its own. Explicit zone `edgeFadeM` still overrides the new 15 m default. **No DB change in Part 1.**

## Foundation keep-alive
Skipped Day/Night foundation keep-alive (per plan).

## §1.8 Phone test list
1. Walk toward a fragment: chord silent at its circle’s edge (R), full at the trigger (r).
2. Chord continues under narration and is ducked with the music bus.
3. Two overlapping circles: deepest-in wins; switching crossfades ~4 s.
4. A heard fragment still has its chord.
5. Locked fragment: silent (no chord).
6. Music slider controls chord level (music bus).

## Region locked cue
Runtime reads `uiCues.locked_cue` (next to `uiCues.hush_listen`). Part 2 writes that key.

## Not done (Part 2)
DB columns, admin Chord picker / grove Key, publish checks, loudness −27 LUFS, hide motif/resolve authoring, full Simulator beacons toggle removal.
