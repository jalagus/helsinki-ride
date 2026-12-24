"""Where cars stand parked: in bays along the aisles of car parks, and at the kerb of streets wide enough for it."""

import math

import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

HARD = {1, 3, 4, 5, 13}  # road, setts, paving, gravel, asphalt yard
LONG, WIDE = 4.5, 1.85


def box(x, z, a, grow=0.0):
    s, c, l, w = math.sin(a), math.cos(a), LONG / 2 + grow, WIDE / 2 + grow
    return [(x + s * u + c * v, z + c * u - s * v) for u, v in ((l, w), (l, -w), (-l, -w), (-l, w))]


def parked(aisles, edges, degree, surface, half, trees, solid_things, fences):
    """[x, z, heading, number] for each car. `aisles` are lines, `surface` the class of each square metre."""
    rng = np.random.default_rng(7)
    lines = STRtree([LineString(e["p"]) for e in edges])
    fences = STRtree(fences)
    posts = STRtree([Point(x, z) for x, z in solid_things] + [Point(t[0], t[1]) for t in trees if t[2] != "bush"])
    out, cells = [], {}

    def cls(x, z):
        i, j = int(x + half), int(z + half)
        return surface[j, i] if 0 <= i < 2 * half and 0 <= j < 2 * half else 255

    def fits(x, z, a, allowed, off_line):
        ring = box(x, z, a, 0.15)
        s, c = math.sin(a), math.cos(a)
        if any(cls(px, pz) not in allowed for px, pz in ring + [(x, z), (x + s * 1.2, z + c * 1.2), (x - s * 1.2, z - c * 1.2)]):
            return False
        g = Polygon(ring)
        if len(lines.query(g, predicate="dwithin", distance=off_line)) or len(posts.query(g, predicate="dwithin", distance=0.5)):
            return False
        if len(fences.query(g, predicate="dwithin", distance=0.3)):
            return False
        near = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in cells.get((int(x // 8) + i, int(z // 8) + j), [])]
        return not any(q.intersects(g) for q in near)

    def add(x, z, a):
        cells.setdefault((int(x // 8), int(z // 8)), []).append(Polygon(box(x, z, a, 0.1)))
        out.append([round(x, 2), round(z, 2), round(a, 3), int(rng.integers(0, 1000))])

    def along(line, s):
        p, q = line.interpolate(max(0, s - 0.5)), line.interpolate(min(line.length, s + 0.5))
        l = math.hypot(q.x - p.x, q.y - p.y) or 1
        m = line.interpolate(s)
        return m.x, m.y, (q.x - p.x) / l, (q.y - p.y) / l

    for line in aisles:
        for side in (-1, 1):
            for s in np.arange(1.6, line.length - 1.2, 2.65):
                x, z, dx, dz = along(line, s)
                px, pz = x - dz * side * 5.3, z + dx * side * 5.3
                a = math.atan2(-dz * side, dx * side) + (math.pi if rng.random() < 0.35 else 0) + rng.normal(0, 0.02)
                if rng.random() < 0.66 and fits(px + rng.normal(0, 0.12), pz, a, HARD, 2.0):
                    add(px, pz, a)
    for e in edges:
        if e["k"] not in ("residential", "unclassified", "living_street") or "d" in e or e.get("t"):
            continue
        line = LineString(e["p"])
        d0, d1 = (11 if degree[n] > 2 else 2 for n in (e["a"], e["b"]))
        for side in (-1, 1):
            for s in np.arange(d0 + 2.5, line.length - d1 - 2.5, 5.9):
                x, z, dx, dz = along(line, s)
                w = 0.0
                while w < 8 and cls(x - dz * side * (w + 0.25), z + dx * side * (w + 0.25)) == 1:
                    w += 0.25
                # Room for a rider between the car and the middle of the street.
                if w < 4.3 or w > 7.5 or rng.random() > 0.6:
                    continue
                o = w - 1.15
                a = math.atan2(dx, dz) + (math.pi if side < 0 else 0) + rng.normal(0, 0.012)
                if fits(x - dz * side * o, z + dx * side * o, a, {1}, 2.4):
                    add(x - dz * side * o, z + dx * side * o, a)
    return out
