# STORY-HISTORY-PLATFORM report (Lane A)

Branch: `a/story-history-platform` from `origin/master` @ `c30de11`.  
PR: [#86](https://github.com/JoJoSwain/InTell/pull/86) · head `ef01efb` · CI green (`check` + `db`).

## What changed

- **Primary character:** `fragment_characters.is_primary` + partial unique index; `fn_set_fragment_characters`; admin Primary radio; snapshot/pack `isPrimary`.
- **Publish warnings:** `NO_PRIMARY_CHARACTER`, `NO_FRAGMENT_CHARACTERS` in `fn_check_fragment_local`; `HISTORY_REVISION_DROPPED` via `fn_check_history_revision_dropped`, wired from pack build (prior live pack) and admin `runPublishCheck`.
- **Pack shape (approved changes):** `revisions[]` stays current-only; per-fragment `earlierRevisions[]` (newest earlier first; Corrections collapsed per Contingency epoch; retired kept; version `title` = fragment title at pack time, not `changeTeaser`); pack-level `historyAssets[]` separate from installer `assets[]`.
- **Region chronicles:** optional `historyFragmentIds` (primary + earlier Contingency history).
- **Shared:** `packages/shared/src/story/history.ts` helpers + tests; edge sync.
- **Docs:** DATA_MODEL, CHRONICLES_SPEC pointer, ADR 0015 pack-shape note.

## Device consumers of pack `revisions` (grep)

None read `earlierRevisions` / `historyAssets`. Story/install paths use `revisions[]` / `assets[]` only:

| Consumer | Path | Uses |
|---|---|---|
| `sessionWorld` | `apps/mobile/src/session/sessionWorld.ts` | `pack.revisions` → current revision |
| `homeModel` | `apps/mobile/src/map/homeModel.ts` | `pack.revisions` → map markers / change teaser |
| `buildModel` (Chronicles) | `apps/mobile/src/chronicles/buildModel.ts` | `g.revisions` → current only |
| `packToDirectorWorld` | `packages/shared/src/audio/packToDirectorWorld.ts` | `grove.revisions` versions |
| `syncDiff` / `manifestShas` | `packages/shared/src/packs/syncDiff.ts` | `pack.revisions` + `pack.assets` — **not** `historyAssets` / `earlierRevisions` |
| Mobile re-exports | `apps/mobile/src/packs/syncDiff.ts` | same shared installer set |

Confirmed: adding history fields cannot be selected by existing story-playing or installer code; old phones strip unknown keys.

## Pack-size (historyAssets bytes per grove)

Measured from local DB (earlier Contingency narration assets that would land in `historyAssets`, distinct sha):

| Grove | historyAssets bytes |
|---|---|
| Demo Home Grove (`…0010`, local name may differ) | **352 888** (2 assets) |
| Second demo grove (`…00c0`) | **0** |

Installer `assets[]` / `bytesTotal` unchanged by history (history is opt-in field; ADR 0012 set planner later).

## Out of scope

`apps/mobile/**` UI / downloads (Lane B).

## Commands

- `pnpm db:sync-edge-shared` / `pnpm db:check-edge-shared` — green
- `npx supabase migration up` — applied `20261203120000_story_history_platform.sql` (no db reset)
- `npx supabase test db supabase/tests/174_story_history_primary.test.sql` — 8/8 pass
- `pnpm --filter @intell/shared test` — 464 pass
- `pnpm --filter @intell/shared typecheck` / `pnpm --filter admin typecheck` — green
