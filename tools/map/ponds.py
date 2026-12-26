"""Water that is not the sea: ponds, pools and slow streams, each with a level of its own read from the survey, which has the top of the water.

`split` tells them from the sea, `shape` cuts their beds into the ground, `world` is what the game gets. Lauttasaari's are made by hand (brook.py, bjerges.py).
"""
import math

import numpy as np
import shapely
from shapely.ops import unary_union

SEA = 0.45      # metres: water whose level is no higher than this belongs to the sea, as the survey sees it
LEAST = 25      # square metres
FLAT = 0.5      # metres between the quarters of what the survey has inside: more than this is no water, or water that came after the survey
DEEP, STEEP, POOL = 0.9, 0.35, 1.2  # metres in the middle, how fast a natural bed falls, and the depth of a swimming pool
REEDY = 0.0     # how much redder than blue reeds are in the photo, which is taken in spring
RIM = 1.3       # metres of paving round a pool: the ground falls from bank to bed within a square metre, and this hides it


def bed(g, kind):
    """What is bed or lies under the rim: nobody walks and nothing grows there."""
    return g.buffer(RIM, join_style="mitre") if kind == "pool" else g


def parts(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon"]


def inside(g, half, points=False):
    """The square metres (or the corners of the 1 m grid) in an outline: row and column as slices, and which of them."""
    x0, z0, x1, z1 = (int(math.floor(v)) for v in g.bounds)
    x0, z0, x1, z1 = max(x0, -half), max(z0, -half), min(x1 + 1, half - (not points)), min(z1 + 1, half - (not points))
    off = 0 if points else 0.5
    px, pz = np.meshgrid(np.arange(x0, x1 + 1) + off, np.arange(z0, z1 + 1) + off)
    return np.s_[z0 + half:z1 + half + 1, x0 + half:x1 + half + 1], shapely.contains_xy(g, px, pz)


def split(sea, areas, dem, solid, area, half, say=print):
    """`sea` is what the city calls water. Returns the sea and the ponds: outline, level, kind and name."""
    drawn = [(g, t.get("name"), "pool" if t.get("leisure") == "swimming_pool" else "stream" if t.get("water") in ("stream", "river", "canal", "ditch") else "pond")
             for t, g in areas if (t.get("natural") == "water" or t.get("leisure") == "swimming_pool" and t.get("indoor") != "yes" and t.get("location") != "indoor")
             and t.get("intermittent") != "yes" and t.get("amenity") != "fountain" and t.get("water") != "reflecting_pool"]
    apart = [p for p in parts(sea) if p.area < 40000]
    known = [(g, name, kind) for g, name, kind in drawn if not any(g.intersection(p).area > 0.3 * min(g.area, p.area) for p in apart)]
    for p in apart:  # the city's outline, the map's name
        name, kind = next(((n, k) for g, n, k in drawn if g.intersection(p).area > 0.3 * min(g.area, p.area)), (None, "pond"))
        known.append((p, name, kind))
    salt, fresh, odd = [p for p in parts(sea) if p.area >= 40000], [], []
    for g, name, kind in known:
        g = g.intersection(area)
        if g.is_empty or g.area < 1:
            continue
        cut, on = inside(g, half)
        v = dem[cut][on]
        v = v[v > -50]
        if not len(v):
            salt.append(g)
            continue
        low, level, high = np.percentile(v, [25, 50, 75])
        if level <= SEA:
            salt.append(g)
        elif g.area >= LEAST:
            # Ground lower than the water along part of the edge: a ditch that was filled, or a slope that the drawing calls water.
            line = shapely.line_interpolate_point(g.buffer(1).exterior if g.geom_type == "Polygon" else g.convex_hull.buffer(1).exterior, np.linspace(0, 1, 40, endpoint=False), normalized=True)
            px, pz = (np.clip(np.floor(q(line)).astype(int) + half, 0, 2 * half - 1) for q in (shapely.get_x, shapely.get_y))
            spills = lambda y: kind != "pool" and np.mean(dem[pz, px] < y - 0.15) > 0.15
            brim = float(np.percentile(dem[pz, px], 15))
            if spills(level) and level - brim < FLAT:
                level = brim  # dug on a gentle slope after the survey: the water stands no higher than the low side of its edge
            if high - low > FLAT or spills(level):
                odd.append((name or kind, round(g.area), [round(g.centroid.x), round(g.centroid.y)]))
            else:
                fresh += [(p, float(level), kind, name) for p in parts(g.difference(solid).buffer(-0.2).buffer(0.2)) if p.area >= LEAST]
    say("ponds", len(fresh), "m2", round(sum(p.area for p, *_ in fresh)), "not level in the survey, so left out", odd)
    return unary_union(salt), fresh


def clear(ponds, ways):
    """Without what runs over them on the ground: there is a pipe below."""
    near = shapely.STRtree(ways)
    out = []
    for g, *rest in ponds:
        over = [ways[i] for i in near.query(g, predicate="dwithin", distance=1)]
        out += [(p.simplify(0.1), *rest) for p in parts(g.difference(unary_union(over).buffer(0.6)) if over else g) if p.area >= LEAST]
    return out


def shape(H, ponds, half, hard):
    """Cut the beds into the heights of the 1 m grid. Just outside, the ground is nowhere lower than the water; `hard` is paving, which keeps its height."""
    for g, level, kind, _ in ponds:
        water, g = g, g.buffer(0.7) if kind == "pool" else g
        cut, on = inside(g, half, True)
        x, z = (v - half for v in np.meshgrid(np.arange(cut[1].start, cut[1].stop), np.arange(cut[0].start, cut[0].stop)))
        d = shapely.distance(water.boundary, shapely.points(x, z))
        deep = level - (POOL if kind == "pool" else np.minimum(DEEP, 0.12 + STEEP * d))
        part = H[cut]
        part[on] = np.minimum(part, deep)[on]
        rim, of = inside(g.buffer(2.2).difference(g), half, True)
        # The way down to the water is short: the survey has its edge a metre off here and there.
        part = H[rim]
        part[of & ~hard[rim]] = np.maximum(part, level + 0.07)[of & ~hard[rim]]


def mask(ponds, half):
    out = np.zeros((2 * half, 2 * half), bool)
    for g, _, kind, _ in ponds:
        cut, on = inside(bed(g, kind), half)
        out[cut] |= on
    return out


def reeds(ponds, photo, pick):
    """For each pond the outlines where reeds stand in the water, as the city's photo shows them: open water is dark and smooth, reeds are rough and the colour of straw, and crowns that lean out are greyer.
    That holds for Helsinki's photo, taken in spring; in Espoo's summer one lilies and leaves look the same."""
    from scipy import ndimage
    out = []
    for g, _, kind, _ in ponds:
        found = []
        if photo is not None and kind == "pond" and g.area > 150:
            x0, z0, x1, z1 = g.bounds
            n = 0.25
            x, z = np.meshgrid(np.arange(x0 - 2, x1 + 2, n), np.arange(z0 - 2, z1 + 2, n))
            c = pick(photo, x, z)
            mean = lambda a: ndimage.uniform_filter(a, 9)
            light = c.mean(2)
            rough, warm = np.sqrt(np.maximum(mean(light ** 2) - mean(light) ** 2, 0)), ndimage.uniform_filter(c[..., 0] - c[..., 2], 17)
            on = ndimage.binary_opening((rough > 0.026) & (warm > REEDY) & shapely.contains_xy(g, x, z), iterations=4)
            on = ndimage.binary_closing(on, iterations=3)
            j, i = np.nonzero(on)
            cells = shapely.box(x[j, i] - n / 2, z[j, i] - n / 2, x[j, i] + n / 2, z[j, i] + n / 2)
            found = [p for p in parts(unary_union(cells).buffer(0.01).simplify(0.35).intersection(g)) if p.area > 12]
        out.append(found)
    return out


def world(ponds, reeds=None):
    """For the game: outlines half a metre wider than the water, which the banks cut off. A pool keeps its own, and has the outer edge of its rim as `r`. `w` are the beds of reeds in the water, each an outline and its gaps."""
    ring = lambda r: np.round(np.array(r.coords)[:-1], 2).tolist()
    beds = [[[ring(r) for r in [p.exterior, *p.interiors]] for p in found] for found in reeds or [[]] * len(ponds)]
    ponds = [(max(parts((g if kind == "pool" else g.buffer(0.5, join_style="mitre")).simplify(0.1)), key=lambda p: p.area), y, kind, name) for g, y, kind, name in ponds]
    return [{"o": ring(g.exterior), **({"i": [ring(r) for r in g.interiors]} if g.interiors else {}), "y": round(level, 2), "k": kind, **({"r": ring(max(parts(g.buffer(RIM, join_style="mitre")), key=lambda p: p.area).exterior)} if kind == "pool" else {}), **({"n": name} if name else {}), **({"w": w} if w else {})} for (g, level, kind, name), w in zip(ponds, beds)]
