# STORY-LOGIC-1 report (Lane B)

**PR:** [#87](https://github.com/JoJoSwain/InTell/pull/87)  
**Head:** `98a2d3b`  
**Branch:** `b/story-logic-1`  
**Base:** `origin/master` @ `c30de11` (#83 Chronicles cards already on master; `buildChroniclesData` switched to sticky helper here)

## What changed

- Per-window first listen: `completedEpochForWindow`; marker/trigger/session use current Day/Night only; unlock/reveal chains still either window.
- Sticky reveal: device `MIGRATION_003` `reveals` table; shared `effectiveRevealedIds` / `revealsToWrite`; wired in map (`homeModel`), session, and `buildChroniclesData`.
- Upgrade backfill seeds `reveals` from unlocks ∪ live reveal on pack reload.
- Leaving-early transient overlay copy when paused or outside the circle.
- On-site only: `memberSatisfied` requires `onSite`; `insertCompletionIgnore` no-ops off-site.
- Tie-break test: Root > Branch > Leaf.
- Dev `resetGrove` / `deleteProgressForFragments` also clears `reveals`.
- ADR 0014 Accepted + ADR 0010 addendum; PRODUCT / AUDIO / CHRONICLES pointers. `seen_at` unchanged (card flip ≠ sticky reveal).

## Commands

- `pnpm --filter @intell/shared test` → 458 passed
- `pnpm --filter @intell/mobile test` → 279 passed
- `pnpm --filter @intell/shared typecheck` / `pnpm --filter @intell/mobile typecheck` → green  
- Root `pnpm lint` / `pnpm typecheck` fail locally only on `@intell/landcover-tool` (no Python) — unrelated.

## Not done

- ADR 0015 history UI
- Night versions for Home Grove
- Distinct “heard” beacon art
