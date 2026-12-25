"""Running tracks, artificial turf and the lines on them, by rule from OpenStreetMap: src/world/mats.ts draws `turf` and `lines`; tracks are the ground's red rubber."""
import math

import numpy as np
from scipy import ndimage
from shapely import get_parts, line_merge
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

from hand import given, sights

LANE = 1.22
RUNNING = {"running", "athletics"}


def is_track(t):
    return t.get("leisure") == "track" and (not t.get("sport") or RUNNING & set(t["sport"].split(";")))


def smooth(ring, sigma=2.5):
    """A ring drawn with a few points, as the even curve it is."""
    line = LineString(ring)
    n = max(16, round(line.length))
    p = np.array([line.interpolate(k / n, normalized=True).coords[0] for k in range(n)])
    return Polygon(ndimage.gaussian_filter1d(p, sigma * n / line.length, axis=0, mode="wrap")).buffer(0)


def biggest(g):
    return max(getattr(g, "geoms", [g]), key=lambda q: q.area)


def lanes(track, inner):
    """The track's own shape and its lines: lanes that follow the inner edge, and straight ones where it is widened for sprints and jumps."""
    edge = [Point(p).distance(inner) for p in track.exterior.segmentize(1).coords]
    k = max(1, int(np.percentile(edge, 25) / LANE + 0.1))
    ring = inner.buffer(k * LANE + 0.15)
    wide = track.difference(ring).buffer(-0.6, join_style="mitre").buffer(0.6, join_style="mitre")
    shape = biggest(unary_union([ring, wide.buffer(0.05)])).difference(inner)
    straight, out = [], [LineString(inner.buffer(0.05).exterior)]
    ends = list(track.exterior.simplify(0.35).coords)
    for a, b in zip(ends, ends[1:]):
        l = math.dist(a, b)
        if l < 40:
            continue
        s = LineString([a, b])
        d = s.interpolate(0.5, normalized=True).distance(inner)
        n = round((d - 0.1) / LANE)
        if n <= k:
            continue
        sign = 1 if s.parallel_offset(1, "left").distance(inner) < s.distance(inner) else -1
        rows = [s.offset_curve(sign * (0.07 + (d - 0.1) / n * j)) for j in range(n)]
        straight.append((s.buffer(sign * (d - 0.3), single_sided=True), math.atan2(b[1] - a[1], b[0] - a[0])))
        out += rows
    for j in range(1, k + 1):
        line, keep = inner.buffer(0.05 + j * LANE).exterior, []
        for p, q in zip(line.segmentize(1).coords, line.segmentize(1).coords[1:]):
            a, m = math.atan2(q[1] - p[1], q[0] - p[0]), Point((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            if not any(r.contains(m) and abs(math.sin(a - h)) < 0.05 for r, h in straight):
                keep.append((p, q))
        out += list(get_parts(line_merge(MultiLineString(keep))))
    inside = shape.buffer(0.08)
    return shape, [g for line in out for g in get_parts(line.intersection(inside)) if g.geom_type == "LineString" and g.length > 0.6]


def arc(x, z, r, a0, a1):
    n = max(4, int(abs(a1 - a0) * r / 0.6))
    return [(x + r * math.cos(a0 + (a1 - a0) * k / n), z + r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]


def football(corners):
    """Lines of a football field between four corners; what is smaller than full size has them smaller."""
    c = [np.array(p, float) for p in corners]
    if math.dist(c[0], c[1]) < math.dist(c[1], c[2]):
        c = c[1:] + c[:1]
    l, w, o = math.dist(c[0], c[1]), math.dist(c[1], c[2]), (c[0] + c[1] + c[2] + c[3]) / 4
    u, v = (c[1] - c[0]) / l, (c[2] - c[1]) / w
    k = min(1, l / 95, w / 52)
    at = lambda p: [tuple(o + u * x + v * y) for x, y in p]
    out = [[(-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2), (-l / 2, -w / 2)], [(0, -w / 2), (0, w / 2)], arc(0, 0, 9.15 * k, 0, 2 * math.pi)]
    for s in (-1, 1):
        e = s * l / 2
        for deep, half in ((16.5 * k, 20.15 * k), (5.5 * k, 9.16 * k)):
            out.append([(e, -half), (e - s * deep, -half), (e - s * deep, half), (e, half)])
        if k > 0.7:
            m, h = math.pi if s > 0 else 0, math.acos(5.5 / 9.15)
            out.append(arc(e - s * 11 * k, 0, 9.15 * k, m - h, m + h))
            out.append([(e - s * 11 * k - 0.1, 0), (e - s * 11 * k + 0.1, 0)])
            for q in (-1, 1):
                a = math.atan2(-q, -s)
                out.append(arc(e, q * w / 2, 1, a - math.pi / 4, a + math.pi / 4))
    return [at(p) for p in out]


def rounded(line):
    return [[round(float(x), 2), round(float(z), 2)] for x, z in line]


def lay(areas, say):
    """Gives tracks and the turf within them their true curves in `areas`, and returns what the game draws: {"turf": outlines, "lines": lines}."""
    lines, turf = [], []
    tracks = [i for i, (t, g) in enumerate(areas) if is_track(t) and not g.is_empty]
    for i in tracks:
        t, g = areas[i]
        g = biggest(g)
        if not len(g.interiors):
            continue
        # Runways and pits mapped on their own beside it are part of the same rubber.
        side = [areas[j][1] for j in tracks if j != i and areas[j][1].distance(g) < 1 and not len(biggest(areas[j][1]).interiors)]
        side += [q for q in map(Polygon, given("RUNWAYS")) if q.distance(g) < 1]
        hole = max(g.interiors, key=lambda r: Polygon(r).area)
        inner = smooth(hole.coords)
        shape, marks = lanes(biggest(unary_union([Polygon(g.exterior), *side]).buffer(0.3, join_style="mitre").buffer(-0.3, join_style="mitre")), inner)
        areas[i] = (t, shape)
        lines += [rounded(m.simplify(0.02).coords) for m in marks]
        for j, (s, q) in enumerate(areas):
            if s.get("leisure") == "pitch" and q.symmetric_difference(Polygon(hole)).area < 0.1 * q.area:
                areas[j] = (s, inner)
    for t, g in areas:
        if t.get("leisure") != "pitch" or any(g.intersection(own).area > 0.4 * g.area for own in sights.OWN_YARDS):
            continue
        fake = t.get("surface") == "artificial_turf"
        if fake:
            turf += [rounded(p.simplify(0.02).exterior.coords[:-1]) for p in getattr(g, "geoms", [g])]
        c = field(t, g)
        if c and (fake or t.get("surface") == "tartan"):
            lines += [rounded(p) for p in football(c)]
    lines += [rounded(p) for p in given("TRACK_LINES")]
    say("tracks", len(tracks), "artificial turf", len(turf), "lines", len(lines))
    return {"turf": turf, "lines": lines}


def field(t, g):
    """Corners of the football field on a pitch: as given by hand, or the pitch itself where it is a rectangle large enough."""
    if t.get("name") in (given("PLAYED") or {}):
        return given("PLAYED")[t["name"]]
    if "soccer" not in (t.get("sport") or "").split(";") or g.geom_type != "Polygon":
        return None
    r = g.minimum_rotated_rectangle
    return list(r.exterior.coords)[:4] if g.area > 0.94 * r.area and r.area > 600 else None
