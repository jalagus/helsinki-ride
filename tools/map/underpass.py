"""Paths and streets that pass below an embankment.

The survey sees only the top of the embankment. Each underpass is a straight
concrete bore: it gets a floor of its own, the ground in front of its mouths is
cut down to that floor, and the ground above keeps a second set of heights.
Which ways share a bore is listed here; positions come from OpenStreetMap.
"""
import math
from collections import Counter

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Polygon

import kinds
from area import HOME
from hand import given

# OSM ways through each bore, the first one leading; clear width in metres. Ways that follow each other in one passage go in a tuple: [(1, 2, 3)].
BORES = [
    ([86957352], 3.8),  # shore path at the island end of Lauttasaaren silta
    ([23817885, 659304202], 8.6),  # Lahnalahdentie and its pavement, below Länsiväylä
    ([27323295], 4.4),
    ([118324234], 4.4),
    ([120288409, 120288410], 8.4),  # Tammasaarenlaituri
    ([494030891], 4.0),  # shore path at the east end of the motorway bridge
]
if not HOME:
    BORES = given("BORES")
FOUND = BORES is None  # nobody has listed them: `find` does, by rule
BORES = BORES or []
LONGEST = 130.0  # metres of an underpass; what is longer is a tunnel for cars or a way through a building
SHELL = 0.35  # thickness of the side walls
CLEAR = 14.0  # metres beside a bore at which the survey of a road above is trusted again
REACH = 7.0  # metres in front of a mouth that are cut to the floor


class Bore:
    """`s` runs from 0 to `len` along the bore, `t` across it."""

    def __init__(self, ways, width, survey):
        c = [np.array(w["pts"], float) for w in ways]
        d0 = c[0][-1] - c[0][0]
        c = [p if np.dot(p[-1] - p[0], d0) > 0 else p[::-1] for p in c]
        d = d0 / np.linalg.norm(d0)
        n = np.array([-d[1], d[0]])
        t = [float(np.mean([np.dot(p[0] - c[0][0], n), np.dot(p[-1] - c[0][0], n)])) for p in c]
        mid = (min(t) + max(t)) / 2
        if len(c) > 1:  # the wider way needs more of the room
            mid += (1.0 if t[0] > mid else -1.0) * 0.4
        self.ways, self.w, self.d, self.n = ways, width, d, n
        self.a = c[0][0] + n * mid
        self.len = float(np.linalg.norm(d0))
        self.off = [v - mid for v in t]
        # The mouths are where the survey climbs onto the embankment.
        half = survey.shape[0] // 2
        look = lambda s: ndimage.map_coordinates(survey, [self.a[1] + d[1] * s + half - 0.5, self.a[0] + d[0] * s + half - 0.5], order=1)
        s = np.arange(-9, self.len + 9.1, 0.25)
        y = look(s)
        rim = 5 if self.len > 10.5 else 0.35 * self.len  # a short one is nearly all mouth
        high = (float(np.median(y[(s > rim) & (s < self.len - rim)])) + max(y[s < -4].min(), y[s > self.len + 4].min())) / 2
        inner = np.flatnonzero(y > high)
        s0, s1 = (float(s[inner[0]]) - 0.4, float(s[inner[-1]]) + 0.4) if len(inner) else (0.0, self.len)
        self.a, self.len = self.a + d * s0, s1 - s0

    def strips(self, ways):
        """[class, width] per way to [class, from, to] across the floor, side by side."""
        room, out = self.w / 2 - 0.1, []
        for (cls, w), o in zip(ways, self.off):
            lo, hi = max(-room, o - w / 2), min(room, o + w / 2)
            for _, a, b in out:
                if o < (a + b) / 2:
                    hi = min(hi, a)
                else:
                    lo = max(lo, b)
            out.append([cls, round(lo, 2), round(hi, 2)])
        return out

    def at(self, s, t=0.0):
        return self.a + self.d * s + self.n * t

    def local(self, x, z):
        u, v = np.asarray(x) - self.a[0], np.asarray(z) - self.a[1]
        return u * self.d[0] + v * self.d[1], u * self.n[0] + v * self.n[1]

    def rect(self, s0, s1, half):
        return Polygon([self.at(s0, -half), self.at(s1, -half), self.at(s1, half), self.at(s0, half)])

    @property
    def cover(self):
        return self.rect(0, self.len, self.w / 2 + SHELL)

    @property
    def cut(self):
        """Everything this place shapes the ground of."""
        return self.rect(-REACH, self.len + REACH, self.w / 2 + 4)


RIDDEN = {"cycleway", "pedestrian", "living_street", "residential", "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link", "track"}


def _candidate(t):
    kind = t.get("highway")
    if t.get("tunnel") in (None, "no") or t.get("indoor") == "yes" or t.get("access") in ("no", "private") or t.get("area") == "yes":
        return False
    return kind in RIDDEN or kind == "motorway_link" or kind == "path" and t.get("bicycle") != "no" or kind == "footway" and t.get("bicycle") in ("yes", "designated", "permissive")


def find(osm, width, half, say=print):
    """Underpasses by rule, where the area's module has `BORES = None`: a short straight way in a tunnel that has a road, a path or a railway above it and goes on in the open at both ends. Those that follow each other are one, also across a short open gap,
    and so are those side by side. A drive into a garage is none. Fills BORES."""
    if not FOUND or BORES:
        return
    ways = {w["id"]: w for w in osm.ways if w["t"].get("highway") or w["t"].get("railway")}
    tubes = {i for i, w in ways.items() if _candidate(w["t"]) and (np.abs(w["pts"]) < half - 20).all()}
    ends, inner = {}, set()
    for i, w in ways.items():
        if w["t"].get("highway") and w["t"].get("indoor") != "yes":
            inner |= set(w["nodes"][1:-1])
            for n in (w["nodes"][0], w["nodes"][-1]):
                ends.setdefault(n, []).append(i)
    # Where a passage is mapped in pieces, and an opening between two roads.
    root = {i: i for i in tubes}

    def top(i):
        while root[i] != i:
            i = root[i]
        return i
    on = lambda i, j, n: _onwards(ways[i], n) @ _onwards(ways[j], n) < -0.95
    links = {}
    for n, l in ends.items():
        for a in l:
            for b in l:
                if a < b and a in tubes and b in tubes and on(a, b, n):
                    root[top(a)] = top(b)
    for i, w in ways.items():
        if i not in tubes and w["t"].get("highway") and w["t"].get("tunnel") in (None, "no") and w["t"].get("bridge") in (None, "no") and LineString(w["pts"]).length < 14:
            a, b = ([j for j in ends.get(n, []) if j in tubes and on(i, j, n)] for n in (w["nodes"][0], w["nodes"][-1]))
            if a and b:
                links[i] = a[0]
                root[top(a[0])] = top(b[0])
    chains = {}
    for i in tubes:
        chains.setdefault(top(i), []).append(i)
    for i, a in links.items():
        chains[top(a)].append(i)
    roads = [w for i, w in ways.items() if i not in tubes and i not in links and w["t"].get("tunnel") in (None, "no") and w["t"].get("highway") not in ("steps", "corridor") and w["t"].get("indoor") != "yes" and w["t"].get("railway") != "platform"]
    above = STRtree([LineString(w["pts"]) for w in roads])
    good, not_ = [], []
    for ids in chains.values():
        w = joined([ways[i] for i in ids])
        line = LineString(w["pts"])
        nodes = Counter(n for i in ids for n in (ways[i]["nodes"][0], ways[i]["nodes"][-1]))
        open_ = [any(j not in ids and ways[j]["t"].get("tunnel") in (None, "no") for j in ends[n]) or n in inner for n, c in nodes.items() if c == 1]
        why = ("too long" if line.length > LONGEST else "too short" if line.length < 6 else "bent" if math.dist(w["pts"][0], w["pts"][-1]) < 0.97 * line.length or line.hausdorff_distance(LineString([w["pts"][0], w["pts"][-1]])) > 1.6
               else "nothing above" if not len(above.query(line, predicate="crosses")) else "no way on" if len(open_) != 2 or not all(open_) else None)
        if why:
            not_.append((why, [round(v) for v in line.centroid.coords[0]], w["t"]["highway"], round(line.length)))
        else:
            good.append((tuple(ids), np.array(w["pts"], float), width(w["t"])))
    # Side by side: one passage with a kerb in it.
    good.sort(key=lambda g: -g[2])
    while good:
        ids, p, w = good.pop(0)
        d = (p[-1] - p[0]) / np.linalg.norm(p[-1] - p[0])
        n, lo, hi, group = np.array([-d[1], d[0]]), -w / 2, w / 2, [ids]
        again = True
        while again:
            again = False
            for g in good:
                e = (g[1][-1] - g[1][0]) / np.linalg.norm(g[1][-1] - g[1][0])
                t, s = float(np.mean((g[1][[0, -1]] - p[0]) @ n)), sorted((g[1][[0, -1]] - p[0]) @ d)
                shared = min(s[1], np.linalg.norm(p[-1] - p[0])) - max(s[0], 0)
                if abs(e @ d) > 0.985 and shared > 0.6 * max(s[1] - s[0], np.linalg.norm(p[-1] - p[0])) and t - g[2] / 2 < hi + 2.0 and t + g[2] / 2 > lo - 2.0:
                    group, lo, hi, again = group + [g[0]], min(lo, t - g[2] / 2), max(hi, t + g[2] / 2), True
                    good.remove(g)
                    break
        BORES.append(([g if len(g) > 1 else g[0] for g in group], round(max(3.0, hi - lo + 1.0), 1)))
    say("underpasses found by rule", len(BORES), "tunnels that are none", len(not_), sorted(not_)[:40])


def _onwards(w, n):
    """The direction in which a way leaves its end `n`."""
    p = np.array(w["pts"], float)
    v = p[1] - p[0] if w["nodes"][0] == n else p[-2] - p[-1]
    return v / max(np.linalg.norm(v), 1e-6)


def carry_over(osm, H, width):
    """For the underpasses found by rule: the ground over each goes on level from one side of it to the other, whatever lies on top, road, railway or grass. The national model has a trench there, or half a one. Changes `H` in place, only upwards; returns the square metres raised."""
    if not FOUND:
        return 0
    by_id, half, raised = {w["id"]: w for w in osm.ways}, H.shape[0] // 2, 0
    look = lambda x, z: ndimage.map_coordinates(H, [z + half - 0.5, x + half - 0.5], order=1, mode="nearest")
    want = {}
    for ids, wide in BORES:
        lines = [np.array(joined([by_id[i] for i in q])["pts"] if isinstance(q, tuple) else by_id[q]["pts"], float) for q in ids]
        p = max(lines, key=lambda p: np.linalg.norm(p[-1] - p[0]))
        long = np.linalg.norm(p[-1] - p[0])
        d = (p[-1] - p[0]) / long
        n = np.array([-d[1], d[0]])
        t = [float(np.mean((q[[0, -1]] - p[0]) @ n)) for q in lines]
        mid, r = (min(t) + max(t)) / 2, wide / 2
        s = np.arange(0.25, long, 0.5)
        at = p[0] + d * s[:, None] + n * mid
        far = r + np.arange(5, CLEAR + 3, 1.0)
        sides = [np.median(look(at[:, :1] + n[0] * o * far, at[:, 1:] + n[1] * o * far), axis=1) for o in (-1, 1)]
        # What another passage beside this one has cut away is no bank to carry on from.
        sides = [np.maximum(v, w - 2.5) for v, w in (sides, sides[::-1])]
        sides = [ndimage.median_filter(v, 9, mode="nearest") for v in sides]
        for o in np.arange(-r - 5, r + 5.1, 0.5):
            k = (o + r + 5) / (2 * r + 10)
            q = at + n * o
            for (x, z), y in zip(q, sides[0] * (1 - k) + sides[1] * k):
                key = int(math.floor(z)) + half, int(math.floor(x)) + half
                want[key] = max(want.get(key, -99), y)
    for k, y in want.items():
        if 0 <= k[0] < H.shape[0] and 0 <= k[1] < H.shape[1] and y > H[k] + 0.15:
            H[k], raised = y, raised + 1
    return raised


def over_tunnels(osm, H, width, near=70.0, deep=2.5, beside=10.0):
    """Ways that cross a tunnel of a road or a tramway close to its mouth: the tunnel was a pit when the ground was flown, or its mouth is cut wider in the survey than it is. They run on over its roof. Changes `H` in place, only upwards.
    Deep tunnels, as the metro's, are left alone: a hollow above one is a valley."""
    if not FOUND:  # sheets made before keep what was looked at there by hand
        return 0, []
    half, raised, at = H.shape[0] // 2, 0, []
    look = lambda p: ndimage.map_coordinates(H, [p[:, 1] + half - 0.5, p[:, 0] + half - 0.5], order=1, mode="nearest")
    shut = lambda t: t.get("tunnel") not in (None, "no") and str(t.get("layer", "-1")) in ("-1", "0")
    tubes = [LineString(w["pts"]) for w in osm.ways if shut(w["t"]) and w["id"] not in own() and (w["t"].get("railway") in ("rail", "light_rail", "tram") or kinds.AS.get(w["t"].get("highway"), w["t"].get("highway")) in (
        "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary"))]
    tubes = [g for g in tubes if g.length > 20]
    if not tubes:
        return 0, at
    tree, new, alike = STRtree(tubes), {}, {}
    for w in osm.ways:
        t = w["t"]
        if not t.get("highway") or t["highway"] == "steps" or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or t.get("indoor") == "yes":
            continue
        if len(tree.query(g := LineString(w["pts"]), predicate="dwithin", distance=60)):
            alike.setdefault(width(t), []).append(g)
    # Ways are often cut in two right above a tunnel, so they are looked at joined.
    for wide, way in ((k, q) for k, v in alike.items() for q in shapely.get_parts(shapely.line_merge(shapely.multilinestrings(v)))):
        for tube in (tubes[k] for k in tree.query(way, predicate="dwithin", distance=beside)):
            # A path may also turn on its roof, or run along beside it within the pit.
            for c in shapely.get_parts(way.intersection(tube)) if way.crosses(tube) else [shapely.shortest_line(way, tube).interpolate(0)]:
                if c.geom_type != "Point" or min(tube.project(c), tube.length - tube.project(c)) > near:
                    continue
                mid = way.project(c)
                s = np.arange(max(0, mid - 28), min(way.length, mid + 28), 0.5)
                if mid - s[0] < 6 or s[-1] - mid < 6:
                    continue
                p = shapely.get_coordinates(shapely.line_interpolate_point(way, s))
                y = look(p)
                # From the edge of the pit on one side to that on the other.
                a, b = int(np.argmax(np.where(s < mid, y, -99))), int(np.argmax(np.where(s > mid, y, -99)))
                level = np.interp(s, [s[a], s[b]], [y[a], y[b]])
                if (level - y)[a:b + 1].max() < deep or abs(y[b] - y[a]) > 0.25 * (s[b] - s[a]):
                    continue
                at.append([round(v) for v in c.coords[0]])
                u = np.gradient(p, axis=0)
                u /= np.maximum(np.hypot(*u.T), 1e-6)[:, None]
                for o in np.arange(-wide / 2 - 2.5, wide / 2 + 2.6, 0.5):
                    for (x, z), v in zip((p + np.column_stack([-u[:, 1], u[:, 0]]) * o)[a:b + 1], level[a:b + 1]):
                        k = int(math.floor(z)) + half, int(math.floor(x)) + half
                        new[k] = max(new.get(k, -99), v)
    for k, v in new.items():
        if 0 <= k[0] < H.shape[0] and 0 <= k[1] < H.shape[1] and v > H[k]:
            H[k], raised = v, raised + 1
    return raised, at


def level_roads(osm, H, width, streets, listed=None):
    """A coarse survey sinks where a way runs beneath a road: a trench across the lanes, often some metres beside the bore. Above each bore the lanes run on level from one side to the other. Changes `H` in place, only upwards; returns the square metres raised."""
    by_id, half, raised = {w["id"]: w for w in osm.ways}, H.shape[0] // 2, 0
    look = lambda p: ndimage.map_coordinates(H, [p[:, 1] + half - 0.5, p[:, 0] + half - 0.5], order=1)
    for ids, wide in BORES if listed is None else listed:
        first = ids[0] if isinstance(ids[0], tuple) else (ids[0],)
        under = LineString(joined([by_id[i] for i in first])["pts"])
        new = {}
        for w in osm.ways:
            t = w["t"]
            if t.get("highway") not in streets or width(t) <= 4.5 or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or w["id"] in own():
                continue
            road = LineString(w["pts"])
            if not road.crosses(under):
                continue
            mid = road.project(road.intersection(under).representative_point())
            reach = min(wide / 2 + CLEAR, mid, road.length - mid)
            if reach < wide / 2 + 6:  # the way ends here: nothing to carry the level on from
                continue
            s = np.arange(-reach, reach + 0.1, 0.5)
            p = np.array([road.interpolate(mid + v).coords[0] for v in s])
            u = np.gradient(p, axis=0)
            u /= np.maximum(np.hypot(*u.T), 1e-6)[:, None]
            for o in np.arange(-width(t) / 2 - 0.5, width(t) / 2 + 0.6, 0.5):
                q = p + np.column_stack([-u[:, 1], u[:, 0]]) * o
                y = look(q)
                ends = [float(np.median(y[:5])), float(np.median(y[-5:]))]
                want = ends[0] + (ends[1] - ends[0]) * (s + reach) / (2 * reach)
                for (x, z), a, b in zip(q, y, want):
                    if b - a > 0.3:
                        k = (int(math.floor(z)) + half, int(math.floor(x)) + half)
                        new[k] = max(new.get(k, -99), b)
        for k, v in new.items():
            if v > H[k]:
                H[k], raised = v, raised + 1
    return raised


def bores(osm, survey, width=None):
    by_id = {w["id"]: w for w in osm.ways}
    out = []
    for ids, w in list(BORES):
        if FOUND and (low := _shallow([joined([by_id[i] for i in q]) if isinstance(q, tuple) else by_id[q] for q in ids], w, survey)):
            BORES.remove((ids, w))  # no bank above it: a way below a building, or on the ground of the model already
            print("no underpass, for the ground does not rise over it", ids, low)
            continue
        b = Bore([joined([by_id[i] for i in q]) if isinstance(q, tuple) else by_id[q] for q in ids], w, survey)
        b.ids = own([(ids, w)])
        if width and not HOME:
            _reach(b, osm, width)
        out.append(b)
    return out


def _shallow(ways, w, survey):
    """Whether the ground stands less than a metre and a half above the ways on both sides of it."""
    half, p = survey.shape[0] // 2, np.array(max(ways, key=lambda q: math.dist(q["pts"][0], q["pts"][-1]))["pts"], float)
    d = (p[-1] - p[0]) / np.linalg.norm(p[-1] - p[0])
    look = lambda a: ndimage.map_coordinates(survey, [a[:, 1] + half - 0.5, a[:, 0] + half - 0.5], order=1)
    low = [float(np.min(look(e + v * np.arange(3, 9, 1.0)[:, None]))) for e, v in ((p[0], -d), (p[-1], d))]
    s = np.linspace(0.25, 0.75, 9)[:, None]
    top = float(np.median(look(p[0] + (p[-1] - p[0]) * s)))
    return [round(top, 1), *np.round(low, 1).tolist(), [round(float(v)) for v in p.mean(0)]] if top - max(low) < 1.5 else None


def _reach(b, osm, width):
    """What crosses right above a mouth needs the whole of its width carried: lengthen the bore for it, up to 2 m for a path and 4.5 m for a street.
    A coarse survey climbs the bank late: the mouth then lies inside the carriageway, and the ground cut away in front of it is a trench in the lanes."""
    line, more = LineString([b.at(-3), b.at(b.len + 3)]), [0.0, 0.0]
    for w in osm.ways:
        t = w["t"]
        if w["id"] in b.ids or not t.get("highway") or t.get("tunnel") not in (None, "no") or not (over := LineString(w["pts"])).intersects(line):
            continue
        s = b.local(*np.array(over.intersection(line).representative_point().coords[0]))[0]
        p, q = (np.array(over.interpolate(over.project(over.intersection(line).representative_point()) + k).coords[0]) for k in (-1, 1))
        across = abs(np.dot((q - p) / max(np.linalg.norm(q - p), 1e-6), b.n))
        if FOUND and across < 0.5 and 1 < s < b.len - 1 and width(t) > 3.5:
            # A street that crosses at a slant lies over the mouth for many metres more: the bore goes on until all of the carriageway has something to lie on.
            on = over.buffer(width(t) / 2 + 1.1, cap_style="flat").intersection(LineString([b.at(-16), b.at(b.len + 16)]).buffer(b.w / 2, cap_style="flat"))
            on = next((g for g in getattr(on, "geoms", [on]) if g.distance(over.intersection(line)) < 0.1), None)
            if on is not None and not on.is_empty:
                along = [b.local(*q)[0] for q in on.exterior.coords]
                more = [max(more[0], min(16.0, -min(along))), max(more[1], min(16.0, max(along) - b.len))]
            continue
        if across < 0.5 or not 1 < s < b.len - 1:
            continue
        if width(t) > 4.5:  # a street rests on the bank as the survey has it, unless the mouth lies inside its own width
            more = [m if width(t) / 2 / across - v < 0.2 else max(m, min(4.5, width(t) / 2 / across - v + 1.1)) for m, v in zip(more, (s, b.len - s))]
            continue
        half = (width(t) / 2 + (1.6 if width(t) < 3.5 else 3.2)) / across  # and the metre to the next point of the ground; a street is wider as drawn than as mapped
        more = [max(more[0], min(2.0, half - s)), max(more[1], min(2.0, half - (b.len - s)))]
    if max(more) > 0.05:
        print("underpass made longer for what crosses above its mouth", b.at(0).round(1).tolist(), "m", [round(float(v), 1) for v in more])
        b.a, b.len = b.a - b.d * more[0], b.len + sum(more)


def own(listed=None):
    """The numbers of all ways through bores."""
    return {i for ids, _ in (BORES if listed is None else listed) for q in ids for i in (q if isinstance(q, tuple) else (q,))}


def joined(ways):
    """Ways that follow each other, in any order and direction, as one: it takes its kind from the longest."""
    left, pts = [list(map(tuple, w["pts"])) for w in ways], []
    pts = left.pop(0)
    while left:
        ends = [(math.dist(pts[a], q[b]), a, k, b) for k, q in enumerate(left) for a in (0, -1) for b in (0, -1)]
        gap, a, k, b = min(ends)
        assert gap < 1, f"ways {[w['id'] for w in ways]} do not follow each other: {gap:.1f} m between them"
        q = left.pop(k)
        q = q if b == 0 else q[::-1]  # so that it starts at the join
        pts = pts + q[1:] if a == -1 else q[:0:-1] + pts
    long = max(ways, key=lambda w: sum(math.dist(p, q) for p, q in zip(w["pts"], w["pts"][1:])))
    return {**long, "pts": pts}


def carve(b, H, half):
    """Cut the mouths into the 1 m heights `H`, in place. Returns floor heights at both ends, the ceiling, and heights of the cover by node."""
    n = H.shape[0]
    x0, z0, x1, z1 = (int(math.floor(v)) for v in b.cut.buffer(3).bounds)
    ii, jj = np.meshgrid(np.arange(x0 + half, x1 + half + 2), np.arange(z0 + half, z1 + half + 2))
    s, t = b.local(ii - half, jj - half)
    look = lambda S, T: ndimage.map_coordinates(H, [(b.a[1] + b.d[1] * S + b.n[1] * T) + half, (b.a[0] + b.d[0] * S + b.n[0] * T) + half], order=1, mode="nearest")
    across = np.linspace(-0.3, 0.3, 5) * b.w
    floor = lambda out: float(min(np.median(look(np.full(5, s_), across)) for s_ in out))
    ya, yb = floor((-2.5, -3.5, -4.5)), floor((b.len + 2.5, b.len + 3.5, b.len + 4.5))
    # The top, carried on level from just inside each mouth.
    top = look(np.clip(s, 2.5, b.len - 2.5), t)
    # Where nobody has looked at the place, only the middle tells: near its mouths the bank still climbs, and the floor would be dug metres too deep for it.
    rim = b.len * 0.25 if FOUND else 0
    roof = float(np.percentile(top[(np.abs(t) < b.w / 2) & (s > rim) & (s < b.len - rim)], 5))
    if not HOME:  # A low bank: the path goes deeper, or the headroom would lift the road above it.
        ya, yb = min(ya, roof - 2.8), min(yb, roof - 2.8)
    ceiling = max(ya, yb) + max(2.35, min(3.4, roof - 0.5 - max(ya, yb)))
    top = np.where(np.abs(t) < b.w / 2 + 1.1, np.maximum(top, ceiling + 0.42), top)
    keep = (np.abs(t) < b.w / 2 + 2.2) & (s > -1.6) & (s < b.len + 1.6)
    over = {int(j) * n + int(i): round(float(v), 2) for i, j, v in zip(ii[keep], jj[keep], top[keep])}
    # In front of the mouths, level across and easing into the ground as it was.
    here = H[jj, ii]
    for out, y in ((-s, ya), (s - b.len, yb)):
        zone = (np.abs(t) < b.w / 2 + 1.05) & (out > -1.6) & (out < REACH)
        k = np.clip((out - 2.5) / (REACH - 2.5), 0, 1)
        side = np.clip((np.abs(t) - b.w / 2) / 1.05, 0, 1) * np.clip(out / 2.5, 0, 1)
        k = np.maximum(k, side * 0.5)
        here = np.where(zone, y + (np.minimum(here, y + 3) - y) * k, here)
    inside = (s >= 1.6) & (s <= b.len - 1.6) & (np.abs(t) < b.w / 2 + 2.2)
    H[jj, ii] = np.where(inside, top, here)
    return ya, yb, ceiling, over
