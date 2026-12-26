"""List places the open data names but where the game puts nothing yet: playgrounds, gyms, courts, works of art, old remains, landmarks.

    uv run tools/map/empty.py            # everything in the area
    uv run tools/map/empty.py -474 220 80   # within 80 m of a point in the game

Run it after fetch.py and build.py, from the project's root. MAP_OUT looks at a map built elsewhere. Work the list from the top; docs/modelling-an-area.md says how.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely", "numpy", "pyproj"]
# ///
import json
import subprocess
import sys

import numpy as np
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

from area import CACHE, E0, HALF, KNOWN, N0

# What counts, and how much it matters to someone riding past.
WANTED = {
    "historic": 5, "man_made=tower": 5, "man_made=lighthouse": 5, "man_made=chimney": 4, "tourism=artwork": 4, "tourism=attraction": 5, "tourism=viewpoint": 4, "tourism=museum": 5,
    "amenity=place_of_worship": 5, "amenity=fountain": 4, "amenity=theatre": 4, "amenity=shelter": 2, "leisure=playground": 4, "leisure=fitness_station": 4, "leisure=pitch": 3,
    "leisure=track": 3, "leisure=swimming_area": 2, "leisure=bathing_place": 2, "leisure=firepit": 2, "leisure=dog_park": 2, "tourism=picnic_site": 2, "man_made=storage_tank": 3, "natural=stone": 2, "natural=beach": 3, "natural=water": 5,
}


def weight(t):
    return max([w for k, w in WANTED.items() if (k in t if "=" not in k else t.get(k.split("=")[0]) == k.split("=")[1])], default=0)


def main():
    to = Transformer.from_crs(4326, 3879, always_xy=True).transform
    done = subprocess.run(["node", "tools/map/standing.mjs"], capture_output=True, text=True, timeout=60)
    if done.returncode:
        sys.exit(f"standing.mjs failed:\n{done.stderr[-2000:]}")
    points = [Point(p) for p in json.loads(done.stdout.strip().splitlines()[-1])]
    tree, near, found = STRtree(points), [float(a) for a in sys.argv[1:4]], []
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t = e.get("tags", {})
        w = weight(t)
        if not w or t.get("access") == "private" or "playground" in t:  # `playground=` is one piece of equipment
            continue
        g = e.get("geometry") or [n for m in e.get("members", []) if m.get("role") == "outer" for n in m.get("geometry", [])] or [e] if "lat" in e or e.get("geometry") or e.get("members") else []
        if not g:
            continue
        east, north = to([n["lon"] for n in g], [n["lat"] for n in g])
        p = np.column_stack([np.asarray(east) - E0, N0 - np.asarray(north)])
        shape = Point(p[0]) if len(p) == 1 else Polygon(p).buffer(0) if len(p) > 3 and e["type"] == "way" else LineString(p).convex_hull
        c = shape.centroid
        if shape.is_empty or max(abs(c.x), abs(c.y)) > HALF or (KNOWN and not Polygon(KNOWN).contains(c)) or (len(near) == 3 and Point(near[:2]).distance(shape) > near[2]):
            continue
        n = len(tree.query(shape.buffer(8 if shape.area < 1 else 2), predicate="intersects"))
        kind = ", ".join(f"{k}={t[k]}" for k in ("historic", "tourism", "man_made", "amenity", "leisure", "sport", "natural") if k in t)
        found.append((n > 0, -w, -shape.area, f"{c.x:8.1f} {c.y:8.1f}  {shape.area:7.0f} m2  {n:3d} things  {kind}  {t.get('name', '')}  ({e['type']} {e['id']})"))
    found.sort()
    print(f"{sum(not f[0] for f in found)} places with nothing on them, {sum(f[0] for f in found)} with something\n\n     x        z      size")
    for f in found:
        if not f[0] or len(near) == 3:
            print(f[3])


main()
