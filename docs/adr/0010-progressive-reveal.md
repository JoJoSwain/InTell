# ADR 0010: Progressive reveal of groves on the map

**Status:** Accepted, 2026-12-02 (Jordan)
**Amends:** ADR 0006 (grove boundaries on the map), ADR 0007 (map beacons), AUDIO_SPEC §5 (locked cue), CHRONICLES_SPEC (highlights before heard).

## Context
On the first home grove walk Jordan asked for the map to follow the story chain, like a world map that is clouded until explored. The story is told in order; the map should be discovered in the same order. The audio engine (ADRs 0008, 0009) should not change.

## Decision
1. **What the map shows.** A fragment is **revealed** when at least one of its prerequisite stories has been **completed** (heard to the end). Roots (no prerequisites) are revealed from the start. Unrevealed fragments are not drawn: no marker, no label, no part of the boundary.
2. **The boundary grows.** A grove's drawn outline is the union of the circles of its revealed fragments only (same geometry as ADR 0006). Before any visit the listener sees each grove's Root and its part of the boundary, and nothing else.
3. **Revealed vs unlocked.** Revealed = any prerequisite completed. Unlocked = all prerequisites completed (unchanged). A revealed-but-locked fragment shows with the locked marker. In simple chains (one parent) reveal and unlock happen together.
4. **Completed means heard to the end.** Starting, stopping or skipping a story reveals nothing.
5. **Day and Night.** A revealed fragment with no story for the current window shows faded (35%), as today. Reveal never depends on the clock.
6. **Cross-grove prerequisites.** Same rule: hidden until a prerequisite in the other grove is completed.
7. **Audio is unchanged, with one rule.** Foundation, texture, environment and the grove's depth and edge behaviour cover the whole grove, revealed or not ("you hear more of the world than you can see"). Locked fragments' music and stories stay silent (unchanged). **The locked line plays only for revealed-but-locked fragments;** unrevealed fragments are completely silent.
8. **Chronicles.** Cards show highlights only for revealed fragments; the rest appear as "?" placeholders. Applies when Chronicles is built.

### Addendum (WALK-HOME-FIXES-2, 2026-12-02)
9. **Music / session containment ≠ map outline.** The map still draws the union of **revealed** fragment circles only (decisions 1–2). Music cues and exploring containment use the **convex hull of all pack fragment buffer circles** (computed on device once per pack version; not stored in the pack). A 15 s grace outside that hull postpones the music fade-out (~6 s). Re-entering during grace cancels the fade with no audible change. Overlapping-grove hysteresis still applies against this hull.

### Addendum (STORY-LOGIC-1 / ADR 0014, 2026-12-02)
10. **Sticky reveal.** Once revealed on a device, a fragment stays revealed across Contingencies. Live derivation (decisions 1–3) still runs; the device also stores sticky `reveals` rows. Effective reveal = stored ∪ unlocked ∪ live. See ADR 0014.

## Consequences
- Map code (Lane B): reveal via shared `effectiveRevealedIds` (stored + live); markers and boundary drawn from revealed fragments; the locked-cue trigger checks revealed.
- Device schema: sticky `reveals` table (ADR 0014). Music hull is derived on device from fragment points already in the pack.
- Docs: PRODUCT_SPEC map section, AUDIO_SPEC §5 locked cue, CHRONICLES_SPEC highlights, ADR 0014, ADR README row.

## Not chosen
Showing the whole grove outline fogged; a locked line for hidden fragments; revealing on story start; hiding faded Day/Night fragments; Chronicles showing unrevealed highlights.
