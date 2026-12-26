"""Where cars stand parked: in bays along the aisles of car parks, and at the kerb of streets wide enough for it,
along the walls of asphalt yards and in rows across the large ones."""

import math

import numpy as np
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

HARD = {1, 3, 4, 5, 13}  # road, setts, paving, gravel, asphalt yard
LONG, WIDE = 4.5, 1.85
STREETS = ("secondary", "tertiary", "residential", "unclassified", "living_street")


def box(x, z, a, grow=0.0):
    s, c, l, w = math.sin(a), math.cos(a), LONG / 2 + grow, WIDE / 2 + grow
    return [(x + s * u + c * v, z + c * u - s * v) for u, v in ((l, w), (l, -w), (-l, -w), (-l, w))]


def parked(aisles, edges, degree, surface, half, trees, solid_things, fences, walls, houses, height, marks=None):
    """[x, z, heading, number] for each car. `aisles` are lines, `surface` the class of each square metre, `houses` outlines of what none may stand on and `height` that of the ground. Lines between the bays along the aisles are added to `marks`."""
    houses = STRtree(houses)

    def chance(*at):
        """Chance that goes by the place and no more, so that a change to the map moves only the cars next to it."""
        return np.random.default_rng([int(round(v * 2)) + 100000 for v in at])
    narrow = ("cycleway", "footway", "path", "pedestrian")
    lines, beside = (STRtree([LineString(e["p"]) for e in edges if (e["k"] in narrow) == s]) for s in (False, True))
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
        if len(lines.query(g, predicate="dwithin", distance=off_line)) or len(beside.query(g, predicate="dwithin", distance=0.7 if allowed == {1, 12} else off_line)) or len(posts.query(g, predicate="dwithin", distance=0.5)):
            return False
        if len(fences.query(g, predicate="dwithin", distance=0.3)):
            return False
        if len(houses.query(g, predicate="dwithin", distance=0.25)):
            return False
        # No car stands on a bank.
        (a0, a1, b0, b1), mid = [height(*p) for p in box(x, z, a)], height(x, z)
        if abs(a0 + a1 - b0 - b1) / 2 > 0.125 * LONG or abs(a0 + b1 - a1 - b0) / 2 > 0.1 * WIDE or abs(a0 - a1 + b0 - b1) > 0.4 or abs(mid - (a0 + a1 + b0 + b1) / 4) > 0.3:
            return False
        near = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in cells.get((int(x // 8) + i, int(z // 8) + j), [])]
        return not any(q.intersects(g) for q in near)

    def add(x, z, a):
        cells.setdefault((int(x // 8), int(z // 8)), []).append(Polygon(box(x, z, a, 0.1)))
        out.append([round(x, 2), round(z, 2), round(a, 3), int(chance(x, z, 1).integers(0, 1000))])

    def along(line, s):
        p, q = line.interpolate(max(0, s - 0.5)), line.interpolate(min(line.length, s + 0.5))
        l = math.hypot(q.x - p.x, q.y - p.y) or 1
        m = line.interpolate(s)
        return m.x, m.y, (q.x - p.x) / l, (q.y - p.y) / l

    for line in aisles:
        for side in (-1, 1):
            drawn = set()
            for s in np.arange(1.6, line.length - 1.2, 2.65):
                x, z, dx, dz = along(line, s)
                rng = chance(x, z, side)
                px, pz = x - dz * side * 5.3, z + dx * side * 5.3
                if marks is not None and cls(px, pz) in (1, 13) and fits(px, pz, math.atan2(-dz * side, dx * side), {1, 13}, 2.0):
                    for k in (round(s / 2.65 * 2) - 1, round(s / 2.65 * 2) + 1):
                        if k not in drawn:
                            drawn.add(k)
                            o = 1.325 * (1 if k > round(s / 2.65 * 2) else -1)
                            marks.append([[round(x + dx * o - dz * side * d, 2), round(z + dz * o + dx * side * d, 2)] for d in (3.0, 7.7)])
                a = math.atan2(-dz * side, dx * side) + (math.pi if rng.random() < 0.35 else 0) + rng.normal(0, 0.02)
                if rng.random() < 0.66 and fits(px + rng.normal(0, 0.12), pz, a, HARD, 2.0):
                    add(px, pz, a)
    streets = {}
    for e in edges:
        for n in (e["a"], e["b"]):
            streets[n] = streets.get(n, 0) + (e["k"] in STREETS)
    for e in edges:
        main = e["k"] == "tertiary"
        if e["k"] not in ("residential", "unclassified", "living_street", "tertiary") or "d" in e or e.get("t") or main and e.get("o"):  # nor along one half of a divided main street
            continue
        line = LineString(e["p"])
        d0, d1 = (11 if streets[n] > 2 else 3 if degree[n] > 2 else -1 for n in (e["a"], e["b"]))  # clear of corners, and of drives and crossings
        for side in (-1, 1):
            for s in np.arange(d0 + 2.5, line.length - d1 - 2.5, 5.9):
                x, z, dx, dz = along(line, s)
                rng = chance(x, z, side)
                w = 0.0
                while w < 10 and cls(x - dz * side * (w + 0.25), z + dx * side * (w + 0.25)) == 1:
                    w += 0.25
                # Room for a rider between the car and the middle of the street.
                if w < (5.2 if main else 4.3) or w > 9.3 or rng.random() > 0.72:
                    continue
                o = w - 1.25
                a = math.atan2(dx, dz) + (math.pi if side < 0 else 0) + rng.normal(0, 0.012)
                if fits(x - dz * side * o, z + dx * side * o, a, {1, 12}, 2.4):
                    add(x - dz * side * o, z + dx * side * o, a)
    # Yards: beside walls, nose in, a few to a wall; then rows where there is room to spare.
    yard = {13}
    for ring in walls:
        for (ax, az), (bx, bz) in zip(ring, ring[1:]):
            l = math.hypot(bx - ax, bz - az)
            rng = chance(ax, az, bx, bz)
            if l < 9 or rng.random() < 0.5:
                continue
            dx, dz = (bx - ax) / l, (bz - az) / l
            for side in (-1, 1):
                nx, nz = -dz * side, dx * side
                for s in np.arange(2.0, l - 1.8, 2.7):
                    x, z = ax + dx * s + nx * 3.3, az + dz * s + nz * 3.3
                    if rng.random() < 0.55 and cls(x + nx * 7, z + nz * 7) in HARD:
                        a = math.atan2(nx, nz) + (math.pi if rng.random() < 0.7 else 0) + rng.normal(0, 0.02)
                        if fits(x, z, a, yard, 3.2):
                            add(x, z, a)
    open_ = ndimage.distance_transform_edt(surface == 13) > 7
    label, n = ndimage.label(open_)
    for k, where in enumerate(ndimage.find_objects(label), 1):
        zz, xx = np.nonzero(label[where] == k)
        if len(xx) < 220:
            continue
        pts = np.column_stack([xx + where[1].start - half, zz + where[0].start - half]) + 0.5
        mid = pts.mean(0)
        u = np.linalg.eigh(np.cov((pts - mid).T))[1][:, 1]
        v = np.array([-u[1], u[0]])
        q = (pts - mid) @ np.column_stack([u, v])
        for row in np.arange(-math.floor(-q[:, 1].min() / 17) * 17, q[:, 1].max() + 0.1, 17):
            for face in (-1, 1):
                for s in np.arange(q[:, 0].min() - 3, q[:, 0].max() + 3, 2.65):
                    x, z = mid + u * s + v * (row + face * 2.45)
                    rng = chance(x, z)
                    if rng.random() < 0.58:
                        a = math.atan2(v[0], v[1]) + (math.pi if rng.random() < 0.4 else 0) + rng.normal(0, 0.02)
                        if fits(x, z, a, yard, 3.2):
                            add(x, z, a)
    return out
