"""Lamps that the city's registers lack. They have the street lamps; squares, tram platforms and paths that OpenStreetMap calls lit would lie in the dark.

What is added stands where nothing else does and is a guess: known masts go in `LAMPS` of the area's module, and none is added near them.
"""
import math

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Point

MAST, BOLLARD = 1, 2  # what kind of lamp, as a fourth number: a taller one with several heads for squares, a low one for rows along a path or a deck
SQUARE, REACH = 300, 17.0  # m2 of paving in one piece that counts as a square, and metres a lamp lights
EVERY = 28.0  # metres between lamps along a way


class Dark:
    """What is lit so far, and where a lamp may stand."""

    def __init__(self, known, surface, half, avoid, things):
        self.lit, self.surface, self.half, self.avoid, self.new = [tuple(p) for p in known], surface, half, avoid, []
        self.things = STRtree([Point(p[:2]) for p in things])
        self.grid = {}
        for p in self.lit:
            self.grid.setdefault((int(p[0] // 30), int(p[1] // 30)), []).append(p)
        self.walls = ndimage.distance_transform_edt((surface < 128) | (surface == 255))
        shapely.prepare(avoid)

    def nearest(self, x, z):
        a, b = int(x // 30), int(z // 30)
        return min((math.dist((x, z), p) for i in (-1, 0, 1) for j in (-1, 0, 1) for p in self.grid.get((a + i, b + j), ())), default=30.0)

    def free(self, x, z, shut=(1, 12, 16, 255)):
        i, j = int(math.floor(x + self.half)), int(math.floor(z + self.half))
        if not (3 < i < 2 * self.half - 3 and 3 < j < 2 * self.half - 3):
            return False
        c = self.surface[j, i]
        return c < 128 and c not in shut and self.walls[j, i] > 1 and not shapely.contains_xy(self.avoid, x, z) and not len(self.things.query(Point(x, z), predicate="dwithin", distance=0.9))

    def add(self, x, z, kind=None):
        self.new.append((x, z, kind))
        self.grid.setdefault((int(x // 30), int(z // 30)), []).append((x, z))


def platforms(dark, rails):
    n = len(dark.new)
    for r in rails:
        line = LineString(r["p"])
        for s, _ in r["s"]:
            for d in (0, -13, 13):
                p, q = (line.interpolate(min(line.length, max(0, s + d + e))) for e in (-0.5, 0.5))
                l = p.distance(q)
                if l < 0.1 or dark.nearest(p.x, p.y) < 12:
                    continue
                nx, nz = -(q.y - p.y) / l, (q.x - p.x) / l
                # On the platform: paving beside the track, on whichever side there is some.
                spot = next(((p.x + nx * o, p.y + nz * o) for o in (3.6, -3.6, 4.4, -4.4, 5.2, -5.2) if dark.free(p.x + nx * o, p.y + nz * o)), None)
                if spot:
                    dark.add(*spot)
    return len(dark.new) - n


def squares(dark, paved, private):
    """`paved` are the square metres of stone and slabs, `private` those of gardens."""
    n, half = len(dark.new), dark.half
    marks, many = ndimage.label(paved)
    size = np.bincount(marks.ravel())
    deep = ndimage.distance_transform_edt(paved)
    for k, cut in enumerate(ndimage.find_objects(marks), 1):
        if size[k] < SQUARE:
            continue
        here = marks[cut] == k
        if private[cut][here].mean() > 0.3:
            continue
        inside = here & (deep[cut] >= 4)
        z, x = np.nonzero(inside)
        if not len(x):
            continue
        x, z = x + cut[1].start - half + 0.5, z + cut[0].start - half + 0.5
        near = np.array([dark.nearest(a, b) for a, b in zip(x, z)])
        while near.max(initial=0) > REACH:
            m = int(near.argmax())
            if dark.free(x[m], z[m]):
                dark.add(float(x[m]), float(z[m]), MAST)
                near = np.minimum(near, np.hypot(x - x[m], z - z[m]))
            else:
                near[m] = 0
    return len(dark.new) - n


def ways(dark, lines):
    """`lines` are the ways that are lit, with their widths."""
    n = len(dark.new)
    for line, width in lines:
        for s in np.arange(4, line.length - 2, 4):
            p, q = line.interpolate(s - 0.5), line.interpolate(s + 0.5)
            l = p.distance(q)
            if l < 0.1 or dark.nearest(p.x, p.y) < EVERY - 2:
                continue
            nx, nz = -(q.y - p.y) / l, (q.x - p.x) / l
            spot = next(((p.x + nx * o, p.y + nz * o) for off in (0.8, 1.4, 2.2) for side in (1, -1) for o in [side * (width / 2 + off)] if dark.free(p.x + nx * o, p.y + nz * o)), None)
            if spot:
                dark.add(*spot)
    return len(dark.new) - n


def low(lamps):
    """Which lamps stand in rows so dense that they must be bollards."""
    p = np.array([q[:2] for q in lamps], float)
    if len(p) < 3:
        return set()
    a, b = STRtree(shapely.points(p)).query(shapely.points(p), predicate="dwithin", distance=9.0)
    many = np.bincount(a[a != b], minlength=len(p))
    row = many >= 2
    # The ends of a row belong to it.
    return set(np.flatnonzero(row | (many == 1) & np.array([row[b[(a == k) & (b != k)]].any() for k in range(len(p))])).tolist())
