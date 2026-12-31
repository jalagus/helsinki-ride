"""Bridges of the draft of Espoo, in the form of `bridges` in src/world/data.ts: an outline, heights along the middle, and what the deck is paved with."""
import math
from collections import defaultdict

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Polygon
from shapely.ops import polygonize, substring, unary_union

from draft_osm import CARS, KERB, PATH, ROAD

REACH, SHORT = 5.0, 3.0  # metres a deck goes on over the bank at either end; less where it only covers a cutting


def polys(g):
    return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == "Polygon" and p.area > 0.02]


def flat(e, more=0.0):
    return e["line"].buffer(e["w"] / 2 + more, cap_style="flat", join_style="mitre", mitre_limit=2)


def uncoiled(edges):
    """Ramps that wind up over themselves are cut in two halfway round, for a bridge has one height at each place."""
    new, out = max(max(e["a"], e["b"]) for e in edges) + 1, []
    for e in edges:
        s, p = e["s"], e["xy"]
        if e["up"] and s[-1] > 30:
            i, j = np.nonzero((np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) < e["w"] + 2 * beside(e) + 1) & (s[None] - s[:, None] > 15))
            if len(i) and np.abs(e["y"][i] - e["y"][j]).max() > 1:
                k = int(np.abs(s - (s[i].max() + s[j].min()) / 2).argmin())
                if 0 < k < len(s) - 1:
                    for q, a, b in ((slice(0, k + 1), e["a"], new), (slice(k, len(s)), new, e["b"])):
                        out.append({**e, "a": a, "b": b, "line": substring(e["line"], s[q][0], s[q][-1]), "s": s[q] - s[q][0], "xy": p[q], "y": e["y"][q], "raw": e["raw"][q], "cut": new})
                    new += 1
                    continue
        out.append(e)
    return out


def groups(edges):
    """Which pieces of way are on one bridge: those that go on into each other, and those side by side."""
    up = [i for i, e in enumerate(edges) if e["up"]]
    root = {i: i for i in up}

    def find(i):
        while root[i] != i:
            root[i] = i = root[root[i]]
        return i
    at = defaultdict(list)
    for i in up:
        for n, s in ((edges[i]["a"], 0), (edges[i]["b"], -1)):
            p = edges[i]["xy"]
            d = p[1] - p[0] if s == 0 else p[-2] - p[-1]
            at[n].append((i, d / max(np.hypot(*d), 1e-6)))
    for n, l in at.items():
        for m, (i, u) in enumerate(l):
            for j, v in l[:m]:
                if u @ v < -0.75 and edges[i].get("cut") != n:
                    root[find(i)] = find(j)
    # Side by side: nearly parallel, at the same height, and the decks touch.
    lines = [edges[i]["line"] for i in up]
    a, b = STRtree(lines).query(lines, predicate="dwithin", distance=14)
    for m, n in zip(a.tolist(), b.tolist()):
        if m >= n:
            continue
        e, o = edges[up[m]], edges[up[n]]
        if min(e["line"].length, o["line"].length) < 6 or e["line"].distance(o["line"]) > (e["w"] + o["w"]) / 2 + 1.2 or {e["a"], e["b"]} & {o["a"], o["b"]}:
            continue
        u, v = (q["xy"][-1] - q["xy"][0] for q in (e, o))
        if abs(u @ v) < 0.985 * np.hypot(*u) * np.hypot(*v):
            continue
        ye, yo = e["y"][len(e["y"]) // 2], np.interp(o["line"].project(shapely.Point(e["xy"][len(e["xy"]) // 2])), o["s"], o["y"])
        long = o["line"].hausdorff_distance(e["line"])
        if abs(ye - yo) < 0.15 and long < 14:
            root[find(up[m])] = find(up[n])
    out = defaultdict(list)
    for i in up:
        out[find(i)].append(i)
    return [out[k] for k in sorted(out)]


def straight_on(mine):
    """The line and its two junctions, along the middle: from its longest way on to whichever goes on straight at either end. Ways that merge on a bridge must not make it turn back."""
    left = sorted(mine, key=lambda e: (-e["line"].length, e["id"], e["a"]))
    first = left.pop(0)
    path = shapely.get_coordinates(first["line"])
    last = []
    for end in (first["b"], first["a"]):  # onwards from its end, then turned round and onwards from its beginning
        while True:
            u, best = path[-1] - path[-2], None
            for i, e in enumerate(left):
                c = shapely.get_coordinates(e["line"])
                for v, c, other in ((e["a"], c, e["b"]), (e["b"], c[::-1], e["a"])):
                    w = c[1] - c[0]
                    turn = u @ w / max(np.hypot(*u) * np.hypot(*w), 1e-6)
                    if v == end and turn > 0.75 and (best is None or turn > best[0]):
                        best = turn, i, c, other
            if best is None:
                break
            path, end = np.vstack([path, best[2][1:]]), best[3]
            left.pop(best[1])
        path = path[::-1]
        last.insert(0, end)
    return LineString(path), last


def beside(e):
    """How much wider than the way a deck is, on either side: whoever comes round a bend onto a narrow one needs more."""
    return 0.4 if e["w"] > 5 else 0.9


def turned_off(mine):
    """Those of its pieces that leave the line of a bridge: they need one of their own, for along the line there is only one height at each place."""
    axis, _ = straight_on(mine)
    out = []
    on = [e for e in mine if shapely.distance(axis, shapely.points(e["xy"])).max() < 0.05]
    s = np.concatenate([shapely.line_locate_point(axis, shapely.points(e["xy"])) for e in on])
    y = np.concatenate([e["y"] for e in on])
    order = np.argsort(s, kind="stable")
    for e in mine:
        if any(e is o for o in on):
            continue
        p = shapely.points(e["xy"])
        t = shapely.line_locate_point(axis, p)
        c = shapely.get_coordinates(axis)
        past = max(max(float((q - a) @ (a - b)) / max(np.hypot(*(a - b)), 1e-6) for q in e["xy"]) for a, b in ((c[0], c[1]), (c[-1], c[-2])))
        if past > 2.5 or np.abs(np.interp(t, s[order], y[order]) - e["y"]).max() > 0.25:
            out.append(e)
    return out


def deck(mine, shared, leads, widest):
    """One bridge from its pieces of way. `shared` has the junctions that lie on other bridges, `leads` the ways on the ground at each junction, `widest` the width of the widest there."""
    axis, tips = straight_on(mine)
    if axis.length < 0.5:
        return None
    reach = SHORT if all(e.get("over") for e in mine) else REACH
    # Heights along the axis from the ways that lie on it.
    s, y = [], []
    for e in mine:
        d = shapely.distance(axis, shapely.points(e["xy"]))
        on = d < 0.05
        s += [axis.project(shapely.Point(p)) for p in e["xy"][on]]
        y += e["y"][on].tolist()
    order = np.argsort(s, kind="stable")
    s, y = np.array(s)[order], np.array(y)[order]
    new = np.r_[True, np.diff(s) > 0.01]
    s, y = s[new], y[new]
    c = shapely.get_coordinates(axis)
    past = lambda a, b, r=reach: a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * r

    def lands(v, q, w, half):
        """How far a bridge may go on over the bank: not beyond where the way there turns away, or its end would settle on what lies beside."""
        for r in (reach, 3, 2):
            if r <= reach and any(e["line"].distance(shapely.Point(q + w * (r + 1))) < max(e["w"] / 2, half * 0.5) for e in leads[v]):
                return r
        return reach if not leads[v] else 1.0
    # The game lets the last 5 m of a deck settle onto the ground before it. Where another bridge is there instead, the line goes on beyond the deck, so that it settles where nobody is.
    # That has to be beyond the round end the deck has there.
    past_end = lambda v: 5.5 + max(mine[0]["w"] / 2 + beside(mine[0]), widest[v] / 2 + 0.4)
    tip = [past_end(v) if v in shared else lands(v, c[k], (c[k] - c[n]) / max(np.hypot(*(c[k] - c[n])), 1e-6), mine[0]["w"] / 2) for v, k, n in ((tips[0], 0, 1), (tips[1], -1, -2))]
    rise = lambda a, b: (y[a] - y[b]) / max(abs(s[a] - s[b]), 0.5)
    def beyond(v, a, b, r, guess):
        """The height a bridge has where it ends on the bank: that of the way that goes on there, which may climb at once."""
        q = shapely.Point(past(a, b, r))
        on = [e for e in leads[v] if e["line"].distance(q) < max(e["w"] / 2, mine[0]["w"] / 2)]
        if v in shared or not on:
            return guess
        e = min(on, key=lambda e: e["line"].distance(q))
        return float(np.interp(e["line"].project(q), e["s"], e["y"]))
    last = [beyond(v, c[k], c[n], r, y[k] + np.clip(rise(k, n), -.15, .15) * r) for v, k, n, r in ((tips[0], 0, 1, tip[0]), (tips[1], -1, -2, tip[1]))]
    c = np.vstack([past(c[0], c[1], tip[0]), c, past(c[-1], c[-2], tip[1])])
    long = LineString(c)
    s, y = np.r_[0, s + tip[0], long.length], np.r_[last[0], y, last[1]]
    t = np.unique(np.round(np.concatenate([np.linspace(0, long.length, max(2, math.ceil(long.length / 6)) + 1), np.cumsum(np.r_[0, np.hypot(*np.diff(c, axis=0).T)])]), 2))
    t = t[np.r_[True, np.diff(t) > 0.3]]
    p = shapely.get_coordinates(shapely.line_interpolate_point(long, t))
    body = unary_union([flat(e, beside(e)) for e in mine] + [q["line"].buffer(0.01) for q in mine])
    # Every way on it goes on over the bank; where another of its ways begins, only a little.
    ends, meet = [], defaultdict(int)
    for e in mine:
        meet[e["a"]] += 1
        meet[e["b"]] += 1
    for e in mine:
        for k, n, v in ((0, 1, e["a"]), (-1, -2, e["b"])):
            q, w = e["xy"][k], e["xy"][k] - e["xy"][n]
            w = w / max(np.hypot(*w), 1e-6)
            half = e["w"] / 2 + beside(e)
            # Where several meet at one junction a round end leaves no wedge open between them.
            ends.append(shapely.Point(q).buffer(half) if meet[v] > 1 or v in shared else LineString([q - w * 0.3, q + w * lands(v, q, w, e["w"] / 2)]).buffer(half, cap_style="flat"))
            # Who comes from a wider street rides beside the middle of this one, and must be on the deck where the ground ends.
            if widest[v] > e["w"] + 1:
                ends.append(shapely.Point(q).buffer(widest[v] / 2 + 0.4))
    body = unary_union([body, *ends]).buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre")
    body = max(polys(body), key=lambda g: g.area)
    body = Polygon(body.exterior).simplify(0.15)
    # Paving, cut across the axis so that the deck can follow its heights.
    parts, left = {}, body
    for e in sorted(mine, key=lambda e: (e["c"] != ROAD, e["id"])):
        run = LineString([past(e["xy"][0], e["xy"][1]), *e["xy"], past(e["xy"][-1], e["xy"][-2])]).buffer(e["w"] / 2, cap_style="flat")
        g = left.intersection(run)
        parts.setdefault(e["c"], []).append(g)
        left = left.difference(run)
    parts.setdefault(KERB if any(e["k"] in CARS for e in mine) else PATH, []).append(left)
    d = np.gradient(p, axis=0)
    d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    across = [LineString([q - [-v[1] * 30, v[0] * 30], q + [-v[1] * 30, v[0] * 30]]) for q, v in zip(p[1:-1], d[1:-1])]
    m = {}
    for k, l in parts.items():
        tri = []
        for g in polys(unary_union([q for q in l if not q.is_empty])):
            lines = unary_union([g.boundary, *(q.intersection(g) for q in across if q.intersects(g))])
            for q in polygonize(lines):
                if q.area > 0.01 and g.contains(q.representative_point()):
                    c3 = shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(q))).reshape(-1, 4, 2)[:, :3]
                    a = (c3[:, 1, 0] - c3[:, 0, 0]) * (c3[:, 2, 1] - c3[:, 0, 1]) - (c3[:, 2, 0] - c3[:, 0, 0]) * (c3[:, 1, 1] - c3[:, 0, 1])
                    tri.append(np.where((a > 0)[:, None, None], c3[:, ::-1], c3)[np.abs(a) > 1e-4])
        if tri:
            m[str(k)] = np.round(np.concatenate(tri), 2).reshape(-1).tolist()
    return {"o": np.round(shapely.get_coordinates(body.exterior)[:-1], 2).tolist(), "p": [[round(float(a), 2), round(float(b), 2), round(float(h) + 0.03, 2)] for (a, b), h in zip(p, np.interp(t, s, y))], "m": m, "big": int(any(e["k"] in CARS or e["k"] == "rail" for e in mine))}


def decks(edges, say=print):
    """All bridges; each piece of way on one gets its number as `d`."""
    out, todo, all_ = [], groups(edges), []
    while todo:
        g = todo.pop(0)
        off = {id(e) for e in turned_off([edges[i] for i in g])}
        all_.append([i for i in g if id(edges[i]) not in off])
        if off:
            # What is left hangs together or not.
            rest, sets = [i for i in g if id(edges[i]) in off], []
            for i in rest:
                mine = [q for q in sets if any({edges[i]["a"], edges[i]["b"]} & {edges[j]["a"], edges[j]["b"]} for j in q)]
                sets = [q for q in sets if q not in mine] + [[i, *(j for q in mine for j in q)]]
            todo += sets
    of, leads = defaultdict(set), defaultdict(list)
    for n, g in enumerate(all_):
        for i in g:
            of[edges[i]["a"]].add(n)
            of[edges[i]["b"]].add(n)
    for e in edges:
        if not e["up"]:
            leads[e["a"]].append(e)
            leads[e["b"]].append(e)
    on = {v for v, l in of.items() if len(l) > 1}
    widest = defaultdict(float)
    for e in edges:
        if e["k"] != "rail":
            for v in (e["a"], e["b"]):
                widest[v] = max(widest[v], e["w"])
    for g in all_:
        b = deck([edges[i] for i in g], on, leads, widest)
        if b is None:
            for i in g:
                edges[i]["up"] = False
            continue
        for i in g:
            edges[i]["d"] = len(out)
        out.append(b)
    say("bridges", len(out))
    return out
