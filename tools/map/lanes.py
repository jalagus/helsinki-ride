"""Where cars and cyclists drive: which streets are open to cars, and how far beside the line of the map the lane lies,
measured on the carriageway itself. The lines are drawn by eye and lie up to three metres off it here and there."""

import math
from itertools import groupby

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, box
from shapely.ops import unary_union

from area import HOME

STREETS = {"secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street"}
SHUT = {"no", "private", "destination", "permit", "delivery", "agricultural", "forestry"}  # nobody drives through
CAR, BIKE = 1.17, 0.55  # half the width that each needs clear, metres
STEP, REACH = 2.0, 10.0


def closed(t):
    """Is a street shut to those who only pass through, by its tags?"""
    return t.get("highway") in STREETS and any(t.get(k) in SHUT for k in ("motorcar", "motor_vehicle", "vehicle", "access"))


def usual(e):
    """Metres right of the line where a street has not been measured."""
    return 0.0 if e.get("o") else min(1.3, e["w"] * 0.22) if e["k"] in ("residential", "unclassified") else min(3.2, e["w"] * 0.25)


def pieces(g, size=60):
    """The same area cut into squares, quick to look things up in."""
    g = [p for p in shapely.get_parts(g) if p.geom_type == "Polygon"]
    out = []
    for p in g:
        x0, z0, x1, z1 = p.bounds
        if max(x1 - x0, z1 - z0) < size:
            out.append(p)
            continue
        for x in np.arange(x0, x1, size):
            for z in np.arange(z0, z1, size):
                out += [q for q in shapely.get_parts(p.intersection(box(x, z, x + size, z + size))) if q.geom_type == "Polygon" and q.area > 1e-6]
    return STRtree(out), out


def running(v, half, how):
    return np.array([how(v[max(0, i - half):i + half + 1]) for i in range(len(v))])


def across(e, tree, parts):
    """At each step along a street, the stretches of carriageway to the left (below 0) and right of its line."""
    p = np.array(e["p"], float)
    at = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    n = max(1, math.ceil(at[-1] / STEP))
    s = np.linspace(0, at[-1], n + 1)
    # The direction is that of the line around the point, or a bend would fan the measurements out.
    x, z = np.interp(s, at, p[:, 0]), np.interp(s, at, p[:, 1])
    a, b = np.clip(s - 2, 0, at[-1]), np.clip(s + 2, 0, at[-1])
    dx, dz = np.interp(b, at, p[:, 0]) - np.interp(a, at, p[:, 0]), np.interp(b, at, p[:, 1]) - np.interp(a, at, p[:, 1])
    l = np.maximum(np.hypot(dx, dz), 1e-6)
    out = []
    for x_, z_, nx, nz in zip(x, z, -dz / l, dx / l):
        line = LineString([(x_ - nx * REACH, z_ - nz * REACH), (x_ + nx * REACH, z_ + nz * REACH)])
        found = []
        for i in tree.query(line, predicate="intersects"):
            for q in shapely.get_parts(parts[i].intersection(line)):
                if q.geom_type == "LineString":
                    o = sorted((c[0] - x_) * nx + (c[1] - z_) * nz for c in q.coords)
                    found.append([o[0], o[-1]])
        joined = []
        for q in sorted(found):
            if joined and q[0] - joined[-1][1] < 0.3:
                joined[-1][1] = max(joined[-1][1], q[1])
            else:
                joined.append(q)
        out.append(joined)
    return out


def onwards(edges, ways):
    """For both ends of each street the one that carries it on, as (number, does it start there), or None."""
    def out(i, start):
        p = edges[i]["p"] if start else edges[i]["p"][::-1]
        q = next((q for q in p[1:] if math.dist(q, p[0]) > 3), p[-1])
        l = math.dist(q, p[0]) or 1
        return (q[0] - p[0][0]) / l, (q[1] - p[0][1]) / l
    at = {}
    for i in ways:
        at.setdefault(edges[i]["a"], []).append((i, True))
        at.setdefault(edges[i]["b"], []).append((i, False))
    found = {}
    for i in ways:
        for start in (True, False):
            u, best = out(i, start), None
            for j, s in at[edges[i]["a" if start else "b"]]:
                v = out(j, s)
                c = -(u[0] * v[0] + u[1] * v[1])
                if j != i and c > 0.8 and bool(edges[j].get("o")) == bool(edges[i].get("o")) and (best is None or c > best[0]):
                    best = (c, j, s)
            found[i, start] = best and best[1:]
    return found


def lane(e, cuts, back, need, bike):
    """Metres to the right of a traveller's own way at each step; `back` is against the direction of the line. NaN where there is no road."""
    own = [sorted([-q[1], -q[0]] for q in c) for c in cuts] if back else cuts
    side, picked, island = usual(e), [], []
    for c in own:
        c = [q for q in c if q[1] - q[0] > 2 * need - 0.2]
        near = min(c, key=lambda q: max(q[0] + need - side, side - q[1] + need, 0), default=None)
        picked.append(near if near and max(near[0] - side, side - near[1]) < 4.5 else [math.nan, math.nan])
        island.append(bool(near) and any(q[1] < near[0] < 1.5 or q[0] > near[1] > -1.5 for q in c))
    a, b = np.array(picked, float).T
    if np.isnan(a).all():
        return a
    # Side streets and bays make the road look wide for a moment: go by what it is like around there.
    a, b = np.fmax(a, running(a, 9, lambda v: np.nanmedian(v) if not np.isnan(v).all() else math.nan)), np.fmin(b, running(b, 9, lambda v: np.nanmedian(v) if not np.isnan(v).all() else math.nan))
    a, b = running(a, 1, np.fmax.reduce), running(b, 1, np.fmin.reduce)
    wide, mid = b - a, (a + b) / 2
    lo, hi = np.minimum(a + need, mid), np.maximum(b - need, mid)
    alone = np.array(island) | bool(e.get("o"))  # this side of an island, or one way
    cap = 1.5 if e["k"] in ("residential", "unclassified", "living_street") else 3.2
    # Beside the painted middle where that is the line of the map, or else beside the middle of the road.
    centre = np.where((np.abs(mid) < 1.2) & (b > 2.4) & (wide > 6), 0, mid)
    o = np.where(alone, mid + np.where(wide > 6, np.minimum(wide / 4, 1.8), 0), centre + np.minimum((b - centre) / 2, cap))
    o = np.where(wide > max(13, e["w"] * 1.7 + 2), side, o)  # in the middle of a crossing
    if bike:
        o = np.maximum(o, np.minimum(b - 0.8, o + 1.5))
    o = np.clip(o, lo, hi)
    for _ in range(3):
        q = np.pad(o, 2, mode="edge")
        q = np.vstack([q[k:len(q) - 4 + k] for k in range(5)]) * np.array([1, 2, 3, 2, 1])[:, None]
        o = np.where(np.isnan(o), math.nan, np.nansum(q, 0) / np.maximum(1, np.sum(np.where(np.isnan(q), 0, 1) * np.array([1, 2, 3, 2, 1])[:, None], 0)))
        o = np.clip(o, lo, hi)
    return o


def lay(edges, road, painted, stand, say=print):
    """Give each street `x` if no car should drive there, or else `l`: centimetres to the right of the line for cars along it and against
    it, then for cyclists. `road` is all that cars may drive on, `painted` the cycle lanes marked on it, `stand` outlines of what stands there."""
    streets = [e for e in edges if e["k"] in STREETS and "d" not in e and not e.get("t")]
    around = unary_union([LineString(e["p"]).buffer(12) for e in streets])
    blocked = unary_union([g for g in stand if g.intersects(around)])
    whole = road.intersection(around)
    free = pieces(whole.difference(blocked))
    clear = pieces(whole.difference(blocked).difference(painted))
    degree = {}
    for e in streets:
        for n in (e["a"], e["b"]):
            degree[n] = degree.get(n, 0) + 1
    shut, off = [], []
    number = {id(e): i for i, e in enumerate(edges)}
    order = [number[id(e)] for e in streets]
    joins = onwards(edges, order)
    measured = {}
    for i in order:
        cuts, tight = across(edges[i], *free), across(edges[i], *clear)
        # Off the cycle lanes where what is left is wide enough for two cars, or one on a one-way street.
        enough, side = 2.8 if edges[i].get("o") else 4.6, usual(edges[i])
        measured[i] = cuts, [t if any(q[1] - q[0] > enough and q[0] < side < q[1] for q in t) else c for c, t in zip(cuts, tight)]

    def before(i, start, kind, most=14):
        """What was measured beyond an end of a street, on the ways that carry it on: nearest first, and seen the same way round."""
        out, seen, flip = [], {i}, False
        while len(out) < most and joins[i, start] and joins[i, start][0] not in seen:
            j, s = joins[i, start]
            seen.add(j)
            cuts = measured[j][kind][1:] if s else measured[j][kind][::-1][1:]
            flip ^= s == start  # that line runs the other way
            out += [sorted([-q[1], -q[0]] for q in c) if flip else c for c in cuts]
            i, start = j, not s
        return out[:most]

    for i, e in zip(order, streets):
        ways = []
        for kind, need, bike in ((1, CAR, False), (0, BIKE, True)):
            head, tail, own = before(i, True, kind)[::-1], before(i, False, kind), measured[i][kind]
            ways += [lane(e, head + own + tail, back, need, bike)[len(head):len(head) + len(own)] for back in (False, True)]
        length = LineString(e["p"]).length
        if not HOME:
            # Paving measured too far from the line belongs to something else, a yard or the street beside it. Where the line has no carriageway under it for most of its length, the line is all there is.
            on = [any(q[0] - 0.4 < 0 < q[1] + 0.4 for q in c) for c in measured[i][0]]
            under = np.mean(on)
            most = e["w"] / 2 + 1
            gap = max((len(list(v)) for k, v in groupby(on) if not k), default=0) * length / len(on)
            if length > 25 and (under < 0.25 or gap > 25 and gap > 0.4 * length):  # drawn as a walkway or a yard, or cut in two by one: cars would drive on that
                e["x"] = 1
            ways = [np.where(np.isnan(w), w, 0.0 if under < 0.5 else np.clip(w, -most, most)) for w in ways]
        bare = np.isnan(ways[0]).mean()
        if bare > 0.5 and (length > 9 or min(degree[e["a"]], degree[e["b"]]) < 2):
            e["x"] = 1
        if e.get("x"):
            shut.append(e)
            continue
        if bare == 1:
            continue
        k = np.arange(len(ways[0]))
        e["l"] = [[int(round(v * 100)) for v in np.interp(k, k[~np.isnan(w)], w[~np.isnan(w)])] if not np.isnan(w).all() else [int(usual(e) * 100)] for w in ways]
        middle = (ways[0] - ways[1]) / 2
        if length > 25 and abs(np.nanmean(middle)) > 1:
            off.append((round(float(np.nanmean(middle)), 1), e.get("n"), round(length), [round(v) for v in e["p"][0]]))
    say("streets with measured lanes", sum("l" in e for e in edges), "closed to cars", len(shut), sorted({e.get("n", "-") for e in shut}))
    say("lines beside their street", off)


def clear_of(parked, edges, box, wide=0.95):
    """Parked cars without those that stand in a lane as it is driven: on a narrow street the measured lane has nowhere to swerve to."""
    lines = []
    for e in edges:
        if e.get("x") or "l" not in e or "d" in e or e.get("t"):
            continue
        l = LineString(e["p"])
        n = len(e["l"][0])
        s = np.linspace(0, l.length, max(n, 2))
        q, a, b = (shapely.get_coordinates(shapely.line_interpolate_point(l, v)) for v in (s, np.maximum(s - 1, 0), np.minimum(s + 1, l.length)))
        d = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
        right = np.column_stack([-d[:, 1], d[:, 0]])
        for k, way in ((0, 1), (1, -1)):
            if k and e.get("o"):
                continue
            o = np.array(e["l"][k], float) / 100
            lines.append(LineString(q + right * way * (o if len(o) == len(s) else np.full(len(s), o.mean()))[:, None]))
    tree = STRtree(lines)
    return [c for c in parked if not len(tree.query(box(*c[:3]), predicate="dwithin", distance=wide))]
