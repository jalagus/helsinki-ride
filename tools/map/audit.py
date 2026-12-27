"""Checks a finished map against itself and the open map: what is missing, what stands where people ride, what the tools have no rule for.

    AREA=otaniemi uv run tools/map/audit.py     # one area; MAP_OUT looks at a map built elsewhere
    uv run tools/map/audit.py --all             # every area in area.py, and their counts side by side

Takes some seconds an area. The worst comes first: FAULT must be empty and makes it end with 1; LOOK is for the eye, some of it is as it should be.
Run it after every build, before looking at pictures. `node tools/ride.mjs` then rides every street.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj", "imagecodecs", "tifffile", "contourpy", "pillow"]
# ///
import ast
import gzip
import json
import math
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box

import kinds
from area import AREAS, CACHE, E0, HALF, HERE, HOME, ID, KNOWN, N0, OUT
from compare import ground, metre

HERE_ = Path(__file__).parent
WATER, SOLID = 255, 128
faults = 0


def show(level, title, rows, most=8):
    """Rows are (how bad, what, where); the worst are printed."""
    global faults
    rows = sorted(rows, key=lambda r: -r[0])
    if level == "FAULT":
        faults += len(rows)
    if not rows:
        return
    print(f"{level} {title}: {len(rows)}")
    for bad, what, *at in rows[:most]:
        print(f"    {bad:8.1f}  {what}" + (f"  at {at[0][0]:.0f}, {at[0][1]:.0f}" if at and at[0] is not None else ""))


def local(e):
    x, y = to_gk([p["lon"] for p in e["geometry"]], [p["lat"] for p in e["geometry"]])
    return np.column_stack([np.asarray(x) - E0, N0 - np.asarray(y)])


to_gk = Transformer.from_crs(4326, 3879, always_xy=True).transform
middle = lambda g: g.centroid.coords[0]


TUNNELLED = {"cycleway", "footway", "path", "pedestrian", "residential", "unclassified", "tertiary", "secondary"}


def against_the_map(world, cls, frame):
    """Roads, bridges and water that the open map has and the game has not."""
    streets = {"secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street"}
    ways = [LineString(e["p"]) for e in world["edges"] + world.get("drives", [])]
    tree, decks = STRtree(ways), [Polygon(b["o"]).buffer(3) for b in world["bridges"]]
    deck_tree, solid = STRtree(decks), STRtree([Polygon(b["p"]).buffer(0) for b in world["buildings"]])
    unknown, bare, where, bridges, water, tunnels = Counter(), defaultdict(float), {}, [], [], []
    bores = [Point((u["a"][0] + u["b"][0]) / 2, (u["a"][1] + u["b"][1]) / 2) for u in world.get("under", [])]
    shut = set(getattr(__import__("hand"), "given")("SHUT"))
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t = e.get("tags", {})
        if t.get("natural") == "water" and t.get("intermittent") != "yes" and "amenity" not in t and t.get("water") != "reflecting_pool":
            rings = [e] if e["type"] == "way" else [m for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry")]
            for r in rings:
                if len(r.get("geometry", [])) > 3:
                    g = Polygon(local(r)).buffer(0).intersection(frame)
                    q = g.representative_point() if g.area > 150 else None
                    if q and cls(q.x, q.y) != WATER:
                        water.append((g.area, f"m2 of water that is land: {t.get('name') or t.get('water') or 'no name'}", (q.x, q.y)))
            continue
        kind = t.get("highway")
        if e["type"] != "way" or not kind or len(e.get("geometry", [])) < 2:
            continue
        line = LineString(local(e))
        if kind not in kinds.KNOWN | kinds.NOTHING | kinds.AS.keys():
            unknown[kind] += line.length
        game = kinds.AS.get(kind, kind)
        # One being built has its kind elsewhere. Passages through houses stay closed: their walls have no openings.
        if t.get("tunnel") == "yes" and (t.get("construction") if kind == "construction" else kind) in TUNNELLED and t.get("indoor") != "yes" and t.get("access") not in ("private", "no") and frame.contains(line) and e["id"] not in shut:
            if all(q.distance(line) > 12 for q in bores):
                tunnels.append((line.length, f"m of {t.get('name') or kind}, way {e['id']}", middle(line)))
        if not frame.contains(line) or t.get("tunnel") not in (None, "no") or e["id"] in shut:
            continue
        # On Lauttasaari nobody drives on the motorway.
        if (game in streets or game.startswith("motorway") and not HOME) and t.get("area") != "yes":
            near = tree.query(line, predicate="dwithin", distance=4)
            gone = line.difference(shapely.union_all([ways[i].buffer(4) for i in near])) if len(near) else line
            under = sum(gone.intersection(solid.geometries[i]).length for i in solid.query(gone, predicate="intersects"))
            # A street that the edge of the map cuts, or that only the next map joins to the rest, is left out on purpose.
            if gone.length - under > 1 and cls(*middle(gone)) != WATER and (kind not in ("residential", "service") or max(map(abs, middle(gone))) < HALF - 100):
                name = f"{t.get('name', 'no name')} ({kind})"
                bare[name] += gone.length - under
                where.setdefault(name, middle(gone))
        if t.get("bridge") not in (None, "no") and line.length > 8 and game in streets | {"motorway", "motorway_link", "cycleway"}:
            if not any(decks[i].intersection(line).length > 0.6 * line.length for i in deck_tree.query(line, predicate="intersects")):
                bridges.append((line.length, f"m of bridge without a deck: {t.get('name', 'no name')} ({kind})", middle(line)))
    show("FAULT", "kinds of ways without a rule in kinds.py, metres", [(v, k) for k, v in unknown.items()])
    show("FAULT", "streets of the map without a way in the game, metres", [(v, k, where[k]) for k, v in bare.items() if v > 100])
    show("FAULT", "bridges without a deck", bridges)
    show("LOOK", "mapped tunnels without a bore (BORES in the area's module): the road above sags, or the way ends at a wall", tunnels, 20)
    show("LOOK" if HOME else "FAULT", "ponds and streams that are land", water)


def in_the_way(world, cls):
    """What stands where the bike goes, and houses that stand in each other."""
    edges = [e for e in world["edges"] if "d" not in e and not e.get("t")]
    lines = [LineString(e["p"]) for e in edges]
    label = lambda i: edges[i].get("n") or edges[i]["k"]
    room = [q.buffer(min(e["w"] * 0.28, 2) + 0.3, cap_style="flat") for q, e in zip(lines, edges)]
    rooms = STRtree(room)
    houses = [Polygon(b["p"], b.get("i", [])).buffer(0) for b in world["buildings"]]
    low = [not b.get("lo") for b in world["buildings"]]
    # What a way has to go round: the house without its passages.
    solid = [g.difference(shapely.union_all([LineString([t[:2], t[2:4]]).buffer(t[4] / 2 + 0.05, cap_style="square") for t in b["t"]])) if b.get("t") else g for g, b in zip(houses, world["buildings"])]
    tree = STRtree(houses)
    show("FAULT", "ways through a house, metres", [(m, f"{label(i)} through {world['buildings'][j].get('n') or 'a house'}", middle(q.intersection(solid[j])))
                                                  for i, q in enumerate(lines) for j in tree.query(q, predicate="intersects") if low[j] and (m := q.intersection(solid[j]).length) > 1])
    walls = [LineString(b["p"]) for b in world["barriers"] if b["k"] != "gate" and len(b["p"]) > 1]
    wall_tree = STRtree(walls)
    show("FAULT", "fences, hedges and walls across a way, metres", [(m, label(i), middle(walls[j].intersection(room[i]))) for i, q in enumerate(lines)
                                                                   for j in wall_tree.query(q, predicate="crosses") if (m := walls[j].intersection(room[i]).length) > 0.05])

    def inside(p):
        k = rooms.query(Point(p), predicate="within")
        return max(((room[i].boundary.distance(Point(p)), label(i)) for i in k), default=None)
    show("LOOK" if HOME else "FAULT", "trunks where one rides, metres in", [(q[0], f"{t[2]} by {q[1]}", t[:2]) for t in world["trees"] if t[2] not in ("bush", "log") and (q := inside(t[:2]))])
    small = [(k, p) for k in ("lamps", "benches", "bins", "shelters") for p in world[k]]
    show("LOOK", "furniture where one rides (the game moves some of it)", [(q[0], f"{k} by {q[1]}", p[:2]) for k, p in small if (q := inside(p[:2]))], 4)
    show("LOOK", "furniture in the water or in a house", [(1, f"{k} in {'the water' if cls(*p[:2]) == WATER else 'a house'}", p[:2]) for k, p in small if cls(*p[:2]) >= SOLID], 4)
    both = []
    for i, p in enumerate(houses):
        for j in tree.query(p, predicate="intersects"):
            a, b = world["buildings"][i], world["buildings"][j]
            if j > i and low[i] and low[j] and a.get("g", -1) != b.get("g", -2):
                m = p.intersection(houses[j]).area
                if m > 4 and m > 0.15 * min(p.area, houses[j].area):
                    both.append((m, f"m2 shared by {a.get('n') or 'a house'} and {b.get('n') or 'a house'}", middle(p.intersection(houses[j]))))
    show("FAULT", "houses that stand in each other", both)
    names = Counter(b["n"] for b in world["buildings"] if b.get("n"))
    show("LOOK", "one name on many buildings", [(n, k) for k, n in names.items() if n > 3], 5)
    tracks = [LineString(r["p"]) for r in world.get("rails", [])]
    show("FAULT", "tram track in or against a house", [(1.4 - houses[j].distance(q), world["buildings"][j].get("n") or "a house", middle(houses[j])) for q in tracks for j in tree.query(q, predicate="dwithin", distance=1.4) if low[j]])
    show("LOOK", "tram tracks that end inside the map", [(HALF - max(map(abs, p)), "metres from its edge", p) for q in tracks for p in (q.coords[0], q.coords[-1]) if max(map(abs, p)) < HALF - 40])


def by_hand(world):
    """What was set by hand and hits nothing any more."""
    from hand import given, sights
    lost = []
    ids = {e["id"] for e in json.loads((CACHE / "osm.json").read_text())["elements"]}
    for name in ("REDRAWN", "MOVED", "WIDTHS", "SHUT", "OWN_STEPS", "OWN_FENCES"):
        lost += [(1, f"{name}: way {i} is not in the map data") for i in given(name) if isinstance(i, int) and i > 0 and i not in ids]
    houses = [Polygon(b["p"]).buffer(0.3) for b in world["buildings"]]
    if not HOME:
        lost += [(1, f"{k}: no building there", (q[-2] if k == "NAMES" else q[0], q[-1] if k == "NAMES" else q[1])) for k in ("NAMES", "FACTS") for q in given(k)
                 if not any(h.contains(Point(q[1], q[2]) if k == "NAMES" else Point(q[0], q[1])) for h in houses)]
        have = {b.get("n") for b in world["buildings"]}
        lost += [(1, f"NAMES: {n!r} is on no building") for n, *_ in sights.NAMES if n not in have]
    show("FAULT", "set by hand, but nothing is there", lost)
    have = STRtree([Point(t[:2]) for t in world["trees"]])
    trees = [t for t in given("TREES")]
    show("FAULT", "trees set by hand that a later rule took away", [(1, f"TREES: {t[2]}", t[:2]) for t in trees if not len(have.query(Point(t[:2]), predicate="dwithin", distance=0.3))])


def the_ground(world, g, cls):
    """Shapes of the ground that no street or square has: humps, lumps, heaps; and heights that a city has measured."""
    from hand import given
    size = g["heights"].shape[0]
    k = np.arange(4 * (size - 1)) / 4
    i = np.minimum(k.astype(int), size - 2)
    t = k - i
    y = g["heights"] / 500 - 5
    row = y[i] * (1 - t)[:, None] + y[i + 1] * t[:, None]
    c = row[:, i] * (1 - t) + row[:, i + 1] * t + metre(g["fine cells"], g["fine heights"], size) / 100
    n = c.shape[0]
    at = lambda x, z: c[np.clip(np.round(np.asarray(z) + HALF).astype(int), 0, n - 1), np.clip(np.round(np.asarray(x) + HALF).astype(int), 0, n - 1)]
    decks = STRtree([Polygon(b["o"]).buffer(14) for b in world["bridges"]])
    drops = [LineString(p) for p in world.get("drops", []) if len(p) > 1]
    cuts, bores = STRtree(drops), STRtree([LineString([u["a"][:2], u["b"][:2]]).buffer(u["w"] + 14) for u in world.get("under", [])])

    def apart(rows, much):
        out = []
        for r in sorted(rows, key=lambda r: -r[0]):
            if all(math.dist(r[2], q[2]) > much for q in out):
                out.append(r)
        return out
    rises = []
    for e in world["edges"] + world.get("drives", []):
        q = LineString(e["p"])
        if "d" in e or e.get("t") or e["k"] in ("steps", "path") or q.length < 8 or len(bores.query(q, predicate="intersects")):
            continue
        s = np.arange(0, q.length, 1.0)
        p = shapely.get_coordinates(shapely.line_interpolate_point(q, s))
        h = at(*p.T)
        for m in range(2, len(s) - 2):
            a, b = max(0, m - 15), min(len(s), m + 16)
            up = min(h[m] - h[a:m].min(), h[m] - h[m + 1:b].min())
            if up > 1.5 and h[m] == h[a:b].max():
                under = len(decks.query(Point(p[m]), predicate="intersects")) > 0
                rises.append((float(up), f"{e.get('n') or e['k']}{', at a bridge' if under else ''}", tuple(p[m])))
    rises = apart(rises, 15)
    show("FAULT", "humps in a way at a bridge, up and down again within 15 m, metres high", [r for r in rises if "bridge" in r[1]])
    show("LOOK", "the same away from bridges", [r for r in rises if "bridge" not in r[1]])
    # A way that hangs down a bank or over a wall on one side.
    hangs, paved_ = [], np.isin(g["surface"], [1, 2, 3, 4, 13])
    for e in world["edges"]:
        q = LineString(e["p"])
        if "d" in e or e.get("t") or e["k"] in ("steps", "path", "track") or q.length < 4:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(q, np.arange(1, q.length - 1, 1.0)))
        v = np.gradient(p, axis=0) if len(p) > 1 else np.array([[1.0, 0.0]])
        v = v / np.maximum(np.linalg.norm(v, axis=1), 1e-6)[:, None]
        side = np.arange(-e["w"] / 2, e["w"] / 2 + 0.01, 0.5)
        x, z = p[:, :1] - v[:, 1:] * side, p[:, 1:] + v[:, :1] * side
        inside = (np.abs(x) < HALF - 2) & (np.abs(z) < HALF - 2)
        h = np.where(inside, at(np.clip(x, -HALF + 2, HALF - 2), np.clip(z, -HALF + 2, HALF - 2)), np.nan)
        hard = paved_[np.clip((z + HALF).astype(int), 0, 2 * HALF - 1), np.clip((x + HALF).astype(int), 0, 2 * HALF - 1)]
        fall = np.where(hard[:, 2:] & hard[:, :-2], np.abs(h[:, 2:] - h[:, :-2]), 0)
        for m in np.flatnonzero(np.nan_to_num(fall).max(1) > 0.67) if fall.size else []:
            if not len(decks.query(Point(p[m]), predicate="dwithin", distance=2)) and not len(bores.query(Point(p[m]), predicate="dwithin", distance=4)):
                hangs.append((float(np.nanmax(fall[m])), e.get("n") or e["k"], tuple(p[m])))
    show("LOOK", "ways steeper than 1 in 1.5 across, inside their own width, metres in one", apart(hangs, 12), 12)
    # Lumps and pits in paving, away from walls.
    paved = np.isin(g["surface"], [1, 2, 3, 4, 13])[:n, :n]
    off = np.zeros_like(c)
    for d in ((0, 3), (3, 0)):
        back = (-d[0], -d[1])
        a, b = np.roll(c, d, (0, 1)), np.roll(c, back, (0, 1))
        ok = paved & np.roll(paved, d, (0, 1)) & np.roll(paved, back, (0, 1)) & (np.sign(c - a) == np.sign(c - b))
        off = np.maximum(off, np.where(ok, np.minimum(np.abs(c - a), np.abs(c - b)), 0))
    lumps = []
    for j, i in np.argwhere(off > 0.35):
        x, z = float(i - HALF), float(j - HALF)
        if max(abs(x), abs(z)) < HALF - 5 and not len(cuts.query(Point(x, z), predicate="dwithin", distance=3)) and not len(decks.query(Point(x, z), predicate="intersects")):
            lumps.append((float(off[j, i]), "against both sides at 3 m", (x, z)))
    show("LOOK", "lumps and pits in paving, metres; walled ramps are among them", apart(lumps, 12))
    # What a drawing or a rule leaves behind: the same wall twice, a carport on a lawn, grass on a jetty.
    lines = [LineString(b["p"]) for b in world["barriers"] if b["k"] == "wall" and len(b["p"]) > 1]
    tree, twice = STRtree(lines), []
    for i, q in enumerate(lines):
        for j in tree.query(q, predicate="dwithin", distance=0.6):
            if j > i and (both := q.intersection(lines[j].buffer(0.6, cap_style="flat"))).length > 3 and both.centroid.distance(lines[j]) > 0.05:
                twice.append((both.length, "metres", middle(both)))
    show("LOOK", "one wall drawn twice, under 0.6 m apart", twice)
    show("LOOK", "carports without a floor", [(Polygon(r["p"]).area, "m2", middle(Polygon(r["p"]))) for r in world.get("roofs", []) if r["k"] in ("carport", "roof") and cls(*middle(Polygon(r["p"]))) in (0, 6, 7, 8)])
    from scipy import ndimage
    water = g["surface"] == WATER
    open_ = lambda m, k: ndimage.binary_opening(m, np.ones((k, k), bool))
    narrow = np.isin(g["surface"], [6, 7]) & ~open_(~water, 6)
    marks, _ = ndimage.label(narrow, np.ones((3, 3)))
    size_ = np.bincount(marks.ravel())
    piers = STRtree([Polygon(p).buffer(1.5) for p in world["piers"]])
    big = [k for k in np.flatnonzero(size_ > 12) if k]
    where = ndimage.center_of_mass(narrow, marks, big) if big else []
    show("LOOK", "grass on a strip under 6 m wide beside a pier", [(float(size_[k]), "m2", (i - HALF, j - HALF)) for k, (j, i) in zip(big, where) if len(piers.query(Point(i - HALF, j - HALF), predicate="dwithin", distance=4))])
    # A street must not hang on the bank beneath the end of a bridge: seen from below it is asphalt with lane paint running down into the sea.
    steep, hang = np.hypot(*np.gradient(c[:n, :n])) > 0.35, []
    for b in world["bridges"]:
        o, line = Polygon(b["o"]).buffer(0), LineString([p[:2] for p in b["p"]])
        x0, z0, x1, z1 = (int(math.floor(v)) for v in o.bounds)
        x, z = np.meshgrid(np.arange(max(x0, -HALF), min(x1, HALF - 2) + 1), np.arange(max(z0, -HALF), min(z1, HALF - 2) + 1))
        if not x.size:
            continue
        k = np.array([line.project(Point(p[:2])) for p in b["p"]])
        s = shapely.line_locate_point(line, shapely.points(x + 0.5, z + 0.5))
        deck = np.interp(s, np.sort(k), np.array([p[2] for p in b["p"]])[np.argsort(k)])
        cell = (np.clip(z + HALF, 0, n - 1), np.clip(x + HALF, 0, n - 1))
        bad = shapely.contains_xy(o, x + 0.5, z + 0.5) & (deck - c[cell] > 0.7) & steep[cell] & paved[cell] & (np.minimum(s, line.length - s) < 12)
        if bad.sum() > 15:
            hang.append((float(bad.sum()), "square metres", (float(x[bad].mean()), float(z[bad].mean()))))
    show("LOOK", "paving on the bank beneath the end of a bridge", hang)
    # Trees on asphalt: then the plot is wrong, not the wood.
    many = Counter((int(t[0] // 20), int(t[1] // 20)) for t in world["trees"] if t[2] not in ("bush", "log", "snag") and cls(*t[:2]) == 13)
    show("LOOK", "trees on yard asphalt, 5 or more in 20 m", [(v, "trees", (a * 20 + 10, b * 20 + 10)) for (a, b), v in many.items() if v > 4])
    rims, tracks = [Polygon(q[0]).exterior.buffer(1.5) for q in given("DUG")], [LineString(r["p"]).buffer(1.5) for r in world.get("rails", [])]
    show("LOOK", "retaining walls made by a correction or beside a track, metres", [(q.length, what, middle(q)) for q in drops if q.length > 1 for what, some in (("edge of a DUG", rims), ("track", tracks)) if any(r.intersection(q).length > 0.6 * q.length for r in some)])
    if "espoo" in HERE.sources:
        import espoo
        p = espoo.surveyed()
        p = p[(np.abs(p[:, 0]) < HALF - 2) & (np.abs(p[:, 1]) < HALF - 2)]
        inside = shapely.contains_xy(Polygon(KNOWN).buffer(-4), p[:, 0], p[:, 1]) if KNOWN else np.ones(len(p), bool)
        p = p[inside & np.array([cls(x, z) != WATER for x, z in p[:, :2]])]
        d = at(p[:, 0], p[:, 1]) - p[:, 2]
        print(f"     heights measured by the city: {len(p)}, off by more than 0.3 m {np.mean(np.abs(d) > 0.3):.1%}, by more than 1.2 m {np.mean(np.abs(d) > 1.2):.1%}")
        show("LOOK", "ground that is not as the city measured it, metres", apart([(abs(float(d[m])), "too high" if d[m] > 0 else "too low", tuple(p[m, :2])) for m in np.flatnonzero(np.abs(d) > 1.2) if not len(decks.query(Point(p[m, :2]), predicate="intersects"))], 25), 12)


def in_the_dark(world, g):
    """Squares and tram stops with no lamp near."""
    from scipy import ndimage
    lamps = STRtree([Point(p[:2]) for p in world["lamps"] + world.get("hung", [])])
    near = lambda x, z: float(lamps.geometries[lamps.nearest(Point(x, z))].distance(Point(x, z)))
    marks, _ = ndimage.label(np.isin(g["surface"], [3, 4, 15]))
    size, rows = np.bincount(marks.ravel()), []
    for k, cut in enumerate(ndimage.find_objects(marks), 1):
        if size[k] >= 300:
            deep = ndimage.distance_transform_edt(marks[cut] == k)
            j, i = np.unravel_index(deep.argmax(), deep.shape)
            x, z = i + cut[1].start - HALF, j + cut[0].start - HALF
            if deep.max() >= 4 and (d := near(x, z)) > 22:
                rows.append((d, f"m to a lamp, {size[k]} m2", (x, z)))
    show("LOOK", "dark squares", rows)
    show("LOOK", "dark tram stops, metres to a lamp", [(d, name or "a stop", p.coords[0]) for r in world.get("rails", []) for s, name in r["s"] for p in [LineString(r["p"]).interpolate(s)] if (d := near(p.x, p.y)) > 18])


def far_heights(world, heights):
    """The land across the border, as the far shore has it, against the map's own ground at its edge."""
    far = world["far"]
    code = np.frombuffer(far["ground"].encode(), np.uint8).astype(int)
    code = np.where(code > 92, code - 1, code) - 55
    y = (np.sign(code) * code ** 2 / 78).reshape(far["h"] + 1, far["w"] + 1)
    off = []
    for j, i in np.argwhere(code.reshape(y.shape) > 0):
        x, z = far["x"] + i * far["step"], far["z"] + j * far["step"]
        if HALF - 25 <= max(abs(x), abs(z)) <= HALF and not (KNOWN and not Polygon(KNOWN).buffer(-30).contains(Point(x, z))):
            own = heights[round((z + HALF) / 4), round((x + HALF) / 4)] / 500 - 5
            if own > 1:
                off.append((abs(own - y[j, i]), (x, z)))
    if len(off) > 20 and (wrong := float(np.median([o for o, _ in off]))) > 1.5:
        show("FAULT", "the far shore does not fit the map: metres between them, half are worse", [(wrong, "median along the edge")])


# Lists of positions in tools that serve every area, where a comment or a rule says whose they are.
ALLOWED = {"build.py": 40, "far.py": 6, "underpass.py": 99, "reference.py": 6, "seen.py": 99, "fetch.py": 12}
OWN = {"bjerges.py", "brook.py", "cafe.py", "church.py", "lauttis.py", "manor.py", "sights.py", "kasinonranta.py", "blank.py", "area.py", "museums.py", "lehtisaari.py", "pyrkka.py"}


def shared_places():
    """Pairs of numbers that look like positions in the shared tools: a place of one area must not be in them."""
    found = []
    for path in sorted(HERE_.glob("*.py")):
        if path.name in OWN or path.stem in AREAS or re.match(r"(keilaniemi|otaniemi|munkkiniemi)", path.stem):
            continue
        n, first = 0, None
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Tuple) and len(node.elts) >= 2:
                v = [q.operand if isinstance(q, ast.UnaryOp) else q for q in node.elts[:2]]
                if all(isinstance(q, ast.Constant) and isinstance(q.value, (int, float)) and 100 < abs(q.value) < 2000 for q in v):
                    n, first = n + 1, first or node.lineno
        if n > ALLOWED.get(path.name, 0):
            found.append((n, f"pairs like positions in {path.name}, first in line {first}, {ALLOWED.get(path.name, 0)} known"))
    show("LOOK", "places of one area in shared tools?", found)


def ruleless(world):
    """What the data says in words that no tool here reads, by size."""
    text = "\n".join(p.read_text() for p in HERE_.glob("*.py"))
    size, where = defaultdict(float), {}
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t, g = e.get("tags", {}), e.get("geometry")
        if e["type"] != "way" or not g or len(g) < 4 or g[0] != g[-1]:
            continue
        for k in ("natural", "landuse", "leisure"):
            if k in t and f'"{t[k]}"' not in text and t[k] not in ("residential", "tree_row", "coastline"):
                p = Polygon(local(e)).buffer(0).intersection(box(-HALF, -HALF, HALF, HALF))
                size[f"{k}={t[k]}"] += p.area
                if p.area > 0:
                    where.setdefault(f"{k}={t[k]}", middle(p))
    show("LOOK", "areas of a kind that no tool knows, m2", [(v, k, where[k]) for k, v in size.items() if v > 400], 6)


def counts(world):
    """How much there is of everything; an area where a number is far from the others lacks a layer or a rule."""
    land = 4 * HALF * HALF if KNOWN is None else Polygon(KNOWN).area
    c = {k: len(world.get(k) or []) for k in ("buildings", "trees", "lamps", "benches", "bins", "shelters", "cars", "barriers", "steps", "yards", "bridges", "drives", "ponds", "roofs", "rails", "hung")}
    c["ways km"] = round(sum(LineString(e["p"]).length for e in world["edges"]) / 1000)
    c["named %"] = round(100 * sum("n" in e for e in world["edges"]) / len(world["edges"]))
    return c | {"km2": round(land / 1e6, 1)}


def main():
    try:
        world = json.loads(gzip.decompress((OUT / "world.json.gz").read_bytes()))
        g = ground(gzip.decompress((OUT / "ground.bin.gz").read_bytes()), HALF)
    except FileNotFoundError:
        print(f"== {ID}\nFAULT not built: {OUT}")
        return 1
    surface = g["surface"]
    cls = lambda x, z: int(surface[min(2 * HALF - 1, max(0, int(math.floor(z + HALF)))), min(2 * HALF - 1, max(0, int(math.floor(x + HALF))))])
    print(f"== {ID}")
    frame = (Polygon(KNOWN) if KNOWN else box(-HALF, -HALF, HALF, HALF)).buffer(-10)
    against_the_map(world, cls, frame)
    in_the_way(world, cls)
    by_hand(world)
    the_ground(world, g, cls)
    in_the_dark(world, g)
    far_heights(world, g["heights"])
    if "--all" not in sys.argv:
        ruleless(world)
        shared_places()
        if not HERE.sources and not (CACHE / "requests.json").exists():
            print("LOOK nobody noted what fetch.py asked for: run it once")
    print(f"{faults} faults")
    print("COUNTS", json.dumps(counts(world)))
    return int(faults > 0)


if __name__ == "__main__":
    if "--all" not in sys.argv:
        sys.exit(main())
    rows, worst = {}, 0
    for a in AREAS:
        run = subprocess.run([sys.executable, __file__], env={**os.environ, "AREA": a}, capture_output=True, text=True)
        *lines, last = run.stdout.rstrip().splitlines() or [""]
        print("\n".join(lines), run.stderr[-1500:], sep="\n")
        worst = max(worst, run.returncode)
        if last.startswith("COUNTS"):
            rows[a] = json.loads(last[7:])
    print("How much there is of each, and per km2:")
    print(f"{'':12}" + "".join(f"{a:>20}" for a in rows))
    for k in next(iter(rows.values()), {}):
        print(f"{k:12}" + "".join(f"{r.get(k, 0):>10}{r.get(k, 0) / r['km2']:>10.0f}" if k not in ("km2", "named %") else f"{r.get(k, 0):>10}{'':10}" for r in rows.values()))
    sys.exit(worst)
