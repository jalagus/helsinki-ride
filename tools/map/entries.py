# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj"]
# ///
"""Doors and what is behind the windows, by rule from OpenStreetMap: `world.doors` and `world.venues`, drawn by src/world/entrances.ts.

    AREA=otaniemi uv run tools/map/entries.py     # puts new ones into an existing map in a few seconds

A door is where the map has an entrance, where a footpath ends at the wall of a house, and where one goes on indoors. A drive that ends at a wall leads to a wide shutter.
"""
import gzip
import json

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

from area import CACHE, E0, HALF, N0, OUT
from hand import given

WALKS = {"footway", "path", "steps", "pedestrian", "corridor", "cycleway"}
# Kinds of rooms the facade shader draws (`ROOMS` in src/world/entrances.ts), from what the map calls a place.
ROOMS = {"restaurant": "food", "fast_food": "food", "food_court": "food", "bar": "food", "pub": "food", "cafe": "food", "ice_cream": "food", "library": "study", "fitness_centre": "gym", "sports_centre": "gym"}
NO_WALLS = {"roof", "carport", "greenhouse", "ruins", "construction", "tent", "container"}
APART = 4.5  # metres: doors closer than this on one house are one
_gk = Transformer.from_crs(4326, 3879, always_xy=True)


def local(points):
    e, n = _gk.transform([p["lon"] for p in points], [p["lat"] for p in points])
    return np.column_stack([np.asarray(e) - E0, N0 - np.asarray(n)])


def find(say=print):
    things = json.loads((CACHE / "osm.json").read_text())["elements"]
    houses, walks = [], []
    for e in things:
        t = e.get("tags") or {}
        rings = [e["geometry"]] if e.get("geometry") else [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
        if t.get("building", "no") != "no" and t["building"] not in NO_WALLS or t.get("building:part") and t.get("building:part") not in NO_WALLS:
            houses += [p for r in rings if len(r) > 3 and (p := Polygon(local(r)).buffer(0)).area > 8 and p.geom_type == "Polygon"]
        if e["type"] == "way" and e.get("geometry") and (t.get("highway") in WALKS or t.get("highway") == "service") and t.get("area") != "yes":
            if t.get("tunnel") or t.get("covered") == "yes" or t.get("access") == "private" and t["highway"] == "service":
                continue  # a way through a house, not into it
            walks.append((local(e["geometry"]), t["highway"] == "service", t["highway"] == "corridor" or t.get("indoor") == "yes"))
    tree, met = STRtree(houses), {}
    for p, *_ in walks:
        for q in p:
            met[(round(q[0], 1), round(q[1], 1))] = met.get((round(q[0], 1), round(q[1], 1)), 0) + 1

    def wall(x, z, reach):
        """The nearest wall: its house and how far it is."""
        q = Point(x, z)
        near = [(houses[i].exterior.distance(q), int(i)) for i in tree.query(q.buffer(reach))]
        return min(near, default=(1e9, -1))

    found = []  # x, z, kind (0 a path, 1 the main entrance, 2 another mapped one, 3 a drive), house
    for e in things:
        t = e.get("tags") or {}
        if e["type"] == "node" and t.get("entrance") not in (None, "no", "garage", "emergency") and t.get("railway") != "subway_entrance":
            (x, z), = local([e])
            d, i = wall(x, z, 3)
            if i >= 0:
                found.append((x, z, 1 if t["entrance"] == "main" else 2, i))
    for p, drive, inside in walks:
        for k, (x, z) in enumerate(p):
            end, d_i = k in (0, len(p) - 1), None
            alone = met[(round(x, 1), round(z, 1))] == 1
            d_i = wall(x, z, 2.5 if end and alone else 0.3)
            if d_i[1] < 0:
                continue
            h = houses[d_i[1]]
            if end and alone:
                q = p[1] if k == 0 else p[-2]
                l = np.hypot(*(p[k] - q)) or 1
                # It must head for the wall, not run along it, and come from outside, unless it is a corridor.
                ahead = Point(*(p[k] + (p[k] - q) / l * 2.6))
                if not inside and (not h.buffer(0.05).contains(ahead) or h.buffer(-0.3).contains(Point(*q)) and LineString([q, p[k]]).length > 1):
                    continue
            else:
                # Where a way goes on indoors: one neighbour inside, the other out, or a corridor that starts here.
                sides = [h.buffer(-0.2).contains(Point(*(p[k] + (p[j] - p[k]) / (np.hypot(*(p[j] - p[k])) or 1) * 0.8))) for j in (k - 1, k + 1) if 0 <= j < len(p)]
                if drive or not (True in sides and (False in sides or inside)):
                    continue
            found.append((x, z, 3 if drive else 0, d_i[1]))
    order = {1: 0, 2: 1, 0: 2, 3: 3}
    doors = []
    for x, z, k, i in sorted(found, key=lambda f: order[f[2]]):
        if max(abs(x), abs(z)) < HALF and all(j != i or np.hypot(x - a, z - b) > APART for a, b, _, j in doors):
            doors.append((x, z, k, i))
    for x, z, k in given("DOORS"):  # seen in photographs
        doors.append((x, z, k, -1))
    venues = []
    for e in things:
        t = e.get("tags") or {}
        room = ROOMS.get(t.get("amenity")) or ROOMS.get(t.get("leisure")) or ("shop" if t.get("shop") and t["shop"] not in ("mall", "no", "vacant", "storage_rental") else None)
        if not room or not t.get("name"):
            continue
        if e["type"] == "node":
            (x, z), = local([e])
        elif e.get("geometry"):
            c = Polygon(local(e["geometry"])).centroid if len(e["geometry"]) > 3 else None
            if c is None or c.is_empty:
                continue
            x, z = c.x, c.y
        else:
            continue
        level = str(t.get("level", "0")).split(";")[0].split(",")[0]
        try:
            level = round(float(level))
        except ValueError:
            level = 0
        if max(abs(x), abs(z)) < HALF and level >= 0 and any(houses[j].distance(Point(x, z)) < 3 for j in tree.query(Point(x, z).buffer(3))):
            venues.append([round(x, 1), round(z, 1), room, level, t["name"]])
    for name, room, level in given("VENUES"):  # put right by someone who knows the place
        for v in venues:
            if v[4] == name:
                v[2], v[3] = room, level
    out = [[round(float(x), 1), round(float(z), 1), k] for x, z, k, _ in doors]
    say(f"doors: {len(out)} ({sum(k == 0 for *_, k in out)} from paths, {sum(k in (1, 2) for *_, k in out)} mapped, {sum(k == 3 for *_, k in out)} for drives); rooms behind windows: {len(venues)}")
    return {"doors": out, "venues": venues}


if __name__ == "__main__":
    path = OUT / "world.json.gz"
    world = json.loads(gzip.decompress(path.read_bytes()))
    world.update(find())
    path.write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False).encode(), 9))
    print("put into", path)
