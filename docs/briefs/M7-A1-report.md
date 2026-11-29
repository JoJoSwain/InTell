# Lane A · M7-A1 report

**Branch:** `a/m7-a1` · **Includes:** `docs/briefs/M7-platform-gaps.md`

## What shipped

1. **Local test sound kit** (`tools/audio-fixtures/`): wind/water/birds beds, 4-stem music, day/night motifs, beacon, accent — AAC @ 44.1 kHz via ffmpeg loudnorm; binaries committed under `m7-kit/` for CI-stable shas; `M7_KIT_REGENERATE=1` rebuilds. Seed/CI/local only — never hosted staging, never Replaceplace-labeled.
2. **Seed wiring** (`supabase/seed.sql` + `seed-media.json` + upload): forest layers, grove 4-stem cues, `grove_sound_cues`, synthetic landcover grid for wasatch-front.
3. **Shared:** `packToDirectorWorld`, `landcoverCellsAt`, `DEFAULT_DEPTH_BLOOM_TEXTURE_M` (=15), `DEFAULT_HUSH_INTERVAL_MIN` (=7); `h3-js` on `@intell/shared`.
4. **Admin Simulator:** `worldFromPacks` uses the shared converter (hush sha, grove beacons, real `landcoverCells` when a grid is passed).

## Lane B will consume

- `packToDirectorWorld(grove, region, { landcoverGrid, listener })` instead of emptying M6 world
- `landcoverCellsAt` + downloaded region `landcover.gridSha` JSON
- `DEFAULT_DEPTH_BLOOM_TEXTURE_M` (fix PackedSession default **10** → **15**)
- Flip `M6_LAYERS` / stop `isM6BlockedCommand` filtering once pack data is wired
- Seed/pack fields: forest ambience, 4-stem grove cues, motifs, beacon, landcover

### Hermes / h3-js

`h3-js` is **not Hermes-safe out of the box** (Emscripten bundle constructs `TextDecoder("utf-16le")`; uber/h3-js#203). Lane B should polyfill TextDecoder before import (e.g. `fast-text-encoding`) or use an RN-safe H3 build. Admin (V8) is fine.

## Staging

**Nothing.** Kit and seed stay local/CI only.

## Local DB

No `db reset` / `db:setup-local` on this machine (Lane B R1). CI fresh DB proves seed. Ask Jordan before any local reset.

## Checks

- `pnpm --filter @intell/shared` lint/typecheck/test — green
- `pnpm --filter @intell/admin` lint/typecheck/test — green
- `pnpm db:seed-media-meta` (no regenerate) — stable vs committed kit
- pgTAP + pack-integration — rely on CI `db` job
