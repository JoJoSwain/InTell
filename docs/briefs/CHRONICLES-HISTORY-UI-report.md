# Lane A · CHRONICLES-HISTORY-UI — report

**Branch:** `a/chronicles-history-ui` from `origin/master` @ `a2ebdf5`+  
**PR:** [#90](https://github.com/JoJoSwain/InTell/pull/90) · head `b20fe51` · CI green (`check` + `db`)

## What changed

### Shared
- `historyUnlockedForFragment` (+ tests) — prior Contingency × Day/Night unlock from completions.
- Re-exported from `@intell/shared`.

### Chronicles UI
- `PriorTellingRow` / `buildPriorTellings` — one row per prior Contingency × Day/Night; title only; sun/moon a11y; download indicator separate from time glyph.
- `PriorTellingsRows` on primary FullCard under heading **Prior Tellings**; 44pt taps; play via existing `playChroniclesMoment` / `loadAtContextRate` (no `apps/mobile/src/audio/**` edits).
- Section refreshes on `progressVersion`.
- Strings in `ui/strings.ts`; all epochs; no analytics events.

### History assets
- `historyAssets.ts` — `ensureHistoryAsset`, Wi‑Fi prefetch ≤5MB/grove (`prefetchUnlockedHistoryForGroves`), cellular kv `ask|off|always` (no Settings UI this milestone).
- Sync keep via `historyPinShasFromInstalledPacks` (pin helper in `priorTellings` to avoid circular imports); historyAssets stay out of the installer set.
- ExploringRuntime triggers prefetch after pack load.

### Edge
- Synced `from-shared/history.ts` + new `contingency.ts`; Deno imports use `./contingency.ts`.
- `tools/sync-edge-shared.mjs` / `check-edge-shared.mjs` updated.

## Not done / out of scope
- No Settings UI for cellular preference (kv only).
- No `db reset` / `db:setup-local` / `supabase stop`.
- On-phone Demo Home Grove Prior Tellings walk-check is for Jordan.
- Did not touch `apps/mobile/src/audio/**`.

## Commands
- `pnpm lint && pnpm typecheck && pnpm test` — green locally (pre-push)
- `pnpm db:sync-edge-shared` / `pnpm db:check-edge-shared` — green
- CI on `b20fe51`: `check` pass, `db` pass, Vercel pass
