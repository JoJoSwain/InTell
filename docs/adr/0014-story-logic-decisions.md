# ADR 0014: Story logic decisions (sticky reveal, Day/Night first listen)

**Status:** Accepted, 2026-12-02 (Jordan)  
**Amends:** ADR 0010 (reveal persistence); PRODUCT_SPEC / AUDIO_SPEC first-listen wording; CHRONICLES_SPEC reveal vs locked teasers.  
**Related:** ADR 0004 / 0005 (in situ first listen, Day/Night); ADR 0015 (history UI — out of scope here).

## Context

Jordan’s 2 Dec logic review (`local/logic-review/STORY-LOGIC-EXPLAINED.md`) found several listener-visible gaps: finishing Day blocked Night first listen; Contingency on a parent could hide children the map had already shown; unlock math ignored `on_site`; leaving early gave no credit and no copy. This ADR records the product decisions and the device behaviour that follows.

## Decisions

1. **Day/Night first listen.** Auto-play and “playable now” are **per (fragment, time window)** for the current Contingency epoch. Completing Day on site does not satisfy Night (and the reverse). Unlock / reveal **chains** still treat either window as satisfying a prerequisite.
2. **Sticky reveal.** Once a fragment has been revealed on the device, it stays revealed across Contingencies. Device SQLite stores `reveals (fragment_id, revealed_at)` (mirror of `unlocks`). Effective reveal = stored ∪ unlocked ∪ live ADR 0010 `isRevealed`. Rows are never deleted except by explicit **dev** `resetGrove`.
3. **Reveal ≠ unlock on AND chains.** Keep ADR 0010: any prerequisite reveals; all groups unlock. Author teasers for revealed-but-locked stops should hint that another path is still closed.
4. **Leaving early.** Natural end only credits completion. Playing overlay shows transient copy (“Leaving early won’t open what comes next”) while paused or outside the fragment circle; dismiss on resume / re-enter / end.
5. **Met characters.** Completing an introducing story **on site** earns the card; rows stay sticky (primary key). Contingency / unfinished grove does not clear them. `seen_at` (ADR 0011) is separate from sticky reveal.
6. **On-site only.** Unlock / reveal satisfaction requires `onSite: true`. Device writers reject off-site story completion inserts (no-op). Session already emits on-site completions only.
7. **Tie-break.** Unchanged: Root > Branch > Leaf > nearer > id (`chooseTrigger`).

### Home Grove notes (intentional test content)

- Home Grove narrations are **Day-only** — at night beacons fade; no Night first listen until versions exist.
- **Branch A** is a side path that never gates the leaves (leaves require Branch B only).

## Consequences

- Shared: `completedEpochForWindow`, `effectiveRevealedIds` / `revealsToWrite`, `memberSatisfied` requires on-site.
- Mobile: `MIGRATION_003` `reveals`; map / session / `buildChroniclesData` share `effectiveRevealedIds`; `resetGrove` clears reveals with completions / unlocks / progress.
- Docs: ADR 0010 addendum; PRODUCT / AUDIO first listen per window; CHRONICLES teaser craft line.

## Not chosen

One first listen per Contingency across both windows; hide-on-Contingency for reveal; credit after N% leave-early; ADR 0015 history UI (separate).
