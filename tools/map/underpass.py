"""Paths and streets that pass below an embankment.

The survey sees only the top of the embankment. Each underpass is a straight
concrete bore: it gets a floor of its own, the ground in front of its mouths is
cut down to that floor, and the ground above keeps a second set of heights.
Which ways share a bore is listed here; positions come from OpenStreetMap.
"""
import math

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Polygon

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
        high = (float(np.median(y[(s > 5) & (s < self.len - 5)])) + max(y[s < -4].min(), y[s > self.len + 4].min())) / 2
        inner = np.flatnonzero(y > high)
        s0, s1 = float(s[inner[0]]) - 0.4, float(s[inner[-1]]) + 0.4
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
    for ids, w in BORES:
        b = Bore([joined([by_id[i] for i in q]) if isinstance(q, tuple) else by_id[q] for q in ids], w, survey)
        b.ids = own([(ids, w)])
        if width and not HOME:
            _reach(b, osm, width)
        out.append(b)
    return out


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
    roof = float(np.percentile(top[(np.abs(t) < b.w / 2) & (s > 0) & (s < b.len)], 5))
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
