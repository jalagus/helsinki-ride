"""The mapped area, in ETRS-GK25 (EPSG:3879) metres. Local game axes: x east, z south, origin at the centre."""
from pathlib import Path

E0, N0 = 25_493_300, 6_671_600
HALF = 1600
GRID = 4        # terrain cell, m
TILE = 200      # render tile, m
BBOX = (E0 - HALF, N0 - HALF, E0 + HALF, N0 + HALF)
OSM_BBOX = "60.142,24.848,60.173,24.910"
CACHE = Path(__file__).parent / "cache"
OUT = Path(__file__).parents[2] / "public" / "map"
