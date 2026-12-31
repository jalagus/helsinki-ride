"""What stands in the draft of Espoo: houses from the city's register and the map, trees where crowns were measured, lakes with their levels, names."""
import math
import xml.etree.ElementTree as ET

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import national
from draft_area import CELL, E0, N0, RAW, border, raw
from draft_osm import GRAVEL, LAWN, REED, ROAD, RUBBER, SAND, YARD_ASPHALT, num, surface, width

SEA = 0.45    # as in ponds.py
LEAST = 250   # square metres of a lake or pond
PLACES = {"suburb", "quarter", "neighbourhood", "village", "hamlet", "locality", "square"}
KINDS = ["pine", "spruce", "birch", "alder", "leaf"]


def polys(g):
    return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == "Polygon"]


# ---- water ---------------------------------------------------------------------
def water(osm, land, say=print):
    """Lakes and ponds as (outline, level, name), and the sea. The survey has the top of the water; where that is not level there is a stream, not a lake."""
    area, found, odd = border(), [], []
    drawn = [(i, t, g) for i, t, g in osm.areas if (t.get("natural") == "water" or t.get("waterway") == "riverbank") and t.get("intermittent") != "yes" and t.get("water") not in ("fountain", "wastewater", "reflecting_pool") and g.area > LEAST and g.intersects(area)]
    drawn.sort(key=lambda q: (-q[2].area, q[0]))
    salt, taken = [], []
    for i, t, g in drawn:
        g = shapely.make_valid(g).buffer(0)
        if any(o.contains(g.representative_point()) for o in taken if o.intersects(g)):
            continue
        x0, z0, x1, z1 = g.bounds
        step = max(2.0, math.sqrt(g.area / 3000))
        x, z = (v.ravel() for v in np.meshgrid(np.arange(x0 + 0.5, x1, step), np.arange(z0 + 0.5, z1, step)))
        on = shapely.contains_xy(g, x, z)
        if on.sum() < 8:
            x, z = (np.array([v]) for v in g.representative_point().coords[0])
            on = np.ones(1, bool)
        taken.append(g)
        found.append((g, t.get("name"), np.column_stack([x[on], z[on]])))
    at = np.concatenate([p for *_, p in found])
    y, k, lakes = national.at(E0 + at[:, 0], N0 - at[:, 1]), 0, []
    for g, name, p in found:
        v = y[k:k + len(p)]
        k += len(p)
        v = v[np.isfinite(v)]
        if not len(v):
            continue
        low, level, high = np.percentile(v, [25, 50, 75])
        if level <= SEA:
            salt.append(g)
        elif high - low > 0.5:
            odd.append((name or "-", round(g.area), [round(c) for c in g.centroid.coords[0]], round(float(high - low), 1)))
        else:
            lakes += [(q, round(float(level), 2), name) for q in polys(g.simplify(0.3)) if q.area > LEAST]
    sea = unary_union([box(-20000, -20000, 20000, 20000).difference(land), *salt])
    say("lakes", len(lakes), "km2", round(sum(g.area for g, *_ in lakes) / 1e6, 1), "not level, so left out", len(odd), odd[:8])
    return lakes, sea


# ---- houses --------------------------------------------------------------------
NAME = lambda e: e.tag.rsplit("}", 1)[-1]


def register():
    """The city's own buildings: outline, storeys, use, year."""
    raw("espoo")
    seen = set()
    for f in sorted((RAW / "espoo").glob("GIS_Rakennukset_*.xml")):
        for _, m in ET.iterparse(f):
            if NAME(m) != "featureMember":
                continue
            for q in m:
                t, rings = {}, []
                for c in q.iter():
                    if NAME(c) == "LinearRing":
                        rings.append([[float(v) for v in p.text.split()[:2]] for p in c if NAME(p) == "pos"])
                    elif not len(c) and c.text and c.text.strip():
                        t.setdefault(NAME(c), c.text.strip())
                key = t.get("PYSYVARAKENNUSTUNNUS"), t.get("RAKENNUSTUNNUS"), str(rings[0][:1]) if rings else ""
                if key in seen or not rings or len(rings[0]) < 4:
                    continue
                seen.add(key)
                r = np.array(rings[0]) * [1, -1] + [-E0, N0]
                g = Polygon(r)
                yield t, g if g.is_valid else g.buffer(0)
            m.clear()


def use_of(text, tag, area, floors):
    s = text.lower()
    if any(k in s for k in ("kerrostal", "asuntola", "luhtital")) or tag in ("apartments", "dormitory"):
        return "home"
    if any(k in s for k in ("yhden asunnon", "kahden asunnon", "omakoti", "paritalo", "rivital", "ketjutal", "pientalo", "asuin")) or tag in ("house", "detached", "semidetached_house", "duplex", "terrace", "residential", "farm", "bungalow"):
        return "home" if floors > 2 else "house"
    if any(k in s for k in ("vapaa-ajan", "loma", "mökki")) or tag in ("cabin", "hut", "cottage", "sauna", "allotment_house"):
        return "cabin"
    if any(k in s for k in ("talousrak", "autotalli", "autosuoja", "varasto", "sauna", "muuntam", "vaja", "katos", "huolto", "jäte", "maatal", "navet", "eläin", "kasvihuone")) and area < 500 or tag in ("shed", "garage", "garages", "service", "farm_auxiliary", "barn", "greenhouse", "stable", "roof", "carport"):
        return "shed"
    if s or tag not in ("", "yes"):
        return "work"
    return "shed" if area < 45 else "house" if area < 260 else "work"


PALE = ["#d9d2c0", "#e4dcc8", "#c9b98f", "#b9503c", "#8d3b2e", "#cfd3cf", "#e9e6dd", "#a9b3ac", "#d8c07a", "#9a8f80", "#efe9da", "#b7a58a"]


def dry(edges, lakes, sea):
    """Water without the ground that ways lie on: outlines of shores are a few metres off here and there, and a causeway may not be in them at all."""
    lines = [e["line"].buffer(e["w"] / 2 + 1.2, cap_style="flat") for e in edges if not e["up"] and not e["down"] and e["k"] != "rail"]
    tree = STRtree(lines)

    def without(g):
        near = tree.query(g, predicate="intersects")
        return g.difference(unary_union([lines[i] for i in near])) if len(near) else g
    return [(q, *rest) for g, *rest in lakes for q in polys(without(g)) if q.area > 40], without(sea)


def outlines(osm):
    """Every house there is, from both registers."""
    return [g for _, g in register() if not g.is_empty] + [g for _, t, g in osm.areas if t.get("building") not in (None, "no", "construction", "ruins", "roof", "carport") and t.get("location") != "underground"]


def houses(osm, edges, say=print):
    """Houses in the form of `buildings` (src/world/data.ts), each once, with nothing standing on a way."""
    named = [(t, g) for _, t, g in osm.areas if t.get("building") not in (None, "no", "construction", "ruins") and t.get("location") != "underground" and num(t.get("layer")) >= 0]
    tree, used, todo = STRtree([g for _, g in named]), set(), []
    for t, g in register():
        if g.is_empty or not g.area:
            continue
        best, tags = 0, {}
        for i in tree.query(g, predicate="intersects"):
            a = named[i][1].intersection(g).area
            if a > 0.25 * min(named[i][1].area, g.area):
                used.add(int(i))
            if a > best:
                best, tags = a, named[i][0]
        todo.append((g, t.get("KAYTTOTARKOITUS", ""), int(num(t.get("KERROSLUKU"))), t.get("VALMISTUNUTYYYYMMDD", "")[:4], tags, num(t.get("TILAVUUS"))))
    n = len(todo)
    todo += [(g, "", 0, t.get("start_date", "")[:4], t, 0) for i, (t, g) in enumerate(named) if i not in used]
    # What a way takes, and half a metre on either side for those who ride. A passage or an underpass is an opening from the ground up.
    ways = [e for e in edges if e["k"] != "rail"]
    takes = lambda e, more: e["line"].buffer(e["w"] / 2 + more, cap_style="square")
    lines, out, cut, seen, todo2 = STRtree([e["line"] for e in ways]), [], 0, set(), []
    area = border()
    shapely.prepare(area)
    for g, text, floors, year, t, volume in todo:
        if t.get("building") in ("roof", "carport") and not text:
            continue
        for p in polys(g):
            c = p.centroid
            if p.area < 12 or not area.contains(c) or (round(c.x), round(c.y), round(p.area)) in seen:
                continue
            seen.add((round(c.x), round(c.y), round(p.area)))
            near = [ways[i] for i in lines.query(p, predicate="dwithin", distance=6.5)]
            near = [e for e in near if e["line"].distance(p) < e["w"] / 2 + 0.6]
            rest = polys(p.simplify(0.05))
            if near:
                # Cut a little further than need be, so that the rounded outline keeps clear as well.
                rest = [q.simplify(0.05) for q in polys(p.difference(unary_union([takes(e, 0.7) for e in near])))]
                rest = [q for r in rest for q in polys(r.difference(unary_union([takes(e, 0.6) for e in near]))) if q.area > 25 and not q.buffer(-1.5).is_empty]
                cut += 1
            todo2 += [(q, text, floors, year, t, volume * q.area / p.area) for q in rest]
    for p, text, floors, year, t, volume in todo2:
        if p.area >= 12:
            c = p.centroid
            f = floors or int(num(t.get("building:levels")))
            use = use_of(text, t.get("building", ""), p.area, f)
            f = f or (3 if use == "home" else 1 if use in ("cabin", "shed") else 2 if use == "house" or p.area < 900 else 1)
            f = min(f, 24)
            per = {"home": 3.0, "house": 2.9, "cabin": 2.5, "shed": 2.6, "work": 3.7}[use]
            h = num(t.get("height")) or f * per + {"home": 1.0, "house": 0.5, "cabin": 0.2, "shed": 0.1, "work": 0.8}[use]
            if use == "work" and f <= 2 and volume:
                h = min(max(h, volume / p.area), 16)
            h = min(h, 90)
            rect = p.minimum_rotated_rectangle
            sides = sorted(np.linalg.norm(np.diff(np.array(rect.exterior.coords)[:3], axis=0), axis=1))
            y = int(year) if year.isdigit() and 1700 < int(year) < 2027 else 0
            roof = "gabled" if p.area > 0.84 * rect.area and not p.interiors and sides[0] < 17 and (use in ("house", "cabin", "shed") or use == "home" and 0 < y < 1962) and not (use == "house" and 1960 < y < 1978 and round(c.x) % 2) else "flat"
            chance = (round(c.x) * 7919 + round(c.y) * 104729) % 9973
            b = {"p": np.round(shapely.get_coordinates(p.exterior)[:-1], 1).tolist()}
            if holes := [np.round(shapely.get_coordinates(r)[:-1], 1).tolist() for r in p.interiors if Polygon(r).area > 25]:
                b["i"] = holes
            b |= {"h": round(h, 1), "f": f, "u": use, "r": roof, "y": y, "m": ""}
            if use in ("house", "cabin"):
                b["m"], b["c"] = "wood" if chance % 5 else "brick", t.get("building:colour") if str(t.get("building:colour", "")).startswith("#") and len(t["building:colour"]) == 7 else PALE[chance % len(PALE)]
            out.append((c.x, c.y, b))
    say("houses", len(out), "from the register", n, "shortened for a way", cut)
    return out


# ---- what is only drawn ----------------------------------------------------------
def drawn(osm, edges):
    """Outlines of what lies on the ground but is not ridden: ways on foot, drives, car parks, pitches, beaches; and apart from those lawns and reeds, which are there only where no trees stand."""
    have = {e["id"] for e in edges}
    out, soft = [], []
    for w in osm.ways:
        t, k = w["t"], w["t"].get("highway")
        if w["id"] in have or k in ("steps", "platform", "corridor", "construction", "proposed", "motorway", "trunk") or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or t.get("indoor") == "yes":
            continue
        wide = width(t) if k in ("footway", "path", "service", "cycleway", "track", "pedestrian") else 0
        if wide:
            c = surface(t)
            out.append((YARD_ASPHALT if c == ROAD and t.get("service") != "parking_aisle" else c, shapely.LineString(w["pts"]).simplify(0.15).buffer(min(wide, 3.0 if t.get("service") == "driveway" else 9) / 2, quad_segs=2)))
    for _, t, g in osm.areas:
        c = None
        if t.get("highway") in ("pedestrian", "footway", "service"):
            c = surface(t)
        elif t.get("amenity") == "parking" and t.get("parking") in (None, "surface", "street_side", "lane"):
            c = YARD_ASPHALT if t.get("surface") not in ("gravel", "fine_gravel", "unpaved", "compacted") else GRAVEL
        elif t.get("leisure") == "pitch":
            c = {"grass": LAWN, "asphalt": YARD_ASPHALT, "sand": SAND, "tartan": RUBBER, "artificial_turf": LAWN}.get(t.get("surface"), LAWN if t.get("sport") in ("soccer", "golf") else GRAVEL)
        elif t.get("leisure") == "track":
            c = RUBBER
        elif t.get("natural") in ("beach", "sand"):
            c = SAND
        elif t.get("golf") in ("green", "fairway", "tee") or t.get("landuse") in ("grass", "village_green") or t.get("leisure") in ("park", "garden"):
            c = LAWN
        elif t.get("natural") == "wetland":
            c = REED
        if c is not None:
            (soft if c in (LAWN, REED) else out).append((c, g.simplify(0.3)))
    return out, soft


# ---- trees ---------------------------------------------------------------------
def trees(c, x0, z0, edge, free, say=print):
    """Trunks where crowns were measured from the air: as x, z, kind, height, crown radius. `free` is where one may stand, every metre of the cell with its margin."""
    rng = np.random.default_rng([abs(x0), abs(z0), int(x0 > 0), int(z0 > 0)])
    n = c["t2"].shape[0]
    tall = np.zeros((n, n), np.float32)
    for k, h in (("t2", 5.5), ("t10", 12.5), ("t15", 17), ("t20", 21.5)):
        tall = np.where(c[k] > 0.45, h, tall)
    # One in each square of a net, moved about within it: wide enough that a block of woods stays light, close enough that crowns touch.
    side = 5.4
    m = int(CELL / side)
    i, j = (v.ravel() for v in np.meshgrid(np.arange(m), np.arange(m)))
    x, z = (i + rng.random(m * m)) * side, (j + rng.random(m * m)) * side
    u, v = ((x + edge) / 2).astype(int), ((z + edge) / 2).astype(int)
    h = tall[v, u]
    ok = (h > 0) & free[(z + edge).astype(int), (x + edge).astype(int)]
    ok &= (h > 6) | (rng.random(len(h)) < 0.6)
    x, z, h, u, v = x[ok], z[ok], h[ok], u[ok], v[ok]
    if not len(x):
        return []
    blot = lambda s: ndimage.gaussian_filter(rng.standard_normal((n // 8 + 1, n // 8 + 1)), s) * s * 3.5
    dry, wet = blot(2.5)[v // 8, u // 8], blot(5)[v // 8, u // 8]
    dense = ndimage.uniform_filter((tall > 0).astype(np.float32), 15)[v, u]
    rocky = ndimage.uniform_filter(c["rock"], 25)[v, u]
    p = np.stack([0.26 + 0.18 * dry + 1.2 * rocky, (0.34 + 0.2 * wet) * np.clip(dense * 1.5 - 0.3, 0.05, 1), 0.24 - 0.1 * dry, 0.04 + 0.05 * (wet > 0.8), 0.14 + 0.35 * (1 - dense)], 1).clip(0.01)
    p = np.cumsum(p / p.sum(1, keepdims=True), 1)
    kind = (rng.random(len(x))[:, None] > p).sum(1).clip(0, 4)
    h = np.maximum(2.5, h * (0.86 + 0.28 * rng.random(len(x))))
    wide = np.array([0.165, 0.14, 0.155, 0.16, 0.2])[kind] * h * (1 + 0.35 * (1 - dense))
    low = (h < 4.5) & (dense < 0.5)
    return [[round(float(a) + x0, 1), round(float(b) + z0, 1), "bush" if w else KINDS[k], round(float(q), 1), round(float(min(r, 5)), 1)] for a, b, k, q, r, w in zip(x, z, kind, h, wide, low)]


def places(osm):
    area, out = border(), []
    shapely.prepare(area)
    for t, p in osm.points:
        k = t.get("place") if t.get("place") in PLACES else t.get("natural") if t.get("natural") in ("bay", "cape", "peak", "strait") else "station" if t.get("railway") == "station" else None
        if k and t.get("name") and shapely.contains_xy(area, *p):
            out.append({"n": t["name"], "x": round(float(p[0]), 1), "z": round(float(p[1]), 1), "k": k})
    for _, t, g in osm.areas:
        k = "bay" if t.get("natural") in ("bay", "strait") else t.get("place") if t.get("place") in PLACES else None
        if k and t.get("name") and area.contains(g.centroid):
            out.append({"n": t["name"], "x": round(g.centroid.x, 1), "z": round(g.centroid.y, 1), "k": k})
    return out
