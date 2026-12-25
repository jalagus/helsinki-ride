"""The mapped area, in ETRS-GK25 (EPSG:3879) metres. Local game axes: x east, z south, origin at the centre.

Every tool works on one area at a time, chosen by the variable AREA:

    AREA=kuusisaari uv run tools/map/build.py

Adding one: give it a line here, a module of the same name for what is set by hand (copy `kuusisaari.py`), run `fetch.py` and `build.py`,
and register it in `src/areas/`. HALF must be a multiple of 400.
"""
import os
from pathlib import Path

# East, north, half the width of the square, and south, west, north, east for OpenStreetMap: a little more than the square.
AREAS = {
    "lauttasaari": (25_493_300, 6_671_600, 1600, "60.142,24.848,60.173,24.910"),
    "kuusisaari": (25_492_000, 6_674_250, 1200, "60.1695,24.8330,60.1925,24.8785"),  # with Lehtisaari and Kaskisaari
}
ID = os.environ.get("AREA", "lauttasaari")
if ID not in AREAS:
    raise SystemExit(f"AREA={ID}: no such area. Known: {', '.join(AREAS)}")
E0, N0, HALF, OSM_BBOX = AREAS[ID]
HOME = ID == "lauttasaari"
# The national forest inventory on its own grid of 16 m, in EPSG:3067: west, south, east, north of what covers the square.
FOREST_GRID = (380592, 6669104, 384000, 6672512) if HOME else (379792, 6672224, 382384, 6674816)
GRID = 4        # terrain cell, m
TILE = 200      # render tile, m
# Where the city's survey ends inside the square, as an outline, and how much is drawn: None where all is known. Between the two the shore comes from
# OpenStreetMap and the ground carries on from the nearest known heights; what lies beyond is drawn plainly, like the far shore.
SURVEYED = None if HOME else [(-707, -1200), (-675, 0), (-647, 1200), (1200, 1200), (1200, -1200)]
KNOWN = None if HOME else [(-790, -1200), (-790, 1200), (1200, 1200), (1200, -1200)]
BBOX = (E0 - HALF, N0 - HALF, E0 + HALF, N0 + HALF)
CACHE = Path(__file__).parent / "cache" / ("" if HOME else ID)
OUT = Path(os.environ.get("MAP_OUT") or Path(__file__).parents[2] / "public" / "map") / ("" if HOME else ID)  # MAP_OUT: build somewhere else to compare
