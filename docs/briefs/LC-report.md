# LC — Landcover NLCD → H3 grid builder (report)

**Lane A · Platform.** Branch `a/landcover`. Includes plan commit from `a/landcover-plan`.

## What changed

- **`tools/landcover`**: real Python CLI (`intell-landcover` / `python -m intell_landcover`). Annual NLCD GeoTIFF → H3 JSON in the `LandcoverUpload` contract; samples in the raster CRS (EPSG:5070); majority of pixel centres in the hex, tie → centre pixel; omits no-data; clips by `regions.bounds` intersection; refuses bounds outside the raster; writes `./out/{slug}-{sha}.json` (no `--upload`, no service key).
- **README**: USGS/MRLC citation + staff steps (download → bounds → run → admin upload → rebuild pack).
- **Seed**: placeholder ambience profiles `forest` / `scrub` / `grass` / `field` (ids `…e2`–`…e5`) with NLCD class mappings 41–43, 51–52, 71–74, 81–82; 12 and 31 left unmapped; removed the `.bin` `landcover_grids` placeholder so packs stay `landcover: null` until a real upload.
- **Admin**: storage upload `upsert: false`; `registerLandcoverGrid` requires sha, always bumps version, refuses re-registering the same sha.
- **CI**: `setup-python` 3.12 + pinned rasterio/h3/numpy/pyproj/shapely/pytest; landcover pytest in the `check` job.

## Migration

**None.** Schema already had `landcover_grids.sha` (A5-P2b).

## Commands

- Local DB was reset (`pnpm db:setup-local`) to pick up seed profile/class changes.
- `pnpm --filter @intell/landcover-tool test` — 4 passed
- `pnpm test` — green (includes landcover pytest via turbo)
- Lane A packages lint/typecheck green; local `@intell/mobile` lint/typecheck failures are pre-existing unresolved native modules on this Windows lane checkout (unchanged by this PR — CI is authority)
- `pnpm exec supabase test db` — 44 files / 247 tests PASS
- `packs.integration.test.ts` — 27 passed (landcover upsert fix for no seed grid row)
- Embark happy-path needs `functions serve --env-file` with Routes stub (CI); not required for landcover

## Staging needs

1. Staff machine: Python 3.11+, `cd tools/landcover && python -m pip install -e ".[dev]"`.
2. Download latest Annual NLCD CONUS land-cover GeoTIFF (keep off the repo).
3. Export region bounds GeoJSON from Admin → Regions.
4. Run the CLI; upload JSON at Admin → Sound → Landcover with source like `Annual NLCD 2024 CONUS`.
5. Rebuild / publish the region pack so `public-media/landcover/{sha}.json` is copied and the pack carries `gridSha`.
6. No new env secrets. No edge-function deploy for this milestone.
7. Hosted DB: re-seed or manually insert the new `ambience_profiles` + `landcover_classes` rows if staging was seeded before this PR (or reset staging seed).

## Open

- Real Farmington grid still staff-run once NLCD is on a staff machine (not in CI).
- M7 adds ambience audio assets for the placeholder profiles.
