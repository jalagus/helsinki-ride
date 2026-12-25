"""Rounding of drawn lines and of the corners where surfaces meet.

OpenStreetMap ways are a few points joined by straight lines, and two strips of
asphalt that cross leave a square corner. Real ones are laid in curves.
"""
import math
from collections import defaultdict

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Polygon

MOST = 1.3  # metres a rounded line may leave the drawn one


def bend(a, b, c, radius, room_a, room_c):
    """Points of a curve that replaces the corner at b, or None if it is nearly straight. The middle one is the curve's middle."""
    u, v = a - b, c - b
    lu, lv = np.linalg.norm(u), np.linalg.norm(v)
    if lu < 0.3 or lv < 0.3:
        return None
    turn = math.pi - math.acos(float(np.clip(np.dot(u, v) / lu / lv, -1, 1)))
    if turn < math.radians(4) or turn > math.radians(165):
        return None
    t = min(radius * math.tan(turn / 2), 2 * MOST / math.sin(turn / 2), room_a * lu, room_c * lv)
    if t < 0.1:
        return None
    p, q = b + u / lu * t, b + v / lv * t
    n = max(1, math.ceil(math.degrees(turn) / 14))
    k = np.linspace(0, 1, 2 * n + 1)[:, None]
    return p * (1 - k) ** 2 + 2 * b * k * (1 - k) + q * k ** 2


def round_ways(ways, radius, fixed, blocked):
    """Give each way `line`, its rounded points, and `where`, the index in it of each of its nodes.

    A corner where one way goes on as another is rounded across both. Other ways that end
    there move their end to the curve. `fixed` nodes stay, and so does what would touch `blocked`.
    """
    meets = defaultdict(list)
    for w in ways:
        for k, n in enumerate(w["nodes"]):
            meets[n].append((w, k))
    curve, moved = {}, {}
    for n, uses in meets.items():
        if n in fixed:
            continue
        arms = []
        for w, k in uses:
            last = len(w["pts"]) - 1
            arms += [(w, k, k + s, 0.48 if 0 < k + s < last else 0.48) for s in (-1, 1) if 0 <= k + s <= last]
        if len(arms) < 2:
            continue
        # The pair of arms that goes straightest on is the road; it must be one way, or two that are alike.
        best = None
        for i in range(len(arms)):
            for j in range(i + 1, len(arms)):
                (w, k, o, _), (v, q, r, _) = arms[i], arms[j]
                if w is not v and (len(arms) > 2 or abs(radius(w) - radius(v)) > 3):
                    continue
                a, b, c = w["pts"][o], w["pts"][k], v["pts"][r]
                la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b)
                if la < 0.3 or lc < 0.3:
                    continue
                straight = -float(np.dot(a - b, c - b)) / la / lc
                if best is None or straight > best[0]:
                    best = straight, arms[i], arms[j]
        if best is None or best[0] < -0.9:
            continue
        (w, k, o, _), (v, q, r, _) = best[1:]
        c = bend(np.array(w["pts"][o], float), np.array(w["pts"][k], float), np.array(v["pts"][r], float), min(radius(w), radius(v)), 0.48, 0.48)
        if c is None or shapely.intersects_xy(blocked, *c[len(c) // 2]) or blocked.intersects(LineString(c)):
            continue
        m = len(c) // 2
        moved[n] = c[m]
        curve[id(w), k, o] = c[:m + 1]  # from the arm in to the middle
        curve[id(v), q, r] = c[m:][::-1]
    for w in ways:
        out, where, last = [], [], len(w["pts"]) - 1
        for k, n in enumerate(w["nodes"]):
            if k > 0 and (id(w), k, k - 1) in curve:
                out += list(curve[id(w), k, k - 1][:-1])
            where.append(len(out))
            out.append(moved.get(n, np.array(w["pts"][k], float)))
            if k < last and (id(w), k, k + 1) in curve:
                out += list(curve[id(w), k, k + 1][::-1][1:])
        w["line"], w["where"] = np.array(out), where


def corners(g, r, keep_out, most=0.75):
    """The small pieces that round the inner corners of `g` to a radius of about `r`."""
    closed = g.buffer(r, quad_segs=10).buffer(-r - 0.01, quad_segs=10)
    shapely.prepare(keep_out)
    pieces = np.array([p for p in shapely.get_parts(closed.difference(g.buffer(0.005))) if p.geom_type == "Polygon" and 0.05 < p.area < most * r * r])
    if not len(pieces):
        return []
    b = shapely.bounds(pieces)
    pieces = pieces[(np.maximum(b[:, 2] - b[:, 0], b[:, 3] - b[:, 1]) < 2.6 * r) & ~shapely.intersects(keep_out, pieces)]
    # A corner is open on one side; a filled gap between two strips touches them nearly all round.
    near = shapely.unary_union(g.buffer(0)) if not g.is_valid else g
    rims = shapely.get_parts(near.boundary)
    rims = np.array([LineString(c[i:i + 40]) for q in rims for c in [np.array(q.coords)] for i in range(0, len(c) - 1, 39)])
    tree = shapely.STRtree(rims)
    out = []
    for p in pieces:
        rim = shapely.union_all(rims[tree.query(p, predicate="dwithin", distance=0.05)]).buffer(0.04)
        if p.boundary.intersection(rim).length < 0.93 * p.length:
            out.append(p.buffer(0.03, join_style="mitre"))
    return out


def unstep(p, most=0.8, long=1.6):
    """Take small sideways steps out of a ring: a short edge between two longer ones that go on the same way."""
    p = list(p)
    i = tried = 0
    while tried < len(p) and len(p) > 6:
        n = len(p)
        a, b, c, d = (p[(i + k) % n] for k in range(4))
        u, v, w = b - a, c - b, d - c
        lu, lv, lw = (np.linalg.norm(q) for q in (u, v, w))
        if lv < most * 1.5 and lu > long and lw > long:
            side = abs(u[0] * v[1] - u[1] * v[0]) / lu
            if side < most and float(np.dot(u, w)) / lu / lw > 0.94 and (side > 0.02 or lv < 0.3):
                mid = (b + c) / 2
                j, k = (i + 1) % n, (i + 2) % n
                p[j] = mid
                p.pop(k)
                i = max(0, min(i, len(p) - 1) - 2)
                tried = 0
                continue
        i = (i + 1) % n
        tried += 1
    return np.array(p)


def unbump(p, most=1.6, long=14.0):
    """Take shallow notches and bulges out of a ring: where the outline leaves a straight side and comes back to the same line within `long` metres, it goes straight on."""
    p = np.asarray(p, float)
    p = np.roll(p, -int(np.argmax(np.hypot(*(np.roll(p, -1, axis=0) - p).T))) - 1, axis=0)  # so that the longest side joins the end to the start
    out = [p[-1]]
    i = 0
    while i < len(p):
        a, b = out[-1], p[i]
        u = b - a
        l = np.linalg.norm(u)
        out.append(b)
        if l > 2.0:
            u, run = u / l, 0.0
            for j in range(i + 1, min(i + 14, len(p) - 1)):
                run += np.linalg.norm(p[j] - p[j - 1])
                if run > long:
                    break
                v = p[j + 1] - p[j]
                lv, off = np.linalg.norm(v), p[i + 1:j + 1] - b
                side = off @ np.array([-u[1], u[0]])
                if j > i + 1 and lv > 2.0 and v @ u / lv > 0.985 and abs(side[-1]) < 0.4 and 0.12 < np.abs(side).max() < most and off[-1] @ u > 0.5:
                    i = j - 1
                    break
        i += 1
    return np.array(out[1:])


def ease_outline(g, radius, keep_out, level=False, stay=None):
    """Pieces to add to and to take from the measured area `g` so that its outline bends instead of breaking. With `level`, shallow notches and bulges go as well.
    Nothing is taken from `stay`."""
    def ring(r):
        p = np.array(shapely.simplify(r, 0.03).coords)[:-1]
        if len(p) < 4:
            return np.array(r.coords)
        p = unstep(p)
        p = unbump(p) if level and len(p) > 6 else p
        out = []
        for i in range(len(p)):
            c = bend(p[i - 1], p[i], p[(i + 1) % len(p)], radius, 0.48, 0.48)
            out += [p[i]] if c is None else list(c)
        return np.array(out + out[:1])
    shapely.prepare(keep_out)
    eased = [shapely.make_valid(Polygon(ring(p.exterior), [ring(h) for h in p.interiors])) for p in shapely.get_parts(g) if p.geom_type == "Polygon"]
    eased = shapely.union_all(eased)
    def pieces(a, b):
        q = np.array([p for p in shapely.get_parts(a.difference(b)) if p.geom_type == "Polygon" and 0.015 < p.area < 40 and not p.buffer(-0.015).is_empty])
        return list(q[~shapely.intersects(keep_out, q)]) if len(q) else []
    less = pieces(g, eased)
    return pieces(eased, g), less if stay is None else [p for p in less if not p.intersects(stay)]


def slits(g, keep_out, wide=0.4):
    """Gaps up to `wide` between strips of paving that were drawn one by one: no grass grows there."""
    closed = g.buffer(wide / 2, join_style="mitre").buffer(-wide / 2 - 0.005, join_style="mitre")
    shapely.prepare(keep_out)
    return [p.buffer(0.03, join_style="mitre") for p in shapely.get_parts(closed.difference(g)) if p.geom_type == "Polygon" and p.area > 0.03 and not shapely.intersects(keep_out, p)]


def soft_shore(sea, sand, sigma=6.0):
    """The sea with its outline drawn as waves leave it where it meets sand: one long curve, without the corners of the drawing. Elsewhere it stays as it was."""
    shapely.prepare(sand)

    def ring(r):
        p = np.array(r.coords)[:-1]
        if len(p) < 3 or not shapely.dwithin(sand, r, 1.5):
            return r
        q = shapely.get_coordinates(shapely.line_interpolate_point(r, np.arange(0, r.length, 1.0)))
        on = shapely.dwithin(sand, shapely.points(q), 1.5).astype(float)
        # Short gaps, as at a brook or a boulder, belong to the beach; its ends run into the shore beside it.
        on = ndimage.binary_closing(np.r_[on, on, on] > 0, iterations=6)[len(on):2 * len(on)]
        long = ndimage.binary_opening(np.r_[on, on, on], iterations=5)[len(on):2 * len(on)]
        if not long.any():
            return r
        way = ndimage.gaussian_filter1d(ndimage.binary_erosion(np.r_[long, long, long], iterations=4)[len(on):2 * len(on)].astype(float), 2.5, mode="wrap")[:, None]
        return q + (ndimage.gaussian_filter1d(q, sigma, axis=0, mode="wrap") - q) * way if way.max() > 0.05 else r

    out = [shapely.make_valid(Polygon(ring(p.exterior), [ring(h) for h in p.interiors])) for p in shapely.get_parts(sea) if p.geom_type == "Polygon"]
    return shapely.union_all(out).simplify(0.02)
