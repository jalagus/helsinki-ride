"""What OpenStreetMap has of Espoo, in the draft's metres. The answers of the squares overlap; each thing is taken once, in the order of its number, so that the draft comes out the same every time."""
import json
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, unary_union

import kinds
from draft_area import HALF, RAW, local, raw

# As way_width in build.py: metres where nobody has measured.
WIDTH = {"tertiary": 8, "residential": 6.5, "unclassified": 6.5, "living_street": 5, "service": 4, "track": 3, "cycleway": 3, "pedestrian": 5, "footway": 2.2, "path": 1.4, "secondary_link": 5, "tertiary_link": 5, "steps": 2}
CARS = kinds.DRIVEN
YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, KERB, YARD_ASPHALT, REED, WOOD, PAINT, RUBBER = range(18)
WATER, SOLID = 255, 128
SOFT = {"gravel", "fine_gravel", "compacted", "ground", "dirt", "unpaved", "earth", "pebblestone", "grass", "rock", "woodchips", "mud", "sand", "dirt/sand"}


def num(v, default=0.0):
    try:
        x = float(str(v).split()[0].replace(",", "."))
        return x if math.isfinite(x) else default
    except (ValueError, IndexError):
        return default


def width(t):
    kind, w, lanes = t["highway"], num(t.get("width")), min(8, num(t.get("lanes")))
    if kind == "motorway":
        return (lanes or 2) * 3.6 + 3.5
    if kind == "motorway_link":
        return (lanes or 1) * 3.6 + 2.5
    most = {"path": 4, "footway": 6, "cycleway": 7, "track": 6}.get(kind, 25)
    if 0.8 < w:
        return min(most, w)
    if kind == "secondary":
        return max(2 if t.get("oneway") != "yes" else 1, lanes or 2) * 3.4 + 0.5
    if kind == "secondary_link" and t.get("was") == "primary_link":
        return (lanes or 1) * 3.5 + 1.5
    if kind == "service" and t.get("service") in ("driveway", "parking_aisle"):
        return 3.5 if t["service"] == "driveway" else 5.5
    return WIDTH.get(kind, 0)


def surface(t):
    kind, s = t["highway"], t.get("surface", "")
    if s in SOFT:
        return GRAVEL
    if s in ("sett", "cobblestone", "unhewn_cobblestone"):
        return COBBLE
    if s in ("paving_stones", "concrete", "concrete:plates"):
        return PAVER
    if s == "wood":
        return WOOD
    if kind in CARS:
        return ROAD
    return GRAVEL if kind in ("path", "track") and s not in ("asphalt", "paved") else PATH


class Map:
    def __init__(self):
        raw("osm")
        found = {}
        for f in sorted((RAW / "osm").glob("*.json")):
            for e in json.loads(f.read_text())["elements"]:
                if e.get("tags") and (e["type"] == "node" or "geometry" in e or "members" in e):
                    found.setdefault((e["type"], e["id"]), e)
        self.ways, self.areas, self.points, self.lines = [], [], [], []
        todo = [e for _, e in sorted(found.items())]
        # All places at once: one by one it would take minutes.
        at, many = [], []
        for e in todo:
            if e["type"] == "node":
                g = [e]
            elif e["type"] == "way":
                g = [q for q in e["geometry"] if q]
            else:
                g = [q for m in e["members"] if m["type"] == "way" for q in m.get("geometry") or [] if q]
            many.append(len(g))
            at += [(q["lon"], q["lat"]) for q in g]
        xy, k = local(at), 0
        del at
        ok = lambda v: isinstance(v, str)
        for e, n in zip(todo, many):
            p, k = xy[k:k + n], k + n
            t = {str(a): v[:200] for a, v in e["tags"].items() if ok(v)}
            if e["type"] == "node":
                self.points.append((t, p[0]))
            elif e["type"] == "way":
                if len(p) < 2 or len(p) != len(e["nodes"]):
                    continue
                shut = e["nodes"][0] == e["nodes"][-1] and len(p) > 3
                if "highway" in t and not (t.get("area") == "yes" and shut):
                    self.ways.append({"id": e["id"], "t": t, "nodes": e["nodes"], "pts": p})
                elif shut and not ("railway" in t or "waterway" in t):
                    g = Polygon(p)
                    self.areas.append((e["id"], t, g if g.is_valid else g.buffer(0)))
                else:
                    self.lines.append((e["id"], t, p))
            else:
                rings, j = {"outer": [], "inner": []}, 0
                for m in e["members"]:
                    if m["type"] != "way":
                        continue
                    q = [v for v in m.get("geometry") or [] if v]
                    if len(q) > 1 and m["role"] in ("outer", "inner", ""):
                        rings[m["role"] or "outer"].append(LineString(p[j:j + len(q)]))
                    j += len(q)
                outer, inner = (unary_union([Polygon(q.exterior).buffer(0) for q in polygonize(unary_union(r))]) if r else Polygon() for r in rings.values())
                g = outer.difference(inner)
                if not g.is_empty:
                    self.areas.append((-e["id"], t, g))
        kinds.settle([(w["id"], w["t"]) for w in self.ways])

    def rails(self):
        """Railways on the ground or on bridges."""
        return [(i, t, p) for i, t, p in self.lines if t.get("railway") in ("rail", "light_rail") and t.get("tunnel") in (None, "no")]


def land(reach=3000):
    """The land of the whole sheet, by the coast of the map: land lies left of a coastline as it is drawn."""
    a = HALF + reach
    lines = []
    for e in sorted(json.loads(raw("coast.json").read_text())["elements"], key=lambda e: e["id"]):
        lines.append(LineString(local([(q["lon"], q["lat"]) for q in e["geometry"]])))
    square = shapely.box(-a + 500, -a + 500, a - 500, a - 500)
    whole = unary_union(lines)
    out = []
    for p in polygonize(unary_union([whole, square.boundary])):
        if not square.contains(p.representative_point()):
            continue
        # Which side of the coast is it on? Ask the longest piece of coast on its border.
        score = 0.0
        tree = p.boundary
        for q in lines:
            s = q.intersection(tree) if q.intersects(tree) else None
            if s is None or s.length < 1:
                continue
            c = shapely.get_coordinates(q)
            seg = np.array([c[:-1], c[1:]]).transpose(1, 0, 2)
            mid, d = seg.mean(1), seg[:, 1] - seg[:, 0]
            l = np.hypot(*d.T)
            on = (l > 0.01) & (shapely.distance(shapely.points(mid), tree) < 0.01)
            if not on.any():
                continue
            left = mid[on] + np.column_stack([d[on][:, 1], -d[on][:, 0]]) / l[on][:, None] * 0.05  # z grows to the south: left of (dx, dz) is (dz, -dx)
            score += float((np.where(shapely.contains_xy(p, left), 1, -1) * l[on]).sum())
        if score > 0:
            out.append(p)
    return unary_union(out)
