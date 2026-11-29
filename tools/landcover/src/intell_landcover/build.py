"""Build an H3 → NLCD class JSON grid clipped to a region polygon."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

import h3
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import geometry_window
from rasterio.transform import rowcol, xy
from shapely import contains_xy
from shapely.geometry import box, mapping, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import transform as shp_transform

from .legend import ANNUAL_NLCD_CLASSES, validate_class_values

DEFAULT_RESOLUTION = 9
JSON_SEPARATORS = (",", ":")


def _as_polygon(geo: dict[str, Any]) -> BaseGeometry:
  geom: Any = geo
  if geo.get("type") == "Feature":
    geom = geo["geometry"]
  elif geo.get("type") == "FeatureCollection":
    feats = geo.get("features") or []
    if not feats:
      raise ValueError("FeatureCollection has no features")
    geom = feats[0]["geometry"]
  g = shape(geom)
  if g.geom_type == "MultiPolygon":
    g = max(g.geoms, key=lambda p: p.area)
  if g.geom_type != "Polygon":
    raise ValueError(f"bounds must be a Polygon, got {g.geom_type}")
  if not g.is_valid:
    g = g.buffer(0)
  return g


def _cell_polygon_wgs84(cell: str) -> BaseGeometry:
  boundary = h3.cell_to_boundary(cell)
  ring = [(lng, lat) for lat, lng in boundary]
  ring.append(ring[0])
  return shape({"type": "Polygon", "coordinates": [ring]})


def _buffer_for_cell_cover(poly_wgs84: BaseGeometry, resolution: int) -> BaseGeometry:
  """
  Buffer ~one hex edge length in a metric CRS so polygon_to_cells does not miss
  cells that cross the region edge with their centroid outside.
  """
  edge_m = float(h3.average_hexagon_edge_length(resolution, unit="m"))
  # EPSG:5070 (CONUS Albers) — NLCD is CONUS-only for v1.
  to_m = Transformer.from_crs("EPSG:4326", "EPSG:5070", always_xy=True)
  to_wgs = Transformer.from_crs("EPSG:5070", "EPSG:4326", always_xy=True)
  buffered = _project(poly_wgs84, to_m).buffer(edge_m)
  return _project(buffered, to_wgs)


def _cells_intersecting(poly_wgs84: BaseGeometry, resolution: int) -> list[str]:
  """H3 cells whose polygons intersect the WGS84 region (edge-complete)."""
  search = _buffer_for_cell_cover(poly_wgs84, resolution)
  geojson = mapping(search)
  h3shape = h3.geo_to_h3shape(geojson)
  candidates = set(h3.polygon_to_cells(h3shape, resolution))
  for lng, lat in search.exterior.coords:
    candidates.add(h3.latlng_to_cell(lat, lng, resolution))

  kept = [
    cell
    for cell in candidates
    if _cell_polygon_wgs84(cell).intersects(poly_wgs84)
  ]
  return sorted(kept)


def _project(geom: BaseGeometry, transformer: Transformer) -> BaseGeometry:
  return shp_transform(lambda x, y, z=None: transformer.transform(x, y), geom)


def _majority_class(
  codes: np.ndarray,
  *,
  center_code: int | None,
  nodata: int | None,
) -> int | None:
  """Majority of pixel classes; tie → class at the hex-center pixel."""
  flat = codes.astype(np.int32).ravel()
  ignore: set[int] = set()
  if nodata is not None:
    ignore.add(int(nodata))
  flat = np.array(
    [
      int(v)
      for v in flat.tolist()
      if int(v) in ANNUAL_NLCD_CLASSES and int(v) not in ignore
    ],
    dtype=np.int32,
  )
  if flat.size == 0:
    return None
  counts = Counter(int(v) for v in flat.tolist())
  best = max(counts.values())
  tied = sorted(code for code, n in counts.items() if n == best)
  if len(tied) == 1:
    return tied[0]
  if (
    center_code is not None
    and center_code in tied
    and center_code in ANNUAL_NLCD_CLASSES
    and center_code not in ignore
  ):
    return center_code
  return tied[0]


def build_grid(
  *,
  nlcd_path: Path,
  bounds_geojson: dict[str, Any],
  resolution: int = DEFAULT_RESOLUTION,
) -> dict[str, Any]:
  """
  Return the LandcoverUpload JSON object (h3Resolution, center, cells).

  Sampling happens in the raster CRS (typically EPSG:5070): each H3 cell
  polygon is projected into that CRS. The raster is never warped to WGS84.
  """
  if resolution < 0 or resolution > 15:
    raise ValueError("h3 resolution must be 0–15")

  poly_wgs84 = _as_polygon(bounds_geojson)

  with rasterio.open(nlcd_path) as ds:
    nodata = int(ds.nodata) if ds.nodata is not None else None
    raster_crs = ds.crs
    if raster_crs is None:
      raise ValueError("NLCD raster has no CRS")

    to_raster = Transformer.from_crs("EPSG:4326", raster_crs, always_xy=True)
    poly_raster = _project(poly_wgs84, to_raster)
    if poly_raster.is_empty:
      raise ValueError("region bounds are empty after projecting into the raster CRS")

    raster_bounds = box(*ds.bounds)
    if not poly_raster.intersects(raster_bounds):
      raise ValueError(
        "region bounds do not intersect the NLCD raster coverage "
        f"(raster CRS {raster_crs.to_string()}, bounds {tuple(ds.bounds)})"
      )

    window = geometry_window(ds, [mapping(poly_raster)], pad_x=2, pad_y=2)
    sample = ds.read(1, window=window)
    validate_class_values({int(v) for v in np.unique(sample)}, nodata=nodata)

    out_cells: dict[str, int] = {}
    for cell in _cells_intersecting(poly_wgs84, resolution):
      cell_wgs = _cell_polygon_wgs84(cell)
      if not cell_wgs.intersects(poly_wgs84):
        continue
      cell_raster = _project(cell_wgs, to_raster)
      if cell_raster.is_empty or not cell_raster.intersects(raster_bounds):
        continue

      try:
        win = geometry_window(ds, [mapping(cell_raster)], pad_x=0, pad_y=0)
      except Exception:
        continue

      data = ds.read(1, window=win)
      if data.size == 0:
        continue

      transform = ds.window_transform(win)
      rows, cols = np.indices(data.shape)
      xs, ys = xy(transform, rows.ravel(), cols.ravel(), offset="center")
      xs_arr = np.asarray(xs, dtype=np.float64).ravel()
      ys_arr = np.asarray(ys, dtype=np.float64).ravel()
      mask = contains_xy(cell_raster, xs_arr, ys_arr)
      if not np.any(mask):
        continue

      masked_vals = data.ravel()[mask]
      lat, lng = h3.cell_to_latlng(cell)
      cx, cy = to_raster.transform(lng, lat)
      center_code: int | None = None
      try:
        cr, cc = rowcol(ds.transform, cx, cy)
        local_r = int(cr) - int(win.row_off)
        local_c = int(cc) - int(win.col_off)
        if 0 <= local_r < data.shape[0] and 0 <= local_c < data.shape[1]:
          center_code = int(data[local_r, local_c])
      except Exception:
        center_code = None

      code = _majority_class(masked_vals, center_code=center_code, nodata=nodata)
      if code is None:
        continue
      out_cells[cell] = code

  if not out_cells:
    raise ValueError(
      "no H3 cells with land-cover data inside the region "
      "(check bounds, resolution, and raster coverage)"
    )

  c = poly_wgs84.centroid
  return {
    "h3Resolution": resolution,
    "center": {"lat": float(c.y), "lng": float(c.x)},
    "cells": dict(sorted(out_cells.items())),
  }


def serialize_grid(grid: dict[str, Any]) -> bytes:
  """Canonical UTF-8 JSON bytes (sha256 of these bytes is landcover_grids.sha)."""
  # sort_keys=True so identical grids hash identically across PYTHONHASHSEED.
  cells = grid.get("cells")
  if isinstance(cells, dict):
    grid = {**grid, "cells": dict(sorted(cells.items()))}
  text = json.dumps(
    grid,
    ensure_ascii=False,
    separators=JSON_SEPARATORS,
    sort_keys=True,
  )
  return text.encode("utf-8")


def write_grid(
  grid: dict[str, Any],
  *,
  out_dir: Path,
  slug: str,
) -> tuple[Path, str]:
  """Write ./out/{slug}-{sha}.json; never overwrite differing bytes."""
  out_dir.mkdir(parents=True, exist_ok=True)
  raw = serialize_grid(grid)
  sha = hashlib.sha256(raw).hexdigest()
  path = out_dir / f"{slug}-{sha}.json"
  if path.exists():
    existing = path.read_bytes()
    if existing != raw:
      raise FileExistsError(
        f"refusing to overwrite {path} with different content (sha collision?)"
      )
    return path, sha
  path.write_bytes(raw)
  return path, sha
