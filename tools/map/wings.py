"""Pitched roofs over outlines that are no rectangle: L, T and U shapes, crosses, blocks round a yard.

The outline is taken apart into overlapping wings, each gets its own roof, and what lies highest is what one sees: valleys and ridges come out by themselves.
`lay()` returns the faces for src/world/buildings.ts to draw, or None where no wings are found (skewed or round outlines): those stay flat.
"""
import math

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

LEAST = 3.2  # metres: anything narrower is a bay or a porch, not a wing
WIDEST = 17.0  # metres: no ordinary pitched roof spans more
# What the open map calls roofs, as one of the shapes that are drawn; others are guessed as if nothing was said.
SHAPES = {"flat": "flat", **dict.fromkeys(("gabled", "saltbox", "skillion", "gabled_height_moved", "double_saltbox", "quadruple_saltbox", "gambrel", "cross_gabled", "side_gabled"), "gabled"),
          **dict.fromkeys(("hipped", "side_hipped", "pyramidal", "half-hipped", "mansard", "hipped-and-gabled"), "hipped")}
PITCH = {"home": 0.34, "shed": 0.3}  # as in buildings.ts; 0.62 for all others


def polys(g):
    return [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.geom_type == "Polygon" and q.area > 1e-4]


def direction(p):
    """The way most of the outline runs, within a quarter turn, in degrees."""
    d = np.concatenate([np.diff(np.array(r.coords), axis=0) for r in (p.exterior, *p.interiors)])
    l, a = np.hypot(*d.T), np.arctan2(d[:, 1], d[:, 0]) * 4
    return math.degrees(math.atan2((l * np.sin(a)).sum(), (l * np.cos(a)).sum())) / 4


def steps(v, apart=0.7):
    out = []
    for x in np.sort(v):
        if not out or x - out[-1][-1] > apart:
            out.append([])
        out[-1].append(x)
    return [float(np.mean(q)) for q in out]


def rectangles(p):
    """The fewest wings that make up an outline whose sides run along the axes: [(x0, y0, x1, y1)]."""
    c = np.concatenate([np.array(r.coords) for r in (p.exterior, *p.interiors)])
    xs, ys = steps(c[:, 0]), steps(c[:, 1])
    if not (2 <= len(xs) <= 26 and 2 <= len(ys) <= 26):
        return []
    full = np.array([[p.intersection(box(a, u, b, v)).area > 0.6 * (b - a) * (v - u) for a, b in zip(xs, xs[1:])] for u, v in zip(ys, ys[1:])])
    found = []
    for i in range(len(xs) - 1):
        for k in range(i + 1, len(xs)):
            rows, j = full[:, i:k].all(1), 0
            while j < len(rows):
                e = j
                while e < len(rows) and rows[e]:
                    e += 1
                if e == j:
                    j += 1
                    continue
                # Only those that cannot grow sideways.
                if not (i and full[j:e, i - 1].all()) and not (k < len(xs) - 1 and full[j:e, k].all()) and min(xs[k] - xs[i], ys[e] - ys[j]) >= LEAST:
                    found.append((xs[i], ys[j], xs[k], ys[e]))
                j = e
    # Take the one that covers most of what is left, until little is.
    out, left = [], p
    while found and len(out) < 9:
        best = max(found, key=lambda r: left.intersection(box(*r)).area)
        if left.intersection(box(*best)).area < max(6, 0.03 * p.area):
            break
        out.append(best)
        left = left.difference(box(*best).buffer(0.05))
    return out


def planes(r, others, hip, over, pitch):
    """The faces of one wing's roof: outline and (a, b, c), for the height a x + b y + c above the top of the walls."""
    x0, y0, x1, y1 = r
    if x1 - x0 < y1 - y0:
        turned = planes((y0, x0, y1, x1), [(b0, a0, b1, a1) for a0, b0, a1, b1 in others], hip, over, pitch)
        return [(Polygon([(y, x) for x, y in q.exterior.coords]), (b, a, c)) for q, (a, b, c) in turned]
    m, wide = (y0 + y1) / 2, y1 - y0
    if hip:
        X0, X1, Y0, Y1, d = x0 - over, x1 + over, y0 - over, y1 + over, wide / 2 + over
        return [(Polygon([(X0, Y0), (X1, Y0), (X1 - d, m), (X0 + d, m)]), (0, pitch, -pitch * y0)), (Polygon([(X0, Y1), (X1, Y1), (X1 - d, m), (X0 + d, m)]), (0, -pitch, pitch * y1)),
                (Polygon([(X0, Y0), (X0, Y1), (X0 + d, m)]), (pitch, 0, -pitch * x0)), (Polygon([(X1, Y0), (X1, Y1), (X1 - d, m)]), (-pitch, 0, pitch * x1))]
    ends = [x0 - over, x1 + over]
    for a0, b0, a1, b1 in others:
        # A wing that runs into a broader one across its end stops below the ridge of that.
        if b1 - b0 > a1 - a0 and b0 < y0 + 0.8 and b1 > y1 - 0.8 and (round(a1 - a0, 1), round(b1 - b0, 1), a0 + b0) > (round(wide, 1), round(x1 - x0, 1), x0 + y0):
            for k, e in enumerate((x0, x1)):
                if abs((a0, a1)[k] - e) < 0.8:
                    ends[k] = (a0 + a1) / 2
    return [(box(ends[0], y0 - over, ends[1], m), (0, pitch, -pitch * y0)), (box(ends[0], m, ends[1], y1 + over), (0, -pitch, pitch * y1))]


def higher(f, g):
    """Where plane f lies above plane g, as a very large square; all or nothing where they are parallel."""
    a, b, c = (u - v for u, v in zip(f, g))
    n = math.hypot(a, b)
    if n < 1e-9:
        return box(-1e4, -1e4, 1e4, 1e4) if c > 1e-6 else Polygon()
    a, b, c, far = a / n, b / n, c / n, 1e4
    x, y = -a * c, -b * c
    return Polygon([(x - b * far, y + a * far), (x + b * far, y - a * far), (x + (b + a) * far, y + (b - a) * far), (x + (a - b) * far, y + (a + b) * far)])


def apart(outline, holes):
    """The outline turned so that its sides run along the axes, by how much, and its wings; None if wings do not make up the outline."""
    p = Polygon(outline, holes).buffer(0)
    if p.geom_type != "Polygon" or p.is_empty:
        return None
    turn = direction(p)
    q = affinity.rotate(p, -turn, origin=(0, 0))
    r = rectangles(q)
    if not r:
        return None
    whole = unary_union([box(*v) for v in r])
    if q.difference(whole.buffer(0.4)).area > 0.07 * q.area or whole.difference(q.buffer(0.4)).area > 0.07 * q.area:
        return None
    return q, turn, r


def fits(outline, holes=()):
    """Can this outline carry a pitched roof: is it made of wings, and none too broad?"""
    a = apart(outline, holes)
    return a is not None and max(min(x1 - x0, y1 - y0) for x0, y0, x1, y1 in a[2]) < WIDEST


def lay(outline, holes, shape, over, pitch):
    """{"t": faces of the roof as [[x, z, metres above the walls]], "g": walls above the eaves as [x, z, height, x, z, height], "e": the edge of the roof, the same way}, or None."""
    found = apart(outline, holes)
    if found is None:
        return None
    q, turn, r = found
    eave = q.buffer(over, join_style="mitre", mitre_limit=2.5).buffer(0)
    every = [(f, h, k) for k, v in enumerate(r) for f, h in planes(v, r[:k] + r[k + 1:], shape == "hipped", over, pitch)]
    faces = []
    for i, (f, h, k) in enumerate(every):
        f = f.intersection(eave)
        for j, (g, o, n) in enumerate(every):
            if n != k and not f.is_empty:
                same = max(abs(a - b) for a, b in zip(o, h)) < 1e-6
                f = f.difference(g if same and j < i else g.intersection(higher(o, h)))
        faces += [(w, h) for v in polys(f) for w in polys(v.buffer(-0.01, join_style="mitre").buffer(0.01, join_style="mitre")) if w.area > 0.05]
    # What no wing covers, a bay or a skewed end, lies level with the eaves.
    rest = eave.difference(unary_union([f.buffer(0.02) for f, _ in faces]))
    # They reach a little under the slopes beside them, or a slit stays open between the two.
    faces += [(w, (0, 0, -over * pitch)) for v in polys(rest.buffer(-0.03)) for w in polys(v.buffer(0.06, join_style="mitre").intersection(eave)) if w.area > 0.05]
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    back = lambda x, y, h: [round(x * c - y * s, 2), round(x * s + y * c, 2), round(h, 2)]
    out = [[back(x, y, a * x + b * y + d) for x, y in piece.exterior.coords[:-1]] for f, (a, b, d) in faces for piece in ([f] if not f.interiors else polys(shapely.constrained_delaunay_triangles(f)))]
    tree = shapely.STRtree([f for f, _ in faces])

    def along(rings, least):
        """The height of the roof along lines, cut where it bends."""
        got = []
        for ring in rings:
            for u, v in zip(ring.coords, ring.coords[1:]):
                line = LineString([u, v])
                for k in tree.query(line, predicate="intersects"):
                    f, (a, b, d) = faces[k]
                    part = f.intersection(line)
                    for g in getattr(part, "geoms", [part]):
                        if g.geom_type != "LineString" or g.length < 0.03:
                            continue
                        e = sorted((g.coords[0], g.coords[-1]), key=lambda z: Point(u).distance(Point(z)))
                        h = [max(least, a * x + b * y + d) for x, y in e]
                        if least < 0 or max(h) > 0.05:
                            got.append(back(*e[0], h[0]) + back(*e[1], h[1]))
        return got
    rim = polys(eave.buffer(-0.012, join_style="mitre"))
    return {"t": out, "g": along((q.exterior, *q.interiors), 0), "e": along([r for w in rim for r in (w.exterior, *w.interiors)], -9)}
