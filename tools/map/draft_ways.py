"""The ways of the draft of Espoo: one network over the whole city, and a height for every few metres of it.

The survey (2 m, without bridges) is asked every STEP metres along each way, over its width. One system of equations for all ways together then finds heights that stay close to those and bend little:
ways that meet share the height of their junction, a way that runs within a wider one lies level with that, and nothing is asked where a bridge or a cutting has other ground than the way.
So a deck runs evenly from bank to bank, and a road does not feel the grain of the grid.
"""
import math
from collections import defaultdict

import numpy as np
import shapely
from scipy import sparse
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring

import curves
import kinds
import draft_measured
import lanes
from draft_area import E0, N0, border
from draft_osm import CARS, surface, width

STEP = 4.0
LONG = 160     # metres: a longer tunnel is one, a shorter one is a cutting with a bridge over it
STUB = 60      # a yard's road that ends sooner leads nowhere
SOFTLY = {"motorway": 10, "motorway_link": 8, "rail": 12, "secondary": 7, "secondary_link": 6, "tertiary": 6, "tertiary_link": 6, "residential": 5, "unclassified": 5, "living_street": 5, "service": 4.5, "cycleway": 5, "pedestrian": 4.5, "track": 4.5, "footway": 4, "path": 4}
LEAST = 0.25   # metres above the sea: what lies lower would be under water in the game, though some underpasses by the shore really do
YES = lambda v: v not in (None, "no")


def wanted(t):
    """Is this a way to ride on, or a road that cars have to themselves?"""
    k = t.get("highway")
    if t.get("area") == "yes" or t.get("indoor") == "yes" or t.get("access") == "no" and not t.get("bicycle"):
        return False
    if kinds.cars_only(t):
        return True
    if k in ("secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "cycleway", "track", "pedestrian"):
        return True
    if k == "service":
        return t.get("service") not in ("parking_aisle", "drive-through", "driveway", "emergency_access") or t.get("bicycle") in ("yes", "designated")
    if k == "path":
        return t.get("bicycle") != "no" and not (t.get("sac_scale") or t.get("mtb:scale") in ("3", "4", "5"))
    return k == "footway" and t.get("footway") not in ("sidewalk", "crossing", "access_aisle") and t.get("bicycle") in ("yes", "designated", "permissive")


def at_border(ways):
    """Ways as far as they lie in the city: each piece ends where it crosses the border."""
    area, out, new = border(), [], -1
    shapely.prepare(area)
    for w in ways:
        on = shapely.contains_xy(area, w["pts"])
        if on.all():
            out.append(w)
            continue
        if not on.any():
            continue
        k = 0
        while k < len(on):
            if not on[k]:
                k += 1
                continue
            m = k
            while m + 1 < len(on) and on[m + 1]:
                m += 1
            nodes, pts = list(w["nodes"][k:m + 1]), [w["pts"][q] for q in range(k, m + 1)]
            for inner, outer, front in ((k, k - 1, True), (m, m + 1, False)):
                if 0 <= outer < len(on):
                    cut = shapely.get_coordinates(LineString([w["pts"][inner], w["pts"][outer]]).intersection(area.boundary))
                    if len(cut):
                        q = min(cut, key=lambda c: math.dist(c, w["pts"][inner]))
                        nodes.insert(0, new) if front else nodes.append(new)
                        pts.insert(0, q) if front else pts.append(q)
                        new -= 1
            if len(pts) > 1:
                out.append({**w, "nodes": nodes, "pts": np.array(pts)})
            k = m + 1
    return out


def build(osm, say=print):
    """Edges from junction to junction. Each knows its way's tags, whether it is on a bridge or in a cutting, and its rounded line."""
    ways = [w for w in osm.ways if wanted(w["t"])]
    gone = 0
    keep = []
    for w in ways:
        t, long = w["t"], LineString(w["pts"]).length
        if YES(t.get("tunnel")) and t["tunnel"] != "building_passage" and (long > LONG or kinds.cars_only(t)):
            gone += 1
            continue
        keep.append(w)
    say("ways", len(keep), "long tunnels left out", gone)
    # The map gives tracks without their nodes, but two that go on into each other share the place: else each would lie at a height of its own there.
    spot = {}
    keep += [{"id": i, "t": {"highway": "rail", **t}, "nodes": [-10 ** 12 - spot.setdefault(tuple(q), len(spot)) for q in np.round(p, 2).tolist()], "pts": p} for i, t, p in osm.rails()]
    keep = at_border(keep)
    for w in keep:  # points twice in the same place
        far = np.r_[True, np.hypot(*np.diff(w["pts"], axis=0).T) > 0.02]
        far[-1] = True
        w["nodes"], w["pts"] = [n for n, f in zip(w["nodes"], far) if f], w["pts"][far]
    keep = [w for w in keep if len(w["pts"]) > 1]
    curves.round_ways(keep, lambda w: 10 if w["t"]["highway"] in CARS or w["t"]["highway"] == "rail" else 5, set(), Polygon())
    uses = defaultdict(int)
    for w in keep:
        for k, n in enumerate(w["nodes"]):
            uses[n] += 1 if 0 < k < len(w["nodes"]) - 1 else 2
    edges, place = [], {}
    for w in keep:
        t, start = w["t"], 0
        kind = t["highway"]
        for k in range(1, len(w["nodes"])):
            if uses[w["nodes"][k]] < 2 and k < len(w["nodes"]) - 1:
                continue
            p = np.asarray(w["line"][w["where"][start]:w["where"][k] + 1], float)
            line = shapely.simplify(LineString(p), 0.02)
            a, b = w["nodes"][start], w["nodes"][k]
            start = k
            if line.length < 0.05:
                continue
            place.setdefault(a, p[0]), place.setdefault(b, p[-1])
            edges.append({"id": w["id"], "a": a, "b": b, "line": line, "k": kind, "w": 3.6 if kind == "rail" else round(width(t), 1), "c": 5 if kind == "rail" else surface(t), "n": t.get("name") if kind != "rail" else None,
                          "o": (t.get("oneway") == "yes" or t.get("junction") == "roundabout") and kind != "cycleway", "both": t.get("oneway:bicycle") == "no", "x": lanes.closed(t), "only": kind == "rail" or kinds.cars_only(t),
                          "up": YES(t.get("bridge")), "down": YES(t.get("tunnel")) and t.get("tunnel") != "building_passage", "layer": int(max(-5, min(5, float(t["layer"])))) if t.get("layer", "").lstrip("-").isdigit() else 0,
                          "roofed": t.get("tunnel") == "building_passage" or YES(t.get("covered")), "private": t.get("access") in ("private", "no"), "junction": t.get("junction")})
    edges = [e for e in edges if e["w"] > 0]
    return edges, place


def indoors(edges, houses, say=print):
    """Leave out yard roads that go into a house: loading bays and car parks beneath shopping centres."""
    ask = [i for i, e in enumerate(edges) if e["k"] == "service" and (e["down"] or e["roofed"])]
    lines = [edges[i]["line"] for i in ask]
    long = defaultdict(float)
    for m, j in zip(*STRtree(houses).query(lines, predicate="intersects")):
        long[ask[m]] += lines[m].intersection(houses[j]).length
    gone = {i for i, v in long.items() if v > 6}
    say("yard roads that go into houses, left out", len(gone))
    return [e for i, e in enumerate(edges) if i not in gone]


def drawn_together(edges, place, say=print):
    """Two ways that go on into each other, but for a few metres to the side: mappers join a cycleway to a street so. Whoever rides there would have to turn off and back again, so the narrower one is led to where the other is."""
    at = defaultdict(list)
    for i, e in enumerate(edges):
        at[e["a"]].append((i, 0))
        at[e["b"]].append((i, -1))

    def away(i, end):
        c = shapely.get_coordinates(edges[i]["line"])[:: 1 if end == 0 else -1]
        l = LineString(c)
        q = np.array(l.interpolate(min(6, l.length)).coords[0]) - c[0]
        return q / max(np.hypot(*q), 1e-6)
    level = lambda e: not (e["up"] or e["down"] or e["only"] or e["k"] == "rail" or e["layer"])
    touched, gone, made = set(), set(), 0
    for i, e in sorted(enumerate(edges), key=lambda q: (q[1]["line"].length, q[1]["id"], q[1]["a"])):
        if e["line"].length > 7:
            break
        a, b = e["a"], e["b"]
        if a == b or a < 0 or b < 0 or not level(e) or len(at[a]) < 2 or len(at[b]) < 2 or {a, b} & touched:
            continue
        A, B = ([(j, k) for j, k in at[n] if j != i] for n in (a, b))
        if not all(level(edges[j]) for j, _ in A + B):
            continue
        v = np.array(e["line"].coords[-1]) - e["line"].coords[0]
        v /= max(np.hypot(*v), 1e-6)
        # In at one end and out at the other in about the same direction, and the link across it.
        if not any(-(u := away(*p)) @ (w := away(*q)) > 0.7 and abs(u @ v) < 0.65 and abs(w @ v) < 0.65 for p in A for q in B):
            continue
        rank = lambda l, n: (max(edges[j]["w"] for j, _ in l), len(l), n)
        (stay, _), (go, moved) = sorted(((a, A), (b, B)), key=lambda q: rank(q[1], q[0]), reverse=True)
        if max(edges[j]["w"] for j, _ in moved) > 4.5 or any(edges[j]["a"] == edges[j]["b"] for j, _ in moved):
            continue
        shift = np.asarray(place[stay], float) - place[go]
        for j, end in moved:
            l = edges[j]["line"]
            s = np.unique(np.r_[shapely.line_locate_point(l, shapely.points(shapely.get_coordinates(l))), np.linspace(0, l.length, max(2, math.ceil(l.length / 3)))])
            c = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
            t = 1 - np.clip((s if end == 0 else l.length - s) / min(18, l.length), 0, 1)
            c = c + shift * (t * t * (3 - 2 * t))[:, None]
            edges[j]["line"] = shapely.simplify(LineString(c), 0.05)
            edges[j]["a" if end == 0 else "b"] = stay
            at[stay].append((j, end))
        at[stay] = [q for q in at[stay] if q[0] != i]
        touched |= {a, b} | {edges[j][n] for j, _ in moved for n in "ab"}
        gone.add(i)
        made += 1
    say("ways drawn together", made)
    return [e for i, e in enumerate(edges) if i not in gone and not (e["a"] == e["b"] and e["line"].length < 12)]


def stubs(edges, say=print):
    """Leave out yard roads and bits of path that end soon and lead nowhere."""
    n0 = len(edges)
    while True:
        degree = defaultdict(int)
        for e in edges:
            degree[e["a"]] += 1
            degree[e["b"]] += 1
        def dead(e):
            if e["a"] == e["b"]:
                return e["line"].length < 25 and e["k"] in ("service", "path")
            if min(degree[e["a"]], degree[e["b"]]) > 1 or min(e["a"], e["b"]) < 0 and e["a"] > -10 ** 12 and e["b"] > -10 ** 12:
                return False
            if e["up"] and e["k"] not in ("path", "track", "rail"):  # and what ends in the air goes into one, or onto its roof
                return True
            if e["down"] and e["k"] != "rail":  # what ends below ground goes into a hall under some house, and would lift the streets above it
                return True
            if e["n"]:
                return False
            return e["line"].length < {"service": 200 if e["private"] else STUB, "path": 20, "track": 20, "footway": 20, "cycleway": 6}.get(e["k"], 0)
        left = [e for e in edges if not dead(e)]
        if len(left) == len(edges):
            say("short ends left out", n0 - len(edges))
            return edges
        edges = left


def joined(edges, place, say=print):
    """Ways that end a few metres short of another, straight ahead: a mapper left the gap, mostly across a street where only a crossing on foot is drawn."""
    degree = defaultdict(int)
    for e in edges:
        degree[e["a"]] += 1
        degree[e["b"]] += 1
    lines = np.array([e["line"] for e in edges], dtype=object)
    tree, new, made, cuts = STRtree(lines), max(place) + 1, 0, defaultdict(list)
    at_end = {}
    for i, e in enumerate(edges):
        for n in (e["a"], e["b"]):
            at_end[n] = i
    for n in sorted(n for n, d in degree.items() if d == 1 and n > 0):
        i = at_end[n]
        e = edges[i]
        if e["only"] or e["up"] or e["down"] or e["a"] == e["b"]:
            continue
        end, l = Point(place[n]), e["line"]
        back = l.interpolate(max(0, l.length - 6) if e["b"] == n else min(6, l.length))
        reach = 14 if e["k"] in ("cycleway", "footway", "path", "track", "pedestrian") else 6
        best = None
        for j in tree.query(end, predicate="dwithin", distance=reach):
            o = edges[j]
            if j == i or o["only"] or o["up"] or o["down"] or n in (o["a"], o["b"]):
                continue
            s = lines[j].project(end)
            q = lines[j].interpolate(s)
            on, ahead = np.array([q.x - end.x, q.y - end.y]), np.array([end.x - back.x, end.y - back.y])
            d = float(np.hypot(*on))
            free = d - o["w"] / 2 - 2.5  # what is left to cross beyond the other's edge
            if d > 0.3 and (free > 3.5 or ahead @ on < 0.35 * d * np.hypot(*ahead)):
                continue
            if best is None or d < best[0]:
                best = d, j, s
        if best:
            cuts[best[1]].append((best[2], n))
    drop = set()
    for j, l in cuts.items():
        o, long = edges[j], lines[j].length
        rest, start, a = [], 0.0, o["a"]
        for s, n in sorted(l):
            near = o["a"] if s < 3 else o["b"] if long - s < 3 else a if s - start < 1.5 and start > 0 else None
            if near is None:
                piece = substring(lines[j], start, s)
                rest.append({**o, "a": a, "b": new, "line": piece})
                place[new] = np.array(piece.coords[-1])
                near, a, start, new = new, new, s, new + 1
            if math.dist(place[near], place[n]) > 0.05:
                e = edges[at_end[n]]
                edges.append({**e, "a": n, "b": near, "line": LineString([place[n], place[near]]), "n": None})
            else:
                e = edges[at_end[n]]
                e["a"], e["b"] = near if e["a"] == n else e["a"], near if e["b"] == n else e["b"]
            made += 1
        if rest:
            drop.add(j)
            edges += [*rest, {**o, "a": a, "line": substring(lines[j], start, long)}]
    say("ways joined to the one ahead", made)
    return [e for i, e in enumerate(edges) if i not in drop]


def crossings(edges, place, say=print):
    """Where a way goes beneath another without a bridge in the map, by a tunnel or by its layer, the upper one gets a piece of bridge. Returns also where ways cross on the same level without meeting."""
    lines = np.array([e["line"] for e in edges], dtype=object)
    a, b = STRtree(lines).query(lines, predicate="crosses")
    cuts, odd = defaultdict(list), []
    for i, j in zip(a.tolist(), b.tolist()):
        if i >= j:
            continue
        e, o = edges[i], edges[j]
        level = lambda q: q["layer"] or (1 if q["up"] else -1 if q["down"] else 0)
        if level(e) == level(o) or e["up"] and not o["up"] or o["up"] and not e["up"]:
            if level(e) == level(o) and not {e["a"], e["b"]} & {o["a"], o["b"]} and "rail" not in (e["k"], o["k"]):
                c = lines[i].intersection(lines[j]).centroid
                odd.append((e["k"], o["k"], round(c.x), round(c.y)))
            continue
        k, low = (i, o) if level(e) > level(o) else (j, e)
        if edges[k]["up"]:
            continue
        for q in shapely.get_parts(lines[i].intersection(lines[j])):
            if q.geom_type != "Point":
                continue
            s = lines[k].project(q)
            u, v = (np.array(l.interpolate(min(l.length, l.project(q) + 1)).coords[0]) - np.array(l.interpolate(max(0, l.project(q) - 1)).coords[0]) for l in (lines[k], low["line"]))
            sin = abs(u[0] * v[1] - u[1] * v[0]) / max(np.hypot(*u) * np.hypot(*v), 1e-6)
            half = min(22, (low["w"] / 2 + 2.2) / max(0.35, sin) + edges[k]["w"] / 2 * math.sqrt(1 - min(1, sin) ** 2) / max(0.35, sin))
            cuts[k].append((s - half, s + half))
    new, drop, made = max(place) + 1, set(), 0
    for k, l in cuts.items():
        e, long, spans = edges[k], lines[k].length, []
        for lo, hi in sorted((max(0, lo), min(lines[k].length, hi)) for lo, hi in l):
            lo, hi = 0 if lo < 2 else lo, long if long - hi < 2 else hi
            if spans and lo - spans[-1][1] < 4:
                spans[-1][1] = max(hi, spans[-1][1])
            else:
                spans.append([lo, hi])
        drop.add(k)
        ends, a = [], e["a"]
        s = sorted({0.0, float(long), *(float(v) for q in spans for v in q)})
        for lo, hi in zip(s, s[1:]):
            piece = substring(lines[k], lo, hi)
            if hi >= long:
                n = e["b"]
            else:
                n, new = new, new + 1
                place[n] = np.array(piece.coords[-1])
            up = any(q[0] <= lo and hi <= q[1] for q in spans)
            ends.append({**e, "a": a, "b": n, "line": piece, "up": up, "over": up, "layer": 1 if up else e["layer"]})
            made += up
            a = n
        edges += ends
    say("short bridges over cuttings", made, "crossings that do not meet", len(odd), odd[:12])
    return [e for i, e in enumerate(edges) if i not in drop], odd


def ground_at(p):
    """The survey at places of the sheet, in metres; not a number where it has none."""
    return draft_measured.at(E0 + p[:, 0], N0 - p[:, 1])


# Room below a deck, from road to road, by what runs there.
ROOM = {"rail": 5.8, "service": 3.4, "track": 3.4, "cycleway": 3.0, "footway": 3.0, "path": 2.9, "pedestrian": 3.0}


def passes(edges):
    """Where a way runs beneath another: (upper, lower, place, room it needs, whether the survey shows the upper one there)."""
    lines = np.array([e["line"] for e in edges], dtype=object)
    ups = np.flatnonzero([bool(e["up"]) for e in edges])
    a, b = STRtree(lines).query(lines[ups], predicate="crosses")
    rows, ask = [], []
    for u, l in zip(ups[a].tolist(), b.tolist()):
        e, o = edges[u], edges[l]
        if {e["a"], e["b"]} & {o["a"], o["b"]} or o["up"] and (o["layer"], l) >= (e["layer"], u):
            continue
        for q in shapely.get_parts(lines[u].intersection(lines[l])):
            if q.geom_type != "Point":
                continue
            t = lines[l].project(q)
            v = np.array(lines[l].interpolate(min(lines[l].length, t + 1)).coords[0]) - np.array(lines[l].interpolate(max(0, t - 1)).coords[0])
            c, p = shapely.get_coordinates(lines[u]), np.array(q.coords[0])
            w = c[-1] - c[0]
            sin = max(0.4, abs(v[0] * w[1] - v[1] * w[0]) / max(np.hypot(*v) * np.hypot(*w), 1e-6))
            v = v / max(np.hypot(*v), 1e-6) * ((e["w"] / 2 + 1) / sin + 8)
            out = lambda m, n: c[m] + (c[m] - c[n]) / max(np.hypot(*(c[m] - c[n])), 1e-6) * 6
            rows.append((u, l, p, ROOM.get(o["k"], 4.5)))
            ask += [p, p - v, p + v, out(0, 1), out(-1, -2)]
    if not rows:
        return []
    y = ground_at(np.array(ask)).reshape(-1, 5)
    found = []
    for (u, l, p, room), (here, l0, l1, u0, u1) in zip(rows, y):
        below, above = min(l0, l1), (u0 + u1) / 2
        top = abs(here - above) < abs(here - below) if above - below > 1 else bool(edges[l]["down"] or edges[u].get("over"))
        found.append((u, l, p, room, bool(top)))
    return found


def on_itself(points, xy, d, wide):
    """The height the city measured on each way itself, sample by sample: what most points there share, or none. Blending points by distance would let a yard on a garage win over the street beside it."""
    if len(xy) > 50000:  # a table of all with all of their neighbours would take gigabytes
        parts = [on_itself(points, xy[k:k + 50000], d[k:k + 50000], wide[k:k + 50000]) for k in range(0, len(xy), 50000)]
        return tuple(np.concatenate(p) for p in zip(*parts))
    far, at = cKDTree(points[:, :2]).query(xy, k=16, distance_upper_bound=12)
    got = np.isfinite(far)
    v = np.r_[points, [[0, 0, np.nan]]][np.where(got, at, len(points))]
    off = v[:, :, :2] - xy[:, None]
    along, across = np.abs(np.einsum("ijk,ik->ij", off, d)), np.abs(off[:, :, 0] * d[:, None, 1] - off[:, :, 1] * d[:, None, 0])
    return draft_measured.shared(np.where(got & (along < 2.2) & (across < wide[:, None] / 2 + 1.2), v[:, :, 2], np.nan))


def hidden(edges, y, of, var, step, sign):
    """Samples of ways that are said to run low (`sign` -1) or high (1) where the survey shows something else above or below them: what no way of theirs could climb to from its lowest (highest) places."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    some = np.array([e["layer"] * sign > 0 or bool(e["down"]) and sign < 0 for e in edges])[of]
    grade = np.array([0.08 if e["k"] in CARS else 0.12 for e in edges])[of]
    v, n = np.where(np.isfinite(y), -sign * y, 1e4), int(var.max()) + 1
    pair = np.flatnonzero((of[1:] == of[:-1]) & some[1:])
    low = np.full(n, 1e4)
    np.minimum.at(low, var[some], v[some])
    at = np.flatnonzero(low < 1e4)
    if not len(at):
        return np.zeros(len(y), bool)
    base = low[at].min() - 1
    a, b, c = np.r_[var[pair], np.full(len(at), n)], np.r_[var[pair + 1], at], np.r_[np.maximum(grade[pair + 1] * step[of[pair + 1]], 1e-3), low[at] - base]
    order = np.lexsort((c, b, a))
    a, b, c = a[order], b[order], c[order]
    once = np.r_[True, (np.diff(a) != 0) | (np.diff(b) != 0)]
    reach = dijkstra(coo_matrix((c[once], (a[once], b[once])), (n + 1, n + 1)).tocsr(), directed=False, indices=n) + base
    return some & (v > reach[var] + 1)


def chains(edges):
    """Bridges from end to end: lists of pieces that go straight on into each other, each with whether it is followed from its beginning to its end."""
    at = defaultdict(list)
    for i, e in enumerate(edges):
        if e["up"]:
            c = shapely.get_coordinates(e["line"])
            for v, u in ((e["a"], c[1] - c[0]), (e["b"], c[-2] - c[-1])):
                at[v].append((i, u / max(np.hypot(*u), 1e-6)))
    next_ = {}
    for v, l in at.items():
        done = set()
        for c, i, j in sorted((float(p[1] @ q[1]), p[0], q[0]) for m, p in enumerate(l) for q in l[:m]):
            if c < -0.8 and i != j and not {i, j} & done:
                done |= {i, j}
                next_[i, v], next_[j, v] = j, i
    out, seen = [], set()
    for start in (True, False):  # from the ends; what is left are rings
        for i, e in enumerate(edges):
            if not e["up"] or i in seen or start and (i, e["a"]) in next_ and (i, e["b"]) in next_:
                continue
            v, l = e["b"] if (i, e["a"]) not in next_ else e["a"], []
            while i is not None and i not in seen:
                seen.add(i)
                l.append((i, v == edges[i]["b"]))
                i = next_.get((i, v))
                if i is not None:
                    v = edges[i]["a"] if edges[i]["b"] == v else edges[i]["b"]
            out.append(l)
    return out


def heights(edges, say=print):
    """Gives each edge `s`, even steps along it, `xy` and `y`, the heights there."""
    node, ids, first = {}, [], []
    for e in edges:
        n = max(1, math.ceil(e["line"].length / STEP))
        e["s"] = np.linspace(0, e["line"].length, n + 1)
        for v in (e["a"], e["b"]):
            node.setdefault(v, len(node))
    total = len(node)
    for e in edges:
        m = len(e["s"]) - 2
        ids.append(np.r_[node[e["a"]], np.arange(total, total + m), node[e["b"]]])
        total += m
    many = np.array([len(e["s"]) for e in edges])
    first = np.r_[0, np.cumsum(many)]
    of = np.repeat(np.arange(len(edges)), many)
    s, var = np.concatenate([e["s"] for e in edges]), np.concatenate(ids)
    lines = np.array([e["line"] for e in edges], dtype=object)
    xy = shapely.get_coordinates(shapely.line_interpolate_point(lines[of], s))
    long = np.array([e["line"].length for e in edges])
    d = shapely.get_coordinates(shapely.line_interpolate_point(lines[of], np.minimum(s + 0.5, long[of]))) - shapely.get_coordinates(shapely.line_interpolate_point(lines[of], np.maximum(s - 0.5, 0)))
    d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    wide = np.array([e["w"] for e in edges])
    # The middle of what the survey has across the way: a ditch or a car on one side does not count.
    across = np.stack([ground_at(xy + np.column_stack([-d[:, 1], d[:, 0]]) * (wide[of] * k)[:, None]) for k in (-0.36, -0.18, 0, 0.18, 0.36)])
    raw = np.nanmedian(across, 0)
    known = np.isfinite(raw)
    raw = np.where(known, raw, 0)
    apart = np.array([e["up"] or e["down"] for e in edges])
    w0 = np.where(known & ~apart[of], 1.0, 0.0)
    # Beside a bridge or a cutting the survey falls or rises before the way does.
    near = np.zeros(len(s))
    spans = STRtree(lines[apart])
    if apart.any():
        q, _ = spans.query(shapely.points(xy), predicate="dwithin", distance=25)
        near[np.unique(q)] = 1
        q, _ = spans.query(shapely.points(xy), predicate="dwithin", distance=5)
        close = np.zeros(len(s), bool)
        close[np.unique(q)] = True
        ends = {n for e in edges if e["up"] or e["down"] for n in (e["a"], e["b"])}
        touch = np.array([e["a"] in ends or e["b"] in ends for e in edges])
        w0[close & touch[of]] *= 0.05
    points, deck = draft_measured.everything()
    points[:, 0], points[:, 1] = points[:, 0] - E0, N0 - points[:, 1]
    free = np.flatnonzero(~apart[of])
    own, many_ = on_itself(points[~deck], xy[free], d[free], wide[of[free]])
    # Beside a bridge a point may lie on the deck above.
    ok = (many_ >= 2) & (np.abs(own - raw[free]) > 0.25) & ((near[free] == 0) | (own - raw[free] < 1.2)) | (many_ >= 2) & ~known[free]
    before = raw[free].copy()
    raw[free[ok]], known[free[ok]] = own[ok], True
    w0[free[ok]] = np.maximum(w0[free[ok]], np.where((near[free[ok]] > 0) & (own[ok] > before[ok] - 0.5), 0.05, 1))
    say("samples with points of the city on the way itself", int((many_ >= 2).sum()), "where they correct the ground", int(ok.sum()))
    for sign in (-1, 1):
        off = hidden(edges, np.where(known, raw, np.nan), of, var, long / (many - 1), sign)
        w0[off] = 0
        say("samples where the survey shows", "what lies above" if sign < 0 else "what lies below", int(off.sum()))
    # Where one way passes below another the survey shows only one of them.
    below = passes(edges)
    touching = defaultdict(set)
    for i, e in enumerate(edges):
        touching[e["a"]].add(i)
        touching[e["b"]].add(i)
    strange, gap_c, gap_v, gap_need = set(), [], [], []
    down = np.array([bool(e["down"]) for e in edges])
    w0 = np.where(known & down[of], 0.01, w0)
    # Streets below others have been measured too, and lie well under what the survey shows there.
    at = np.flatnonzero(down[of])
    own, many_ = on_itself(points[~deck], xy[at], d[at], wide[of[at]])
    ok = (many_ >= 2) & (~known[at] | (own < raw[at] - 1))
    say("samples below others with points of the city on them", int(ok.sum()))
    under_ = at[ok]
    raw[under_], known[under_] = own[ok], True

    def on_way(i, p, sign):
        t = lines[i].project(shapely.Point(p)) / (long[i] / (many[i] - 1))
        k = min(int(t), many[i] - 2)
        f = min(max(t - k, 0), 1)
        return [var[first[i] + k], var[first[i] + k + 1]], [sign * (1 - f), sign * f]
    for u, l, p, room, top in below:
        U, L = (touching[edges[k]["a"]] | touching[edges[k]["b"]] for k in (u, l))
        both = U & L
        strange |= {q for i in U - both for j in L - both for q in (i * len(edges) + j, j * len(edges) + i)}
        for i in {l} | {i for i in L - both if not edges[i]["up"]}:
            part = np.arange(first[i], first[i + 1])
            under = part[shapely.distance(lines[u], shapely.points(xy[part])) < wide[u] / 2 + (5 if top else 2.5)]
            w0[under] = np.where(known[under] & (not top) & (not edges[i]["up"]), 1.0, 0.0)
        if top:
            part = np.arange(first[u], first[u + 1])
            over = part[np.hypot(*(xy[part] - p).T) < wide[l] / 2 + 3]
            w0[over] = np.where(known[over], 1.0, 0.0)
        # Room under the whole width of the deck: whoever comes in with less than 1.5 m above would ride up onto it.
        ask = [(l, p, room)]
        for i in {l} | {i for i in L - both if not edges[i]["up"]}:
            part = np.arange(first[i], first[i + 1])
            ask += [(i, xy[k], room - 0.3) for k in part[shapely.distance(lines[u], shapely.points(xy[part])) < wide[u] / 2 + 1]]
        for i, q, need in ask:
            (c, v), (c1, v1) = on_way(u, q, 1), on_way(i, q, -1)
            gap_c.append(c + c1)
            gap_v.append(v + v1)
            gap_need.append(need)
    w0[under_] = 1.0
    # Tracks have junctions of their own. Where neither they nor the way are on a bridge they cross on the level.
    rail = np.flatnonzero([e["k"] == "rail" and not (e["up"] or e["down"]) for e in edges])
    level_c, level_v = [], []
    high_ = STRtree([lines[i] for i, e in enumerate(edges) if e["up"]])
    if len(rail):
        for u, l in zip(*STRtree(lines).query(lines[rail], predicate="crosses")):
            u = rail[u]
            if edges[l]["k"] == "rail" or edges[l]["up"] or edges[l]["down"]:
                continue
            for q in shapely.get_parts(lines[u].intersection(lines[l])):
                # Right beside a bridge the bridge is only mapped too short.
                if q.geom_type == "Point" and not len(high_.query(q, predicate="dwithin", distance=30)):
                    (c, v), (c1, v1) = on_way(u, q, 1), on_way(l, q, -1)
                    level_c.append(c + c1)
                    level_v.append(v + v1)
    say("level crossings", len(level_c))
    # A bridge does not hang: between its ends it is no lower than the straight line, but for long walkways of boards, which lie on the ground.
    hangs = len(gap_need), []
    rows_of, whole = chains(edges), np.arange(len(edges))
    for l in rows_of:
        whole[[i for i, _ in l]] = l[0][0]
        full = sum(long[i] for i, _ in l)
        if 12 < full < 220:
            at = np.concatenate([np.arange(first[i], first[i + 1])[::1 if on else -1] for i, on in l])
            run = np.concatenate([[0], np.cumsum(np.where(of[at[1:]] == of[at[:-1]], np.abs(np.diff(s[at])), 0))]) / full
            a, b = at[0], at[-1]
            for k, f in zip(at[1:-1], run[1:-1]):
                gap_c.append([var[k], var[a], var[b], var[b]])
                gap_v.append([1, f - 1, -f, 0])
                gap_need.append(0)
                hangs[1].append(l[0][0])
    gap_c, gap_v, gap_need = np.array(gap_c, int).reshape(-1, 4), np.array(gap_v, float).reshape(-1, 4), np.array(gap_need, float)
    tight = np.zeros(len(gap_need), bool)
    # The city measured the edges of its decks too.
    high = np.flatnonzero(np.array([bool(e["up"] and not e.get("over")) for e in edges])[of])
    if deck.any() and len(high):
        own, many_ = on_itself(points[deck], xy[high], d[high], wide[of[high]] + 3)
        got = many_ >= 2
        raw[high[got]], known[high[got]], w0[high[got]] = own[got], True, 1.0
        # Unless the city has measured that it does.
        told = np.bincount(whole[of[high[got]]], minlength=len(edges)) >= 3
        gap_need[hangs[0]:][told[np.array(hangs[1], int)]] = -99
        say("samples on decks", len(high), "with a height from the city", int(got.sum()))
    say("samples", len(s), "unknowns", total, "km", round(long.sum() / 1000), "bridges", sum(e["up"] for e in edges), "cuttings", sum(e["down"] for e in edges))

    rows, cols, vals, rhs, count = [], [], [], [], 0
    def add(c, v, r):
        nonlocal count
        m = len(c)
        rows.append(np.repeat(np.arange(count, count + m), c.shape[1]))
        cols.append(c.ravel())
        vals.append(v.ravel())
        rhs.append(np.broadcast_to(r, m).astype(float))
        count += m
    # A bridge that nothing leads to, such as one of a railway: its ends lie on the bank before it.
    count_ = defaultdict(int)
    for e in edges:
        count_[e["a"]] += 1
        count_[e["b"]] += 1
    loose = [(k, d[k] * g) for i, e in enumerate(edges) if e["up"] for k, g, v in ((first[i], -8, e["a"]), (first[i + 1] - 1, 8, e["b"])) if count_[v] == 1]
    if loose:
        k, v = np.array([q[0] for q in loose]), np.array([q[1] for q in loose])
        bank = ground_at(xy[k] + v)
        ok = np.isfinite(bank) & (w0[k] == 0)
        raw[k[ok]], known[k[ok]], w0[k[ok]] = bank[ok], True, 1.0
    raw = np.where(known, np.maximum(raw, LEAST), raw)
    # The ground as it is over some metres, without its grain: the way must keep to it, and may be as steep.
    even = raw.copy()
    row = np.flatnonzero((of[1:-1] == of[:-2]) & (of[1:-1] == of[2:]) & known[1:-1] & known[:-2] & known[2:]) + 1
    even[row] = (raw[row - 1] + 2 * raw[row] + raw[row + 1]) / 4
    lean = np.zeros(len(s))
    a = np.flatnonzero((of[1:] == of[:-1]) & known[1:] & known[:-1])
    g = np.abs(even[a + 1] - even[a]) / np.maximum(s[a + 1] - s[a], 0.5)
    np.maximum.at(lean, a, g)
    np.maximum.at(lean, a + 1, g)
    sound = (w0 >= 1) & (near == 0) & (np.abs(even - raw) < 0.12) & (lean < np.array([{"path": 0.35, "track": 0.25, "footway": 0.3, "cycleway": 0.3}.get(e["k"], 0.2) for e in edges])[of])
    # Where nothing else is known at all, near the ground.
    prior, times = np.zeros(total), np.zeros(total)
    np.add.at(prior, var[known], raw[known])
    np.add.at(times, var[known], 1)
    mean = np.bincount(of[known], raw[known], len(edges)) / np.maximum(np.bincount(of[known], minlength=len(edges)), 1)
    fill = np.zeros(total)
    fill[var] = mean[of]
    prior = np.where(times > 0, prior / np.maximum(times, 1), fill)
    stiff = np.array([SOFTLY.get(e["k"], 6) for e in edges])
    step = long / (many - 1)

    def bends(extra):
        # Within an edge, and through a junction from the arm that comes in to the one that goes straightest on.
        mid = np.flatnonzero((np.arange(len(s)) != first[of]) & (np.arange(len(s)) != first[of + 1] - 1))
        h, l = step[of[mid]], stiff[of[mid]] * extra[mid]
        k = l ** 2 / h ** 2 * np.sqrt(h)
        add(np.stack([var[mid - 1], var[mid], var[mid + 1]], 1), np.stack([k, -2 * k, k], 1), 0)
        add(through[:, :3], through_v * np.maximum(extra[through[:, 3]], extra[through[:, 4]])[:, None] ** 2, 0)
    arms = defaultdict(list)
    for i, e in enumerate(edges):
        a, b = first[i], first[i + 1] - 1
        arms[e["a"]].append((i, a, a + 1, d[a]))
        arms[e["b"]].append((i, b, b - 1, -d[b]))
    through, through_v = [], []
    for l in arms.values():
        pairs = sorted((float(p[3] @ q[3]), m, n) for m, p in enumerate(l) for n, q in enumerate(l[:m]))
        done = set()
        for c, m, n in pairs:
            if c > -0.8 or m in done or n in done:
                continue
            done |= {m, n}
            p, q = l[m], l[n]
            h0, h1, L = step[p[0]], step[q[0]], min(stiff[p[0]], stiff[q[0]])
            k = L ** 2 * np.sqrt((h0 + h1) / 2) * 2 / (h0 + h1)
            through.append((var[p[2]], var[p[1]], var[q[2]], p[1], q[1]))
            through_v.append((k / h0, -k / h0 - k / h1, k / h1))
    through, through_v = np.array(through), np.array(through_v)

    # A way within the width of a wider one is part of the same asphalt.
    pts = shapely.points(xy)
    q, j = STRtree(lines).query(pts, predicate="dwithin", distance=wide[of] * 0 + 14)
    ok = (of[q] != j) & ((wide[j] > wide[of[q]]) | (wide[j] == wide[of[q]]) & (j < of[q]))
    q, j = q[ok], j[ok]
    far = shapely.distance(pts[q], lines[j])
    ok = far < wide[j] / 2 + 0.4
    ok[ok] &= ~((near[q[ok]] > 0) & np.isin(of[q[ok]].astype(np.int64) * len(edges) + j[ok], np.fromiter(strange, np.int64, len(strange))))
    q, j, far = q[ok], j[ok], far[ok]
    t = shapely.line_locate_point(lines[j], pts[q])
    na, nb = np.array([node[e["a"]] for e in edges]), np.array([node[e["b"]] for e in edges])
    i = of[q]
    share = (na[i] == na[j]) | (na[i] == nb[j]) | (nb[i] == na[j]) | (nb[i] == nb[j])
    ends = np.minimum(np.where((na[i] == na[j]) | (na[i] == nb[j]), s[q], 1e9), np.where((nb[i] == na[j]) | (nb[i] == nb[j]), long[i] - s[q], 1e9))
    layer = np.array([e["layer"] if e["up"] or e["down"] else 0 for e in edges])
    same = (~apart[i] & ~apart[j]) | (share & (ends < wide[j] + 3)) | (apart[i] & apart[j] & (layer[i] == layer[j]))
    # Of several, the nearest in proportion to its width.
    order = np.lexsort((far / wide[j], q))
    order = order[same[order]]
    order = order[np.r_[True, np.diff(q[order]) != 0]] if len(order) else order
    q, j, t = q[order], j[order], t[order]
    k = np.minimum((t / step[j]).astype(int), many[j] - 2)
    f = np.clip(t / step[j] - k, 0, 1)
    tie_c, tie_v = np.stack([var[q], var[first[j] + k], var[first[j] + k + 1]], 1), np.stack([np.ones(len(q)), f - 1, -f], 1)
    ok = (tie_c[:, 0] != tie_c[:, 1]) & (tie_c[:, 0] != tie_c[:, 2])
    tie_c, tie_v = tie_c[ok], tie_v[ok]
    say("samples that lie on a wider way", len(tie_c))

    h = step[of]
    ends_ = (np.arange(len(s)) == first[of]) | (np.arange(len(s)) == first[of + 1] - 1)
    share_ = np.where(ends_, h / 2, h) * np.clip(wide[of] / 4, 0.4, 2.5)
    weight, extra, y = w0.copy(), np.ones(len(s)), None
    limit = np.array([{"motorway": .06, "motorway_link": .08, "rail": .03, "secondary": .08, "tertiary": .1, "residential": .13, "unclassified": .13, "living_street": .13, "cycleway": .12, "service": .16, "pedestrian": .12, "track": .2, "footway": .2}.get(e["k"], .28) for e in edges])
    limit = np.where(sound, np.maximum(limit[of], 1.1 * lean + 0.01), limit[of])
    for turn in range(7):
        rows, cols, vals, rhs, count = [], [], [], [], 0
        on = weight > 0
        r = np.sqrt(weight[on] * share_[on])
        add(var[on][:, None], r[:, None], r * raw[on])
        add(np.arange(total)[:, None], np.full((total, 1), 1e-3), 1e-3 * prior)
        bends(extra)
        add(tie_c, tie_v * 6, 0)
        if level_c:
            add(np.array(level_c), np.array(level_v) * 6, 0)
        if tight.any():
            add(gap_c[tight], gap_v[tight] * 8, 8 * gap_need[tight])
        A = sparse.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), (count, total))
        x = splu((A.T @ A).tocsc(), permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True}).solve(A.T @ np.concatenate(rhs))
        y = x[var]
        off = raw - y
        room = (gap_v * x[gap_c]).sum(1)
        tight |= room < gap_need - 0.02
        # Near bridges and cuttings what lies far off the line is another ground; elsewhere only what is far off indeed.
        fit = np.where(near > 0, 0.35, 1.2)
        weight = w0 / (1 + (off / fit) ** 2)
        # Good ground holds the way the more, the further that would leave it.
        weight = np.where(sound, w0 * np.clip((off / 0.1) ** 2, 1, 30), weight)
        grade = np.zeros(len(s))
        g = np.abs(np.diff(y)) / np.maximum(h[1:], 0.05)
        inside = of[1:] == of[:-1]
        grade[:-1] = np.where(inside, g, 0)
        grade[1:] = np.maximum(grade[1:], np.where(inside, g, 0))
        steep = grade > limit
        say(f"  turn {turn}: off the survey, m, half / 95 % / 99 %", *np.round(np.percentile(np.abs(off[w0 > 0.5]), [50, 95, 99]), 2), "ways below others with too little room", int((room < gap_need - 0.25).sum()), "steeper than its kind", round(float((steep * h).sum() / 1000), 1), "km")
        if turn < 6:
            # Steeper than its kind of way ever is: the survey has something else here. Even it out over a longer way.
            extra = np.where(steep, np.minimum(extra * 1.35, 3.5), extra)
            spread = np.maximum(extra, np.maximum(np.r_[extra[1:], 1], np.r_[1, extra[:-1]]))
            extra = np.where(np.r_[inside, False] | np.r_[False, inside], np.maximum(extra, 0.92 * spread), extra)
    for i, e in enumerate(edges):
        u = slice(first[i], first[i + 1])
        e["xy"], e["y"], e["raw"] = xy[u], y[u], np.where(known[u], raw[u], np.nan)
    return edges


def lengthened(edges, say=print):
    """Bridges are often mapped shorter than the way below is wide. Where a way would lie on the ground right over another one that is much lower, its bridge goes on. After `heights`, whose steps it cuts at."""
    lines = np.array([e["line"] for e in edges], dtype=object)
    many = np.array([len(e["s"]) for e in edges])
    of = np.repeat(np.arange(len(edges)), many)
    first = np.r_[0, np.cumsum(many)]
    xy, y = np.concatenate([e["xy"] for e in edges]), np.concatenate([e["y"] for e in edges])
    up, wide = np.array([bool(e["up"]) for e in edges]), np.array([e["w"] for e in edges])
    on = np.flatnonzero(~up[of])
    # Its middle and both its edges: a wide road over a slanting way needs a longer opening.
    d = np.concatenate([np.gradient(e["xy"], axis=0) for e in edges])
    d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
    side = np.column_stack([-d[:, 1], d[:, 0]]) * (wide[of] * 0.5)[:, None]
    ask, whose = np.concatenate([xy[on], xy[on] + side[on], xy[on] - side[on]]), np.tile(on, 3)
    q, j = STRtree(lines).query(shapely.points(ask), predicate="dwithin", distance=14)
    pts, room, q = shapely.points(ask[q]), np.where(q < len(on), 2.0, 1.2), whose[q]
    ok = (of[q] != j) & ~up[j]
    q, j, pts, room = q[ok], j[ok], pts[ok], room[ok]
    off = shapely.distance(pts, lines[j]) - wide[j] / 2
    ok = off < room
    q, j, pts, off = q[ok], j[ok], pts[ok], off[ok]
    # Nor does one where they part: two tracks may leave a junction steeply up and down.
    i, spot = of[q], shapely.get_coordinates(pts)
    ends = [(np.array([e[k] for e in edges]), xy[at]) for k, at in (("a", first[:-1]), ("b", first[1:] - 1))]
    ok = np.ones(len(q), bool)
    for v, place in ends:
        for u, _ in ends:
            ok &= (v[i] != u[j]) | (np.hypot(*(spot - place[i]).T) > (wide[i] + wide[j]) / 2 + 6)
    q, j, pts, off = q[ok], j[ok], pts[ok], off[ok]
    t = shapely.line_locate_point(lines[j], pts) / np.array([e["line"].length for e in edges])[j] * (many[j] - 1)
    k = np.minimum(t.astype(int), many[j] - 2)
    low = y[first[j] + k] * (1 - (t - k)) + y[first[j] + k + 1] * (t - k)
    deep = np.array([bool(e["down"]) or e["layer"] < 0 for e in edges])  # said to run below, so a long stretch above is one too
    above, sunk = np.zeros(len(xy), bool), np.zeros(len(xy), bool)
    sunk[q[(y[q] - low > 1.0) & deep[j]]] = True
    # Two that run side by side need no bridge, only a bank: there the upper one must hang well over the other for one.
    v = xy[first[j] + k + 1] - xy[first[j] + k]
    beside = np.abs((d[q] * v).sum(1)) > 0.85 * np.maximum(np.hypot(*v.T), 1e-6)
    above[q[(y[q] - low > np.where(beside, 2.2, 1.0)) & (~beside | (off < 0.2))]] = True
    new = max(max(e["a"], e["b"]) for e in edges) + 1
    degree = defaultdict(int)
    for e in edges:
        degree[e["a"]] += 1
        degree[e["b"]] += 1
    out, made, long = [], 0, []
    for i, e in enumerate(edges):
        mine = above[first[i]:first[i + 1]]
        if not mine.any():
            out.append(e)
            continue
        n = len(mine)
        runs = []
        for a in np.flatnonzero(mine).tolist():
            if runs and a - runs[-1][1] <= 3:
                runs[-1][1] = a
            else:
                runs.append([a, a])
        spans = []
        for a, b in runs:
            if e["s"][b] - e["s"][a] > (120 if sunk[first[i] + a:first[i] + b + 1].mean() > 0.8 else 45):  # two ways side by side on a slope, not one above the other
                long.append((e["k"], np.round(e["xy"][(a + b) // 2]).astype(int).tolist(), round(e["s"][b] - e["s"][a])))
                continue
            a, b = a - 1 if a > 1 else 0, b + 1 if b < n - 2 else n - 1
            if a == 0 and degree[e["a"]] == 1 or b == n - 1 and degree[e["b"]] == 1:  # it ends above the other, on a wall
                continue
            if spans and a <= spans[-1][1]:
                spans[-1][1] = b
            else:
                spans.append([a, b])
        if not spans:
            out.append(e)
            continue
        cuts, a = sorted({0, n - 1, *(v for r in spans for v in r)}), e["a"]
        for u, v in zip(cuts, cuts[1:]):
            b = e["b"] if v == n - 1 else new
            new += v != n - 1
            over = any(r[0] <= u and v <= r[1] for r in spans)
            made += over
            out.append({**e, "a": a, "b": b, "line": substring(e["line"], e["s"][u], e["s"][v]), "s": e["s"][u:v + 1] - e["s"][u], "xy": e["xy"][u:v + 1], "y": e["y"][u:v + 1], "raw": e["raw"][u:v + 1], "up": over, "down": e["down"] and not over, "over": over, "layer": max(1, e["layer"]) if over else e["layer"]})
            a = b
    # What has only now become a bridge must not hang either, where it was drawn down by the cutting it crosses.
    for e in out:
        if e.get("over") and e["s"][-1] > 12:
            straight = np.interp(e["s"], e["s"][[0, -1]], e["y"][[0, -1]])
            e["y"] = np.where(np.arange(len(e["y"])) % (len(e["y"]) - 1) > 0, np.maximum(e["y"], straight), e["y"])
    say("bridges made longer", made, "ways side by side at different heights", len(long), long[:8])
    return out
