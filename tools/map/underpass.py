"""Paths and streets that pass below an embankment.

The survey sees only the top of the embankment. Each underpass is a straight
concrete bore: it gets a floor of its own, the ground in front of its mouths is
cut down to that floor, and the ground above keeps a second set of heights.
Which ways share a bore is listed here; positions come from OpenStreetMap.
"""
import math

import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon

from area import HOME
from hand import given

# OSM ways through each bore, the first one leading; clear width in metres.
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


def bores(osm, survey):
    by_id = {w["id"]: w for w in osm.ways}
    return [Bore([by_id[i] for i in ids], w, survey) for ids, w in BORES]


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
