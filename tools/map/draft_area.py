"""Where the draft of all Espoo lies (docs/espoo.md): one sheet, `espoo`, with metres of its own, worked on in cells of 2 km.

Raw downloads may be kept on another disk: MAP_STORE names the folder, tools/map/cache without it. What each cell came to is kept in tools/map/cache/city (`WORK`), small and read all the time."""
import json
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box
from shapely.ops import polygonize, unary_union

NAME, AT, HALF = "espoo", (-9600, -8400), 15000
E0, N0 = 25_493_300 + AT[0], 6_671_600 - AT[1]  # ETRS-GK25 of its middle: x east, z south
CELL, TILE, GRID, RIM = 2000, 200, 4, 300  # RIM: how far beyond the border the ground goes on
HERE = Path(__file__).parent
STORE = Path(os.environ.get("MAP_STORE") or HERE / "cache")
RAW, WORK = STORE / "city", HERE / "cache" / "city"


def raw(name):
    """A downloaded file. Says plainly when it, or the disk it is on, is not there."""
    if not STORE.exists():
        raise SystemExit(f"{STORE} is not there. MAP_STORE names the folder for downloads: connect that disk, or leave MAP_STORE out to use {HERE / 'cache'}.")
    p = RAW / name
    if not p.exists():
        raise SystemExit(f"{p} is missing: run uv run tools/map/draft_fetch.py (MAP_STORE={os.environ.get('MAP_STORE', '')})")
    return p


def local(ll):
    """Longitude and latitude to the sheet's metres."""
    from pyproj import Transformer
    ll = np.asarray(ll, float).reshape(-1, 2)
    e, n = Transformer.from_crs(4326, 3879, always_xy=True).transform(ll[:, 0], ll[:, 1])
    return np.column_stack([e - E0, N0 - n])


@lru_cache(None)
def border():
    """The city, with Kauniainen inside it, and a rim."""
    rel = json.loads((WORK / "espoo_border.json").read_text())["elements"][0]
    lines = [shapely.LineString(local([(q["lon"], q["lat"]) for q in m["geometry"]])) for m in rel["members"] if m["type"] == "way" and m["role"] == "outer"]
    whole = unary_union([Polygon(p.exterior) for p in polygonize(unary_union(lines))])
    return whole.buffer(RIM).simplify(2).intersection(box(-HALF, -HALF, HALF, HALF))


def cells(size=CELL):
    """North-west corners of the squares that the city reaches into."""
    b = border()
    return [(x, z) for z in range(-HALF, HALF, size) for x in range(-HALF, HALF, size) if b.intersects(box(x, z, x + size, z + size))]
