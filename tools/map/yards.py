"""Playgrounds, courts and gyms: what each is for, and the longest and shortest side of the ground it has. src/world/yards.ts puts the things there.

    uv run tools/map/yards.py      # put new ones into an existing map without a whole build
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely", "numpy", "pyproj"]
# ///
import math

from shapely import STRtree
from shapely.geometry import Point, Polygon, box

from area import HALF
from hand import sights

KINDS = ["beachvolleyball", "volleyball", "basketball", "tennis", "padel", "panna", "fitness", "skateboard", "parkour", "soccer", "multi"]  # the first one named wins


def kind(t):
    if t.get("leisure") == "playground":
        return "play"
    if t.get("leisure") == "fitness_station":
        return "fitness"
    if t.get("leisure") != "pitch":
        return None
    sports = (t.get("sport") or "").replace("exercise", "fitness").split(";")
    return next((k for k in KINDS if k in sports), None)


def collect(areas):
    """`areas`: (tags, polygon) in the game's metres. Returns [{k, x, z, a, l, w, o}]: `a` turns +z along the longer side, `o` is the outline."""
    found = []
    for t, g in areas:
        k = kind(t)
        if not k or "playground" in t or g.is_empty or t.get("indoor") == "yes" or t.get("location") == "underground":
            continue
        g = max(getattr(g, "geoms", [g]), key=lambda q: q.area)
        if field := t.get("name") in (sights.PLAYED if hasattr(sights, "PLAYED") else {}):
            g = Polygon(sights.PLAYED[t["name"]])
        if g.area < 12 or not box(-HALF + 5, -HALF + 5, HALF - 5, HALF - 5).contains(g) or any(g.intersection(own).area > 0.4 * g.area for own in sights.OWN_YARDS):
            continue
        found.append((k, g, field))
    found.sort(key=lambda f: f[1].area)
    out, kept = [], []
    for k, g, field in found:
        if any(j == k and g.intersection(q).area > 0.5 * q.area for j, q in kept):  # drawn twice, or a whole park round its parts
            continue
        kept.append((k, g))
        c = list(g.minimum_rotated_rectangle.exterior.coords)
        sides = [(math.dist(c[i], c[i + 1]), c[i + 1][0] - c[i][0], c[i + 1][1] - c[i][1]) for i in (0, 1)]
        (long, dx, dz), (short, *_) = max(sides), min(sides)
        m = Polygon(c).centroid
        out.append({"k": k, "x": round(m.x, 2), "z": round(m.y, 2), "a": round(math.atan2(dx, dz), 3), "l": round(long, 1), "w": round(short, 1), "o": [[round(x, 1), round(z, 1)] for x, z in g.simplify(0.2).exterior.coords[:-1]], **({"m": 1} if field else {})})
    return out


def off_cars(cars, yards):
    """Asphalt with a court on it is no car park."""
    tree = STRtree([Polygon(y["o"]).buffer(1.5) for y in yards])
    return [c for c in cars if not len(tree.query(Point(c[0], c[1]), predicate="within"))]


def main():
    import gzip
    import json

    import numpy as np
    from pyproj import Transformer
    from shapely.geometry import LineString
    from shapely.ops import polygonize, unary_union

    from area import CACHE, E0, N0, OUT
    to, areas = Transformer.from_crs(4326, 3879, always_xy=True).transform, []

    def xy(g):
        e, n = to([p["lon"] for p in g], [p["lat"] for p in g])
        return np.round(np.column_stack([np.asarray(e) - E0, N0 - np.asarray(n)]), 2)
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t = e.get("tags", {})
        if not kind(t):
            continue
        if e["type"] == "way" and len(e["geometry"]) > 3 and e["nodes"][0] == e["nodes"][-1]:
            areas.append((t, Polygon(xy(e["geometry"])).buffer(0)))
        elif e["type"] == "relation":
            areas.append((t, unary_union(list(polygonize(unary_union([LineString(xy(m["geometry"])) for m in e["members"] if m["role"] == "outer" and len(m.get("geometry") or []) > 1]))))))
    path = OUT / "world.json.gz"
    world = json.loads(gzip.decompress(path.read_bytes()))
    world["yards"], n = collect(areas), len(world["cars"])
    world["cars"] = off_cars(world["cars"], world["yards"])
    print("cars taken off courts:", n - len(world["cars"]))
    path.write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False).encode(), 9))
    print(len(world["yards"]), "yards;", ", ".join(f"{k} {sum(y['k'] == k for y in world['yards'])}" for k in ["play", *KINDS]))


if __name__ == "__main__":
    main()
