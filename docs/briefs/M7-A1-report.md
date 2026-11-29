# Lane A · M7-A1 report

**Branch:** `a/m7-a1` · **Includes:** `docs/briefs/M7-platform-gaps.md`

## What shipped

1. **Local test sound kit** (`tools/audio-fixtures/`): wind/water/birds beds, 4-stem music, day/night motifs, beacon, accent — AAC @ 44.1 kHz via ffmpeg loudnorm; binaries committed under `m7-kit/` for CI-stable shas; `M7_KIT_REGENERATE=1` rebuilds. Seed/CI/local only — never hosted staging, never Replaceplace-labeled.
2. **Seed wiring** (`supabase/seed.sql` + `seed-media.json` + upload): forest layers, grove 4-stem cues, `grove_sound_cues`, synthetic landcover grid for wasatch-front.
3. **Shared:** `DEFAULT_DEPTH_BLOOM_TEXTURE_M` (=15) and `DEFAULT_HUSH_INTERVAL_MIN` (=7) on the **root**. `packToDirectorWorld` / `landcoverCellsAt` live on **`@intell/shared/landcover`** only (keeps `h3-js` off the phone root). `h3-js` pinned exact `4.5.0`. Guard test: root import graph must not reach `h3-js`.
4. **Admin Simulator:** `worldFromPacks` uses the shared converter via the landcover subpath.

## Lane B will consume

- Import `packToDirectorWorld` / `landcoverCellsAt` from **`@intell/shared/landcover`** (never the root)
- `DEFAULT_DEPTH_BLOOM_TEXTURE_M` from root (fix PackedSession default **10** → **15**)
- Flip `M6_LAYERS` / stop `isM6BlockedCommand` filtering once pack data is wired
- Seed/pack fields: forest ambience, 4-stem grove cues, motifs, beacon, landcover

### Hermes / h3-js

Root `@intell/shared` must not load `h3-js`. Use the landcover subpath only when needed; still polyfill TextDecoder (or RN-safe H3) before that import (uber/h3-js#203).

## Staging

**Nothing.** Kit and seed stay local/CI only.

## Local DB

No `db reset` / `db:setup-local` on this machine (Lane B R1). CI fresh DB proves seed. Ask Jordan before any local reset.

## Checks

- `pnpm --filter @intell/shared` lint/typecheck/test — green
- `pnpm --filter @intell/admin` lint/typecheck/test — green
- `pnpm db:seed-media-meta` (no regenerate) — stable vs committed kit
- pgTAP + pack-integration — rely on CI `db` job
