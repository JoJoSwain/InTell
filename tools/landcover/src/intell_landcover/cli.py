"""CLI: Annual NLCD GeoTIFF → H3 JSON grid for admin upload."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .build import DEFAULT_RESOLUTION, build_grid, write_grid


def main(argv: list[str] | None = None) -> int:
  parser = argparse.ArgumentParser(
    prog="intell-landcover",
    description=(
      "Build an H3 → NLCD class JSON grid clipped to a region polygon. "
      "Writes ./out/{slug}-{sha}.json for upload at /sound/landcover (no upload)."
    ),
  )
  parser.add_argument(
    "--nlcd",
    required=True,
    type=Path,
    help="Path to Annual NLCD land-cover GeoTIFF (raster CRS, typically EPSG:5070)",
  )
  parser.add_argument(
    "--bounds",
    required=True,
    type=Path,
    help="GeoJSON Polygon / Feature / FeatureCollection for regions.bounds (WGS84)",
  )
  parser.add_argument(
    "--slug",
    required=True,
    help="Region slug used in the output filename",
  )
  parser.add_argument(
    "--year",
    type=int,
    default=2024,
    help="Annual NLCD year to record in staff notes (default: 2024)",
  )
  parser.add_argument(
    "--resolution",
    type=int,
    default=DEFAULT_RESOLUTION,
    help=f"H3 resolution (default: {DEFAULT_RESOLUTION})",
  )
  parser.add_argument(
    "--out-dir",
    type=Path,
    default=Path("out"),
    help="Output directory (default: ./out)",
  )
  args = parser.parse_args(argv)

  if not args.nlcd.is_file():
    print(f"error: NLCD raster not found: {args.nlcd}", file=sys.stderr)
    return 2
  if not args.bounds.is_file():
    print(f"error: bounds GeoJSON not found: {args.bounds}", file=sys.stderr)
    return 2

  bounds = json.loads(args.bounds.read_text(encoding="utf-8"))
  try:
    grid = build_grid(
      nlcd_path=args.nlcd,
      bounds_geojson=bounds,
      resolution=args.resolution,
    )
    path, sha = write_grid(grid, out_dir=args.out_dir, slug=args.slug)
  except (ValueError, FileExistsError, OSError) as err:
    print(f"error: {err}", file=sys.stderr)
    return 1

  print(f"wrote {path}")
  print(f"sha256 {sha}")
  print(f"cells {len(grid['cells'])}")
  print(
    f"source hint for admin: Annual NLCD {args.year} CONUS "
    f"(record product + year in landcover_grids.source)"
  )
  return 0


if __name__ == "__main__":
  raise SystemExit(main())
