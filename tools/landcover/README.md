# Landcover tool — Annual NLCD → H3 grid

Staff CLI that clips **Annual NLCD** land cover to a region’s bounds and writes a
JSON H3 → class map for upload at **Admin → Sound → Landcover**.

Phones never see the GeoTIFF. The region pack carries only
`landcover: { gridSha, h3Resolution, classes }`; the grid file lives at
`public-media/landcover/{sha}.json` after publish rebuild.

## Citation

Use the latest **Annual NLCD** CONUS land-cover year available from MRLC / USGS
(Anderson Level II codes). Example citation for the 2024 product:

> U.S. Geological Survey, 2024, Annual National Land Cover Database (NLCD)
> Conterminous United States Collection — Land Cover:
> https://www.mrlc.gov/data (CC0 1.0 / public domain).

Record **product + year** in `landcover_grids.source` when you upload
(e.g. `Annual NLCD 2024 CONUS`).

## Output contract (same as admin `LandcoverUpload`)

```json
{
  "h3Resolution": 9,
  "center": { "lat": 40.96, "lng": -111.93 },
  "cells": { "8928308280fffff": 90 }
}
```

- H3 resolution defaults to **9** (~0.1 km²), matching AUDIO_SPEC.
- Sampling is in the **raster CRS** (NLCD is typically EPSG:5070): each H3 cell
  polygon is projected into that CRS. The tool does **not** warp the raster to WGS84.
- Cells with no valid class are **omitted**.
- Class → ambience profile mapping stays in Postgres `landcover_classes` (not in this file).

## Staff steps

### 1. Download Annual NLCD

1. Open https://www.mrlc.gov/data and download **Annual NLCD Land Cover** for the
   latest CONUS year (GeoTIFF / COG).
2. Keep the file outside the git repo (large). Confirm the CRS is projected
   (EPSG:5070 / Albers) and the band is thematic land cover.

### 2. Export region bounds

From Admin → Regions → your region, copy the **Bounds (GeoJSON Polygon)** field
into a local file, e.g. `farmington-bounds.geojson`.

### 3. Install Python deps (once per machine)

```bash
cd tools/landcover
python -m pip install -e ".[dev]"
```

Pinned versions live in `pyproject.toml` (`rasterio`, `h3`, `numpy`, `pyproj`, `shapely`, `pytest`).

### 4. Run the builder

From `tools/landcover` (or anywhere with the package on `PYTHONPATH`):

```bash
python -m intell_landcover \
  --nlcd /path/to/Annual_NLCD_XXXX_Land_Cover.tif \
  --bounds /path/to/farmington-bounds.geojson \
  --slug farmington \
  --year 2024 \
  --out-dir ./out
```

Or via pnpm (after `pip install -e .`):

```bash
pnpm --filter @intell/landcover-tool build -- \
  --nlcd /path/to/Annual_NLCD_XXXX_Land_Cover.tif \
  --bounds /path/to/farmington-bounds.geojson \
  --slug farmington \
  --year 2024
```

Writes **`./out/{slug}-{sha256}.json`**. There is **no `--upload`** and no service
key — content-addressed filenames are never overwritten with different bytes.

### 5. Upload in admin

1. Open **Admin → Sound → Landcover**.
2. Choose the region, set source to e.g. `Annual NLCD 2024 CONUS`.
3. Upload the JSON from `./out/`.
4. Confirm the H3 overlay looks right.

### 6. Rebuild the region pack

Publish or run a region pack rebuild so `buildRegionPack` copies the grid to
`public-media/landcover/{sha}.json` and the live region pack carries `gridSha`.

## Tests

```bash
cd tools/landcover
python -m pip install -e ".[dev]"
pnpm --filter @intell/landcover-tool test
```

CI runs the same pytest suite with synthetic GeoTIFF fixtures (no real NLCD).
