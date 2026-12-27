"""Ways through houses: gateways to courtyards, streets under an upper storey (tunnel=building_passage).

The house keeps its shape and gets `t`, openings as [ax, az, bx, bz, width, clear height], one for each straight stretch; src/world/passages.ts draws them, and the ground beneath is open.
An area's module may give `CLOSED`, names of houses that stay shut: those whose model by hand has no opening (passages.test.ts names any that are missing).
"""

import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import linemerge, unary_union

SHORT, REACH = 1.8, 1.6  # metres: how far short of the wall a way may end; how far the open ground reaches past it (as in passages.ts)
LEAST = 2.3  # metres: lower than this nobody rides through
CLEAR = {"foot": 2.8, "drive": 3.5}


def tagged(t):
    return t.get("tunnel") == "building_passage" and "highway" in t and t["highway"] != "steps" and t.get("indoor") != "yes"


def polys(g):
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon"]


def spread(whole, end, u):
    """How far the wall a passage opens in goes on to each side of it, measured across the passage: a corner of the house may be nearer than its side."""
    best = min(((LineString(q).distance(Point(end)), q) for r in (whole.exterior, *whole.interiors) for q in zip(r.coords, r.coords[1:])), key=lambda v: v[0])[1]
    across = [(x - end[0]) * -u[1] + (z - end[1]) * u[0] for x, z in best]
    return min(-min(across), max(across))


def sharp(pts, us, wide):
    """Does it turn by more than 66 degrees, or so soon after another turn or the wall that its inner side has no length left?"""
    half = [math.tan(math.acos(min(1, max(-1, u @ v))) / 2) for u, v in zip(us, us[1:])]
    return any(h > 0.65 for h in half) or any(math.dist(p, q) < wide / 2 * (a + b) + 0.5 for p, q, a, b in zip(pts, pts[1:], [0, *half], [*half, 0]))


def cut(buildings, ways, width, num, driven, closed=()):
    """Give houses their openings. `ways`: [(tags, line)]. Returns the ground that they open, and what stays shut as (metres, reason, place). `closed`: names of houses modelled by hand without an opening."""
    solid = [b for b in buildings if b.get("lo", 0) < LEAST]
    shapes = [Polygon(b["p"], b.get("i", [])).buffer(0) for b in solid]
    tree, opened, shut = shapely.STRtree(shapes), [], []
    # Ways that follow each other are one passage, as wide and as high as the least of them.
    lines = linemerge([p for _, p in ways]) if len(ways) > 1 else ways[0][1] if ways else None
    for line in getattr(lines, "geoms", [lines] if lines is not None else []):
        own = [t for t, p in ways if p.intersection(line.buffer(0.01)).length > 0.5 * p.length]
        wide = max(2.2, min(max(width(t) for t in own), 9.0))
        clear = min(min(num(t.get("maxheight")) or 99, num(t.get("height")) or 99) for t in own)
        clear = clear + 0.3 if clear < 20 else CLEAR["drive" if any(driven(t) for t in own) else "foot"]
        for k in tree.query(line, predicate="intersects"):
            b, whole = solid[k], shapes[k]
            inside = whole.intersection(line)
            for part in getattr(inside, "geoms", [inside]):
                if part.geom_type != "LineString" or part.length < 0.5:
                    continue
                where = [round(c) for c in part.centroid.coords[0]]
                pts = [np.array(q) for q in part.simplify(0.4).coords]
                # Some are drawn to a node just short of the wall they come out through.
                for end, back in ((0, 1), (-1, -2)):
                    u = pts[end] - pts[back]
                    out = LineString([pts[end], pts[end] + u / np.hypot(*u) * SHORT]).intersection(whole.boundary)
                    if whole.boundary.distance(Point(pts[end])) > 0.05 and not out.is_empty:
                        pts[end] = np.array(min((q.coords[0] for q in getattr(out, "geoms", [out])), key=lambda q: math.dist(q, pts[end])))
                line_, room = LineString(pts), min(clear, b["h"] - 0.9)
                us = [(q - p) / np.hypot(*(q - p)) for p, q in zip(pts, pts[1:])]
                side = max(polys(whole), key=lambda q: q.intersection(line_).length)
                fits = 2 * min(spread(side, pts[0], us[0]), spread(side, pts[-1], us[-1])) - 0.1
                why = ("ends inside the house" if max(whole.boundary.distance(Point(q)) for q in (pts[0], pts[-1])) > 0.4 else "by hand" if b.get("n") in closed else "too low" if room < LEAST
                       else "bends sharply" if sharp(pts, us, wide)
                       else "along the edge" if line_.buffer(wide / 2, cap_style="flat", join_style="mitre").difference(whole).area > 0.15 * wide * line_.length else "at a corner" if fits < 2 else None)
                if why:
                    shut.append((round(part.length, 1), why, where))
                    continue
                here = min(wide, fits)
                # One entry for each straight stretch; those that follow each other share a point.
                b.setdefault("t", []).extend([*(round(float(v), 2) for v in (*p, *q)), round(here, 1), round(room, 1)] for p, q in zip(pts, pts[1:]))
                beyond = LineString([pts[0] - us[0] * REACH, *pts, pts[-1] + us[-1] * REACH])
                opened.append(beyond.buffer(here / 2, cap_style="flat", join_style="mitre").intersection(whole.buffer(0.05)))
    return unary_union(opened) if opened else Polygon(), sorted(shut, reverse=True)


def fit(edges, buildings, say):
    """A way is no wider in a house than the opening it goes through."""
    rows, found = [r for b in buildings for r in b.get("t", [])], 0
    tree = shapely.STRtree([LineString([r[:2], r[2:4]]).buffer(0.5) for r in rows])
    for e in edges:
        line = LineString(e["p"])
        for k in tree.query(line, predicate="intersects") if "d" not in e else ():
            if e["w"] > rows[k][4] and line.intersection(tree.geometries[k]).length > 0.7 * line.length:
                e["w"], found = rows[k][4], found + 1
    say("ways as narrow as their passage", found)
