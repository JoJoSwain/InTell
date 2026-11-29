# LC — Landcover grid builder (NLCD → H3)

**Lane A · Platform.** Plan only. Closes the audit SHR item: `tools/landcover` is still the M0 stub (README + empty package), while the region pack, admin upload path, and M7 surroundings already expect a real grid.

Sources: stub `tools/landcover/`; [`buildRegionPack.ts`](../../supabase/functions/_shared/buildRegionPack.ts); [`RegionPack.landcover`](../../packages/shared/src/schemas/packs.ts); [`LandcoverUpload`](../../apps/admin/src/components/sound/landcover-upload.tsx); DATA_MODEL §5 / §12.2; AUDIO_SPEC §3.1; TECH_SPEC tools row; BUILD_PLAN M4 + M7; A5-P2b report (JSON upload landed; binary builder deferred); M4a ambience landcover fallback; seed `landcover_classes` / `landcover_grids`.

No ADRs mention landcover. No M7 brief exists yet — M7 scope is BUILD_PLAN only.

---

## Preconditions

- Work on `a/landcover-plan` from `origin/master` (this plan commit only).
- Implementation is a **later** brief after Claude reviews this plan.
- Keep the local Supabase stack running; ask Jordan before any db reset.
- Leave untracked `docs/briefs/A9-sentry-scrubbing.md` alone.
- Do not invent pack schema changes unless an open question below forces them.

---

## Current state (what already exists)

| Piece | Status |
|---|---|
| `tools/landcover/` | M0 stub: README + `@intell/landcover-tool` no-op scripts. README still says `pyproject.toml` is reserved; that file is not present. |
| `landcover_grids` / `landcover_classes` | In schema. One grid row per region. Classes map NLCD `code` → `ambience_profiles`. Optional `sha` (A5 P2b). |
| Admin `/sound/landcover` | JSON upload + H3 overlay preview; writes `staging-audio/landcover/{slug}/{sha}.json` and upserts `landcover_grids`. |
| `buildRegionPack` | Reads `landcover_grids` for the region; if `sha` is a 64-hex digest, copies the file to `public-media/landcover/{sha}.{ext}` and emits `landcover: { gridSha, h3Resolution, classes }`. Otherwise `landcover: null`. |
| `RegionPack` zod | `landcover` nullable; when present requires `gridSha`, `h3Resolution`, `classes[{ code, profileSlug }]`. **Does not embed the cell map** — phones fetch the grid file by sha. |
| Seed | Placeholder grid path `public-media/landcover/wasatch-front/0.bin` with **no** sha → packs stay `landcover: null` until a real upload. Classes: 11, 21, 22, 90, 95 → marsh/urban. |
| M4a / director | Caller passes seven class codes (`landcoverCells`) + `classToProfile`; shared `landcoverClass` does majority-of-neighbors. M7 wires that to a real on-device grid lookup. |

---

## 1. Input (NLCD product, licence, clip)

### Product and year

**Proposed: NLCD 2021 Land Cover — Conterminous United States (CONUS), 30 m thematic land-cover raster** from the USGS / MRLC release *National Land Cover Database (NLCD) 2021 Products* (ScienceBase doi:[10.5066/P9JZ7AO3](https://doi.org/10.5066/P9JZ7AO3); Dewitz, 2023).

- Use the **land cover** band (Anderson Level II class codes 11–95), not impervious %, canopy, or change index.
- Staff download the CONUS GeoTIFF (or a state/quad tile that covers the region) once; the tool does not scrape MRLC at runtime.
- **Alaska / Hawaii / PR:** out of scope for v1 (CONUS-only product). Open question if a first non-CONUS grove is scheduled before a later NLCD release.

### Licence

USGS marks the NLCD 2021 products **CC0 1.0 Universal** (public domain). No copyright restriction on use, redistribution, or derived products. Cite the data release in the tool README and in `landcover_grids.source` (e.g. `NLCD 2021 CONUS (doi:10.5066/P9JZ7AO3)`). Do not ship the full CONUS raster in the repo — only per-region derived grids under staging / public-media.

The stub README already says: do not upload real NLCD derivatives without a licence path and region bounds review. Licence path is clear (CC0); **bounds review** remains a staff gate before publish.

### Clip

Clip to **`regions.bounds`** (geography Polygon, required since PX). Algorithm:

1. Load the NLCD GeoTIFF; reproject / window-read to the region’s WGS84 envelope (small pad optional, e.g. one H3 cell width, so edge cells have raster coverage).
2. Enumerate H3 cells at the chosen resolution that **intersect** `regions.bounds` (prefer intersection over centroid-in-polygon so thin corridors are not dropped).
3. For each cell, sample the NLCD class (majority of raster pixels whose centers fall in the cell; if none, leave the cell out or mark null — see open questions).
4. Emit only cells inside the clip; never the full CONUS grid.

Admin already requires bounds; the CLI should refuse to run without a non-null bounds polygon for the target `region_id` / GeoJSON.

---

## 2. H3 resolution and pack size

**Keep resolution 9** (already the DATA_MODEL default, AUDIO_SPEC §3.1, seed, admin upload default, and pack-integration fixture).

| Fact | Value |
|---|---|
| Average hex area (res 9) | ~0.105 km² (~105 000 m²); ~174 m edge — matches AUDIO_SPEC “~0.1 km²” |
| Res 8 | ~0.74 km² (~7× coarser) — zone-scale, too blunt for marsh/urban edges |
| Res 10 | ~0.015 km² (~7× denser) — finer than NLCD’s 30 m sampling warrants for ambience |

### Size estimate (JSON object form used by admin upload)

Assume ~40 bytes/cell average in compact JSON (`"8928…":90,`).

| Region scale | Area (order of) | Cells @ res 9 | Grid file |
|---|---|---|---|
| Demo Farmington clip | ~1–5 km² | ~10–50 | &lt; 5 KB |
| Typical single-grove corridor | ~20–80 km² | ~200–800 | ~10–35 KB |
| Large metro region pack | ~500–2000 km² | ~5k–20k | ~200–800 KB |

Phone download: the region pack JSON only carries `gridSha` + class table; the grid file is a separate `public-media/landcover/{sha}.json` fetch (same pattern as audio). Even a 1 MB grid is acceptable for a once-per-region sync. **Res 9 stays.** Document that raising resolution requires a new grid version and a deliberate size review.

---

## 3. Output format, storage, and how `buildRegionPack` reads it

### File format (CLI output = admin upload input)

Align with [`LandcoverUpload`](../../apps/admin/src/components/sound/landcover-upload.tsx):

```json
{
  "h3Resolution": 9,
  "center": { "lat": 40.96, "lng": -111.93 },
  "cells": {
    "8928308280fffff": 90,
    "8928308281fffff": 11
  }
}
```

- `cells` may also be `[{ "h3", "code" }, …]` (upload already accepts both).
- Codes are NLCD integers (stored as numbers in JSON; pack `classes[].code` is stringified from `landcover_classes`).
- Optional `center` is preview-only for the admin map.

**Not** the seed’s placeholder `.bin` path — v1 is JSON so the existing upload, sha, and public copy paths work without a binary decoder on phone or edge. A compact binary encoding can be a later optimization (open question).

### Storage

1. CLI writes the JSON locally, then either:
   - staff uploads via `/sound/landcover`, or
   - CLI uploads to `staging-audio/landcover/{region_slug}/{sha256}.json` and upserts `landcover_grids` (same fields as `registerLandcoverGrid`).
2. Row: `region_id` (PK), `h3_resolution`, `source`, `file_path`, `version`, `generated_at`, `sha`.
3. On region pack build: `copyLandcoverGridToPublic` → `public-media/landcover/{sha}.json`.
4. Pack field: `{ gridSha, h3Resolution, classes: [{ code, profileSlug }] }` from `landcover_grids` + `landcover_classes` ⋈ profiles. **No schema bump.**

`buildRegionPack` already implements this; the builder’s job is to produce files that satisfy the sha gate (64-hex digest of file bytes).

---

## 4. Category mapping (NLCD → surroundings)

Surroundings do not invent a second taxonomy: **NLCD class code → `ambience_profiles.slug`** via `landcover_classes`. M7 / M4a look up `classToProfile` from the pack’s `landcover.classes`.

### Seed mapping (keep; extend)

| NLCD code | NLCD name | Seed profile |
|---|---|---|
| 11 | Open Water | `marsh` |
| 21 | Developed, Open Space | `urban` |
| 22 | Developed, Low Intensity | `urban` |
| 90 | Woody Wetlands | `marsh` |
| 95 | Emergent Herbaceous Wetlands | `marsh` |

### Proposed full CONUS → demo profile table (v1)

Until staff author more profiles, map every NLCD class into the two demo profiles (or leave unmapped → no landcover entry for that cell, per M4a-plan-review A3). **Proposed default grouping for Claude to accept or rewrite:**

| NLCD codes | Suggested profile (demo) | Rationale |
|---|---|---|
| 11 | `marsh` | Water |
| 12 (Perennial Ice/Snow) | unmapped or quiet profile later | Rare in Wasatch walks |
| 21–24 (Developed *) | `urban` | Built |
| 31 (Barren) | `urban` or unmapped | Open question |
| 41–43 (Forest *) | new `forest` when authored; until then unmapped | Demo has no forest profile |
| 51–52 (Shrub *) | unmapped / future `scrub` | |
| 71–74 (Herbaceous *) | unmapped / future `grass` | |
| 81–82 (Planted/Cultivated *) | unmapped / future `field` | |
| 90, 95 | `marsh` | Wetland |

**v1 builder behaviour:** emit raw NLCD codes in the grid; **do not** invent profile rows. Class→profile stays staff-editable in admin (`landcover_classes`). The tool may print a coverage report: % of cells whose codes lack a `landcover_classes` row.

M7 needs those mappings filled for the demo walk; extending seed classes beyond {11,21,22,90,95} is part of implementation or a tiny follow-up, not a pack schema change.

---

## 5. How it runs: CLI, admin job, or both

**Both, with a clear split (matches TECH_SPEC + A5-P2b):**

| Path | Role |
|---|---|
| **Local CLI** (`tools/landcover`, Python: `rasterio` + `h3`) | Heavy lift: read GeoTIFF, clip to bounds, build H3→class JSON, write sha, print stats. Staff machine; NLCD files stay off the monorepo. |
| **Admin upload** (already shipped) | Register / preview / version the JSON; no server-side raster. |
| **Admin-triggered edge job** | **Out of scope for v1.** No NLCD in staging, no multi‑GB GeoTIFF in Functions, no licence to host CONUS on Supabase. Revisit only if product wants “push button rebuild” with a pre-staged COG in private storage. |

CLI UX (proposed):

```text
pnpm --filter @intell/landcover-tool build -- --region-id <uuid> --nlcd path/to/nlcd2021.tif [--upload]
```

`--upload` uses service or staff credentials from env (same pattern as other tools); without it, write `./out/{slug}-{sha}.json` for manual admin upload.

Optional later: admin button “Download CLI command” that copies region id + bounds GeoJSON — still local execution.

---

## 6. Tests

| Layer | What |
|---|---|
| **Python unit** | Synthetic tiny GeoTIFF (or fixture array) + small polygon → known H3 cells and codes; empty intersection → empty cells + non-zero exit or clear error; missing bounds → refuse; resolution flag respected. |
| **JSON contract** | Fixture output parses with the same shape `LandcoverUpload` accepts; sha256 of bytes matches `landcover_grids.sha` after register. |
| **Pack-integration** | Replace / supplement today’s hand-written one-cell fixture: register CLI (or fixture) JSON → rebuild region pack → `landcover.gridSha` set → anon can download `public-media/landcover/{sha}.json`. |
| **Shared (existing)** | No change required for M4a `landcoverClass` tests; optional fixture that seven neighbor codes from a real grid majority-match. |
| **pgTAP** | None required unless we add SQL; grants already cover `landcover_*`. |

CI: run Python tests in the `check` or `db` job only if we add a lightweight Python setup (open question). Minimum for merge: unit tests runnable via `pnpm --filter @intell/landcover-tool test` with deps declared in `pyproject.toml`.

---

## 7. Implementation sketch (for the follow-up brief — not this PR)

1. Replace stub with `pyproject.toml` (`rasterio`, `h3`, pytest), CLI module, README (NLCD cite, clip rules, upload steps).
2. Document the JSON contract next to admin upload (single source of truth).
3. Seed: either ship a tiny real JSON grid + sha for Farmington, or keep `landcover: null` until staff run the tool once in staging.
4. Extend `landcover_classes` as Claude approves for M7 demo coverage.
5. No migration expected unless we add metadata columns (e.g. `nlcd_year`, `cell_count`) — nice-to-have, ask first.

---

## 8. Open questions for Claude

1. **NLCD vintage:** Lock **2021 CONUS land cover**, or prefer **Annual NLCD** (newer methodology, 1985–present) for long-term updates? Annual is not drop-in comparable to Legacy 2021.
2. **Unmapped classes:** Leave forest/shrub/herbaceous/crop **unmapped** (silent cells) until profiles exist, or add placeholder profiles in seed now for M7?
3. **Cell sampling:** Majority of NLCD pixels in the hex, or center-pixel only? Majority is fairer; center is cheaper.
4. **Cells with no raster / outside NLCD:** Omit from `cells`, or store explicit null? Omit matches “grid misses → empty landcover entry” in M4a.
5. **Intersection vs centroid** for “cell in region”: recommend intersection; confirm.
6. **Binary grid format:** Stay JSON for v1, or design a compact `.bin` now (seed still points at `.bin`)? Phone/M7 decoder cost matters.
7. **CLI upload credentials:** Service role in staff `.env` vs publishable + staff JWT via existing admin action only?
8. **CI Python:** Add Python to the GitHub `check` job for landcover unit tests, or keep tests local-only until M7?
9. **Non-CONUS:** Block the tool with a clear error outside CONUS bbox, or leave unbounded?
10. **Versioning:** On rebuild, always bump `landcover_grids.version` and replace `sha`/`file_path`, or keep history of prior grid objects in storage?

---

## Stop criteria for this plan PR

- Only `docs/briefs/LC-plan.md` is committed on `a/landcover-plan`.
- No application or migration code.
- Claude reviews; a later brief schedules the Python builder implementation.
