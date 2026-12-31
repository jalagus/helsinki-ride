"""Roofs without walls: carports, canopies and shelters. The map calls them buildings, but one walks under them, so they get posts instead (src/world/roofs.ts)."""
import math

import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

OPEN = {"roof", "canopy", "carport"}


def is_open(t, floors, holds):
    """Whether a mapped building is only a roof. `holds`: it is corrected or named by hand, so it stays what it is."""
    return not holds and floors < 2 and (t.get("building") in OPEN or t.get("amenity") == "shelter")


def is_stop(t):
    return t.get("shelter_type") == "public_transport"


def cover(p, t, num):
    """One roof as the game wants it. Low over cars and benches, higher over lorries and pumps."""
    r = p.minimum_rotated_rectangle
    c = list(r.exterior.coords)
    short = min(math.dist(c[0], c[1]), math.dist(c[1], c[2]))
    hut = t.get("amenity") in ("shelter", "bbq") or t.get("shelter_type") == "gazebo"
    shape = t.get("roof:shape")
    pitched = shape in ("gabled", "hipped") or (shape is None and hut and p.area > 0.86 * r.area and 2 < short < 10)
    up = num(t.get("height")) or (4.6 if p.area > 260 else 3.1 if t.get("building") == "canopy" else 2.45)
    return {"p": p, "h": round(min(max(up, 2.3), 9), 2), "r": "gabled" if pitched and p.area > 0.86 * r.area else "flat", "k": "hut" if hut else t.get("building", "roof")}


def once(roofs):
    """A carport may be in the register whole and again in parts: what lies within a larger roof is that roof."""
    out = []
    for r in sorted(roofs, key=lambda r: -r["p"].area):
        if not any(r["p"].intersection(q["p"]).area > 0.7 * r["p"].area for q in out):
            out.append(r)
    return [r for r in roofs if any(r is q for q in out)]


def stand(roofs, footprints, room, dry):
    """Gives each roof its posts: at the corners and between them, but none along the wall of a house, in the way of riders or in water. `dry` tells whether a post may stand at a point."""
    houses, out = STRtree(shapely.get_parts(footprints)), []
    shapely.prepare(room)
    for q in roofs:
        p, posts = q["p"].buffer(-0.22, join_style="mitre"), []
        p = max(getattr(p, "geoms", [p]), key=lambda g: g.area)
        if p.is_empty:
            continue
        ring = list(p.simplify(0.3).exterior.coords)
        step = 7.5 if q["p"].area > 260 else 4.2
        for a, b in zip(ring, ring[1:]):
            n = max(1, math.ceil(math.dist(a, b) / step))
            for i in range(n):
                s = LineString([a, b]).interpolate(i / n, normalized=True)
                if len(houses.query(s, predicate="dwithin", distance=0.8)) or room.contains(s.buffer(0.1)) or not dry(s.x, s.y) or any(math.dist(s.coords[0], o) < 1.1 for o in posts):
                    continue
                posts.append((round(s.x, 2), round(s.y, 2)))
        # A roof nothing holds up is a mistake, unless it hangs on a house.
        if len(posts) < 2 and not len(houses.query(q["p"], predicate="dwithin", distance=0.8)):
            continue
        ring = Polygon(q["p"].exterior).simplify(0.1).exterior.coords[:-1]
        out.append({"p": [[round(x, 2), round(z, 2)] for x, z in ring], "h": q["h"], "r": q["r"], "k": q["k"], "s": [list(s) for s in posts]})
    return out


def paved_floors(roofs, paved, barred, parks, say):
    """What cars stand on under a carport: asphalt, joined to the drive or street beside it. A roof far from any, or in a park, keeps its grass; so do huts."""
    out, left = [], 0
    shapely.prepare(paved)
    barred = barred.difference(shapely.union_all([q["p"].buffer(0.3, join_style="mitre") for q in roofs]))  # the map calls the carports buildings too
    for q in roofs:
        p = q["p"]
        if q["k"] == "hut" or p.area < 12 or p.intersection(paved).area > 0.5 * p.area or parks.intersects(p.centroid):
            continue
        c = list(p.minimum_rotated_rectangle.exterior.coords)
        # Straight out from one side to the nearest paving, as wide as that side but no wider than two rows of cars.
        best = None
        for e in (LineString([a, b]) for a, b in zip(c, c[1:])):
            m, (a, b) = e.interpolate(0.5, normalized=True), e.coords
            nx, nz = (b[1] - a[1]) / e.length, -(b[0] - a[0]) / e.length
            if Polygon(c).contains(Point(m.x + nx * 0.1, m.y + nz * 0.1)):
                nx, nz = -nx, -nz
            hit = LineString([(m.x, m.y), (m.x + nx * 14, m.y + nz * 14)]).intersection(paved)
            if hit.is_empty:
                continue
            far = hit.distance(m) + 0.6
            strip = LineString([(m.x - nx, m.y - nz), (m.x + nx * far, m.y + nz * far)]).buffer(min(e.length, 11) / 2, cap_style="flat")
            if strip.difference(p).intersection(barred).area < 0.5 and (best is None or far < best[0]):
                best = (far, strip)
        if best is None:
            left += 1
            continue
        out += [g for g in shapely.get_parts(p.buffer(0.25, join_style="mitre").union(best[1]).difference(barred)) if g.geom_type == "Polygon" and g.area > 1]
    say("carports given a floor of asphalt", len(out), "without a drive near", left)
    return out


def clear(points, roofs, far=0.6):
    """Leaves out what stands under or right beside a roof."""
    if not roofs:
        return points
    tree = STRtree([q["p"].buffer(far) for q in roofs])
    return [v for v in points if not len(tree.query(Point(v[0], v[1]), predicate="within"))]
