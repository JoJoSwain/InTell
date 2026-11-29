"""Unit tests with synthetic EPSG:5070 GeoTIFFs (no real NLCD download)."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import h3
import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from pyproj import Transformer
from shapely.geometry import shape

from intell_landcover.build import (
  _cell_polygon_wgs84,
  _cells_intersecting,
  build_grid,
  serialize_grid,
  write_grid,
)
from intell_landcover.legend import validate_class_values


EPSG5070 = "EPSG:5070"


def _wgs_to_5070(lng: float, lat: float) -> tuple[float, float]:
  t = Transformer.from_crs("EPSG:4326", EPSG5070, always_xy=True)
  return t.transform(lng, lat)


def write_synthetic_nlcd(
  path: Path,
  *,
  west_lng: float,
  south_lat: float,
  east_lng: float,
  north_lat: float,
  fill: int = 90,
  pixel_m: float = 30.0,
) -> None:
  """Write a small GeoTIFF in EPSG:5070 covering the WGS84 bbox, filled with `fill`."""
  x0, y1 = _wgs_to_5070(west_lng, north_lat)
  x1, y0 = _wgs_to_5070(east_lng, south_lat)
  # Ensure ordering
  xmin, xmax = min(x0, x1), max(x0, x1)
  ymin, ymax = min(y0, y1), max(y0, y1)
  width = max(4, int(np.ceil((xmax - xmin) / pixel_m)))
  height = max(4, int(np.ceil((ymax - ymin) / pixel_m)))
  transform = from_origin(xmin, ymax, pixel_m, pixel_m)
  data = np.full((height, width), fill, dtype=np.uint8)
  # Paint a developed strip on the left half for majority tests
  data[:, : width // 2] = 22
  with rasterio.open(
    path,
    "w",
    driver="GTiff",
    height=height,
    width=width,
    count=1,
    dtype="uint8",
    crs=EPSG5070,
    transform=transform,
    nodata=0,
  ) as ds:
    ds.write(data, 1)


@pytest.fixture()
def farmington_bounds() -> dict:
  # Small rectangle around the demo Farmington sun reference
  return {
    "type": "Polygon",
    "coordinates": [
      [
        [-111.935, 40.958],
        [-111.920, 40.958],
        [-111.920, 40.968],
        [-111.935, 40.968],
        [-111.935, 40.958],
      ]
    ],
  }


def test_validate_legend_rejects_unknown_codes() -> None:
  with pytest.raises(ValueError, match="not Annual NLCD"):
    validate_class_values({11, 99}, nodata=0)


def test_build_grid_writes_landcover_upload_contract(
  tmp_path: Path, farmington_bounds: dict
) -> None:
  tif = tmp_path / "nlcd.tif"
  write_synthetic_nlcd(
    tif,
    west_lng=-111.94,
    south_lat=40.955,
    east_lng=-111.915,
    north_lat=40.970,
  )
  grid = build_grid(nlcd_path=tif, bounds_geojson=farmington_bounds, resolution=9)
  assert grid["h3Resolution"] == 9
  assert "lat" in grid["center"] and "lng" in grid["center"]
  assert isinstance(grid["cells"], dict)
  assert len(grid["cells"]) > 0
  for code in grid["cells"].values():
    assert code in {11, 12, 21, 22, 23, 24, 31, 41, 42, 43, 51, 52, 71, 72, 73, 74, 81, 82, 90, 95}

  raw = serialize_grid(grid)
  parsed = json.loads(raw.decode("utf-8"))
  assert set(parsed.keys()) == {"h3Resolution", "center", "cells"}

  out, sha = write_grid(grid, out_dir=tmp_path / "out", slug="farmington")
  assert out.name == f"farmington-{sha}.json"
  assert out.is_file()
  # Second write of identical content is fine (no overwrite of different bytes)
  out2, sha2 = write_grid(grid, out_dir=tmp_path / "out", slug="farmington")
  assert sha2 == sha and out2 == out


def test_refuse_bounds_outside_raster(tmp_path: Path) -> None:
  tif = tmp_path / "nlcd.tif"
  write_synthetic_nlcd(
    tif,
    west_lng=-111.94,
    south_lat=40.955,
    east_lng=-111.915,
    north_lat=40.970,
  )
  elsewhere = {
    "type": "Polygon",
    "coordinates": [
      [
        [-100.0, 40.0],
        [-99.9, 40.0],
        [-99.9, 40.1],
        [-100.0, 40.1],
        [-100.0, 40.0],
      ]
    ],
  }
  with pytest.raises(ValueError, match="do not intersect"):
    build_grid(nlcd_path=tif, bounds_geojson=elsewhere, resolution=9)


def test_resolution_respected(tmp_path: Path, farmington_bounds: dict) -> None:
  tif = tmp_path / "nlcd.tif"
  write_synthetic_nlcd(
    tif,
    west_lng=-111.94,
    south_lat=40.955,
    east_lng=-111.915,
    north_lat=40.970,
  )
  g8 = build_grid(nlcd_path=tif, bounds_geojson=farmington_bounds, resolution=8)
  g9 = build_grid(nlcd_path=tif, bounds_geojson=farmington_bounds, resolution=9)
  assert g8["h3Resolution"] == 8
  assert g9["h3Resolution"] == 9
  # Finer resolution → at least as many cells for the same clip
  assert len(g9["cells"]) >= len(g8["cells"])


def test_serialize_deterministic_across_hash_seeds(
  tmp_path: Path, farmington_bounds: dict
) -> None:
  """Identical fixture → identical sha even when PYTHONHASHSEED differs."""
  tif = tmp_path / "nlcd.tif"
  write_synthetic_nlcd(
    tif,
    west_lng=-111.94,
    south_lat=40.955,
    east_lng=-111.915,
    north_lat=40.970,
  )
  bounds_path = tmp_path / "bounds.json"
  bounds_path.write_text(json.dumps(farmington_bounds), encoding="utf-8")

  script = textwrap.dedent(
    f"""
    import hashlib, json, sys
    from pathlib import Path
    from intell_landcover.build import build_grid, serialize_grid
    grid = build_grid(
      nlcd_path=Path({str(tif)!r}),
      bounds_geojson=json.loads(Path({str(bounds_path)!r}).read_text(encoding="utf-8")),
      resolution=9,
    )
    raw = serialize_grid(grid)
    sys.stdout.write(hashlib.sha256(raw).hexdigest())
    """
  )
  env_base = {**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parents[1] / "src")}
  shas: list[str] = []
  for seed in ("0", "1", "42"):
    env = {**env_base, "PYTHONHASHSEED": seed}
    proc = subprocess.run(
      [sys.executable, "-c", script],
      check=True,
      capture_output=True,
      text=True,
      env=env,
    )
    shas.append(proc.stdout.strip())
  assert len(shas[0]) == 64
  assert shas[0] == shas[1] == shas[2]


def test_thin_rectangle_yields_every_crossed_cell() -> None:
  """
  A strip narrower than one res-9 edge still returns every H3 cell it crosses
  (centroid-outside edge cells included via search buffer).
  """
  # ~25 m north–south ≈ 0.000225°, far below res-9 edge (~174 m).
  thin = {
    "type": "Polygon",
    "coordinates": [
      [
        [-111.935, 40.9630],
        [-111.920, 40.9630],
        [-111.920, 40.963225],
        [-111.935, 40.963225],
        [-111.935, 40.9630],
      ]
    ],
  }
  poly = shape(thin)
  resolution = 9
  found = _cells_intersecting(poly, resolution)
  assert found == sorted(found)

  seeds: set[str] = set()
  for lng, lat in poly.exterior.coords:
    seeds.add(h3.latlng_to_cell(lat, lng, resolution))
  candidates: set[str] = set()
  for cell in seeds:
    candidates.update(h3.grid_disk(cell, 3))
  expected = sorted(
    c for c in candidates if _cell_polygon_wgs84(c).intersects(poly)
  )
  assert len(expected) >= 2, "fixture must cross more than one H3 cell"
  assert found == expected
