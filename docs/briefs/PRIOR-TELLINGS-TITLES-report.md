# Lane A - Back End · PRIOR-TELLINGS-TITLES — report

**Branch:** `a/prior-tellings-titles` from `origin/master` @ `a3a6d24`  
**PR:** [#92](https://github.com/JoJoSwain/InTell/pull/92) · head `2069a17` · CI green (`check` + `db`)

## What changed

### Database
- Migration `20261203190000_prior_tellings_titles.sql`: `fragment_revisions.telling_title` (nullable text, trimmed 1–60 when set); immutability allowlist so authenticated may change only `telling_title` + `updated_at` on published rows.
- pgTAP `175_prior_tellings_titles.test.sql` (6). Applied with `npx supabase migration up` only (no reset).

### Admin
- Original (rev 1): optional Telling title + helper.
- Later Contingency: required Telling title; Correction never stores one (null).
- First Contingency when original untitled: also requires “Earlier telling title”; both saved in one create action.
- Published Contingency/original: label-only `updateTellingTitle` (no new revision). List/detail read title from the epoch-start Contingency.

### Packs / shared
- Optional `tellingTitle` + `publishedAt` on `earlierRevisions[]` (from Contingency row + `releases.published_at`).
- `buildGrovePack` + edge sync; old packs still parse.

### Phone (#90 files)
- Label = `tellingTitle` else version/fragment title; never revision numbers.
- Month-year groups via locale `Intl`; null `publishedAt` → last unheaded group.

### Docs
- ADR 0015 “Telling titles and grouping”; DATA_MODEL column + pack note.
- Writers’ guide not in repo (Lane C / docs PR follow-up).

## Commands
- `pnpm db:sync-edge-shared` / `check-edge-shared` — green
- `npx supabase migration up` — applied
- `npx supabase test db …175…` — 6/6
- Targeted unit tests — green; `pnpm typecheck` + `pnpm test` — green
- Local `pnpm lint` mobile still reports pre-existing unresolved-module noise (not from this branch)

## Follow-ups
- HISTORY_LARGE (Lane C design)
- Writers’ guide docs PR
- On-phone Prior Tellings after a Contingency pack republish
