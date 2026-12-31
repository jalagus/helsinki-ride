"""The national elevation model (National Land Survey of Finland, 2 m, CC BY 4.0) in the game's metres: the ground wherever a city's own survey has ended.
It agrees with Helsinki's survey within some 15 cm on land, so never guess a height from photos where this has one. Bridges are not in it."""
import os
import urllib.request
from pathlib import Path

import numpy as np
from scipy import ndimage

from area import E0, HALF, N0

URL = "https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/"
BASE = Path(__file__).parent / "cache"
STORE = Path(os.environ.get("MAP_STORE") or BASE)  # where big downloads are kept
# West and north edge of each sheet in EPSG:3067. Only those round the areas so far; the index is at the address above.
KNOWN_SHEETS = {"L4131G": (374000, 6672000), "L4131H": (374000, 6678000), "L4133A": (380000, 6672000), "L4133B": (380000, 6678000), "L4132G": (374000, 6684000), "L4134A": (380000, 6684000)}

# All of Espoo, for the draft (draft_dem.py). Apart from the others: more of these there would change what the finished sheets ask for.
CITY_SHEETS = {f"{name}{c}": (w + 6000 * (k // 2), n + 6000 * (k % 2)) for name, w, n in (("L4131", 356000, 6672000), ("L4132", 356000, 6684000), ("L4141", 356000, 6696000), ("L4133", 380000, 6672000), ("L4134", 380000, 6684000), ("L4143", 380000, 6696000))
               for k, c in enumerate("ABCDEFGH") if 359000 < w + 6000 * (k // 2) + 6000 and w + 6000 * (k // 2) < 387000 and n + 6000 * (k % 2) - 6000 < 6695900}
CITY_SHEETS |= {f"K4242{c}": (356000 + 6000 * k, 6666000) for k, c in enumerate("BDFH")}  # the southern islands


def sheets(margin=0):
    """Sheets that cover the map: name, west and north edge."""
    from pyproj import Transformer
    e, n = Transformer.from_crs(3879, 3067, always_xy=True).transform([E0 - HALF, E0 + HALF, E0 - HALF, E0 + HALF], [N0 - HALF, N0 - HALF, N0 + HALF, N0 + HALF])
    near = lambda all, m: {k: (a, b) for k, (a, b) in all.items() if a < max(e) + m and a + 6000 > min(e) - m and b > min(n) - m and b - 6000 < max(n) + m}
    if set(near(CITY_SHEETS, 0)) - set(KNOWN_SHEETS):  # a square further west than the first ones
        return near(CITY_SHEETS | KNOWN_SHEETS, margin)
    return near(KNOWN_SHEETS, margin)


def sheet(name):
    """The file of a sheet: from any area that has it already, else fetched."""
    for p in (STORE / "national" / f"{name}.tif", BASE / "national" / f"{name}.tif", *sorted(BASE.glob(f"*/espoo/{name}.tif"))):
        if p.exists():
            return p
    p = STORE / "national" / f"{name}.tif"
    p.parent.mkdir(parents=True, exist_ok=True)
    part = p.with_suffix(".part")
    with urllib.request.urlopen(urllib.request.Request(f"{URL}{name[:2]}/{name[:3]}/{name}.tif", headers={"User-Agent": "helsinki-map-build/1.0"}), timeout=300) as r:
        part.write_bytes(r.read())
    part.rename(p)
    return p


def ground():
    """Its heights on the map's grid of 1 m, not a number where no sheet reaches."""
    import tifffile
    from pyproj import Transformer
    n = 2 * HALF
    to = Transformer.from_crs(3879, 3067, always_xy=True).transform
    # The two systems differ by a turn and a scale that hardly change here: work out every 50 m and draw lines between.
    k = np.arange(0, n + 1, 50)
    e, no = to(*np.meshgrid(E0 - HALF + k, N0 + HALF - k))
    j, i = np.meshgrid((np.arange(n) + 0.5) / 50, (np.arange(n) + 0.5) / 50, indexing="ij")
    e, no = (ndimage.map_coordinates(g, [j, i], order=1) for g in (e, no))
    land = np.full((n, n), np.nan, np.float32)
    for name, (w, t) in sheets().items():
        a = tifffile.imread(sheet(name)).astype(np.float32)
        c, r = (e - w) / 2 - 0.5, (t - no) / 2 - 0.5
        here = (c > -0.51) & (c < 2999.51) & (r > -0.51) & (r < 2999.51)
        land[here] = ndimage.map_coordinates(np.where(a < -50, 0, a), [r[here], c[here]], order=1, mode="nearest")
    return land


def at(e, n):
    """Its heights at places in ETRS-GK25, for the draft of Espoo: not a number where no sheet reaches."""
    from pyproj import Transformer
    return at3067(*Transformer.from_crs(3879, 3067, always_xy=True).transform(np.asarray(e, float), np.asarray(n, float)))


def at3067(x, y):
    import tifffile
    out = np.full(x.shape, np.nan, np.float32)
    for name, (w, t) in CITY_SHEETS.items():
        here = (x > w - 0.02) & (x < w + 6000.02) & (y < t + 0.02) & (y > t - 6000.02)
        if here.any():
            a = tifffile.imread(sheet(name)).astype(np.float32)
            out[here] = ndimage.map_coordinates(np.where(a < -50, 0, a), [(t - y[here]) / 2 - 0.5, (x[here] - w) / 2 - 0.5], order=1, mode="nearest")
    return out
