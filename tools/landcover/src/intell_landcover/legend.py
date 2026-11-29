"""Annual NLCD Anderson Level II class legend (CONUS)."""

from __future__ import annotations

# Codes present in Annual NLCD land cover (and Legacy CONUS where overlapping).
# 51 / 72–74 appear in some Legacy / AK products; accepted if present.
ANNUAL_NLCD_CLASSES: frozenset[int] = frozenset(
  {
    11,  # Open Water
    12,  # Perennial Ice/Snow
    21,  # Developed, Open Space
    22,  # Developed, Low Intensity
    23,  # Developed, Medium Intensity
    24,  # Developed, High Intensity
    31,  # Barren Land
    41,  # Deciduous Forest
    42,  # Evergreen Forest
    43,  # Mixed Forest
    51,  # Dwarf Scrub (legacy / AK; rare on CONUS Annual)
    52,  # Shrub/Scrub
    71,  # Grassland/Herbaceous
    72,  # Sedge/Herbaceous (legacy / AK)
    73,  # Lichens (legacy / AK)
    74,  # Moss (legacy / AK)
    81,  # Pasture/Hay
    82,  # Cultivated Crops
    90,  # Woody Wetlands
    95,  # Emergent Herbaceous Wetlands
  }
)

# Values that mean "no data" on common NLCD rasters (not land-cover classes).
NLCD_NODATA_CANDIDATES: frozenset[int] = frozenset({0, 250, 255})


def validate_class_values(values: set[int], *, nodata: int | None) -> None:
  """Raise ValueError if raster contains unexpected land-cover codes."""
  ignore = set(NLCD_NODATA_CANDIDATES)
  if nodata is not None:
    ignore.add(int(nodata))
  unexpected = sorted(v for v in values if v not in ANNUAL_NLCD_CLASSES and v not in ignore)
  if unexpected:
    raise ValueError(
      "raster class values are not Annual NLCD Anderson Level II codes: "
      f"{unexpected[:20]}{'…' if len(unexpected) > 20 else ''}"
    )
  known = values - ignore
  if not known:
    raise ValueError("raster has no land-cover class values in the read window")
