# SOUND-V2 Part 1 — Lane B report

## PR
https://github.com/JoJoSwain/InTell/pull/73 (`b/sound-v2`)

## Tests (local)
- `@intell/shared`: **389** passed
- `@intell/mobile`: **236** passed
- `@intell/admin`: typecheck green (Listening Simulator wired to chords for CI)

## Review fixes (pre-merge)
1. **Locked silent:** `packToDirectorWorld` / `m7World` mark fragments not in `unlockedFragmentIds` as `locked` (pack-physical included). ExploringRuntime passes unlocks on every world build; cache key includes unlock set; `reloadPacksNow` + re-feed location after `writeUnlocks` / `recordCompletion` so chords unlock mid-session.
2. **Version chord switch:** chord voice id is `chord:<fragmentId>:<sha8>` so Day/Night or revision sha changes emit stopChord + startChord at 4000 ms.
3. **Chordless eligibility:** only fragments with a resolvable sha (version → fragment → tier) compete; a deeper chordless circle cannot win and leave silence.

## Edge fade investigation
- **`musicEdgeGain` forced to 1:** unfinished A6 wiring (`4261941`) — not a workaround. Part 1 applies `cueResult.edgeGain`.
- **Pack / DB `edgeFadeM`:** music zones default **60**; grove foundation uses **15** (`GROVE_MUSIC_EDGE_FADE_M`). Explicit cue `edgeFadeM` overrides. No DB change in Part 1.

## Foundation keep-alive
Skipped Day/Night foundation keep-alive (per plan).

## §1.8 Phone test list
1. Walk toward a fragment: chord silent at circle edge (R), full at trigger (r).
2. Chord continues under narration, ducked on the music bus.
3. Two overlapping circles: deepest wins, ~4 s crossfade.
4. Heard fragment still has its chord.
5. Locked fragment: silent; after prereq completes, chord starts without restarting the session.
6. Day→Night with different version chords: ~4 s crossfade.
7. Music slider controls chords.

## Region locked cue
Runtime reads `uiCues.locked_cue` (next to `uiCues.hush_listen`). Part 2 writes that key.

## Not done (Part 2)
DB columns, admin Chord picker / grove Key, publish checks, loudness −27 LUFS, hide motif/resolve authoring, full Simulator beacons toggle removal.
