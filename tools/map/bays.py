"""Car parks read from the photo: bays with their lines where they are, and cars in some of them. The rules in cars.py stay out of there.

An area's module lists them as `BAYS`: {"o": outline, "rows": [(a, b, many, (dx, dz)), ...]}. From a to b run the closed ends of the bays, (dx, dz) leads from there to where cars drive in."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

FULL = 0.62  # how many of the bays hold a car


def lay(parks, cars, lines, posts, say):
    """`cars` and `lines` as the rules left them, with those inside each outline replaced. `posts` are lamps, trunks and the like: no car stands on them."""
    if not parks:
        return cars, lines
    inside = [Polygon(p["o"]) for p in parks]
    out = [c for c in cars if not any(g.contains(Point(c[:2])) for g in inside)]
    paint = [q for q in lines if not any(g.contains(LineString(q).centroid) for g in inside)]
    before, bays = len(out), 0
    for p in parks:
        drawn = set()
        for a, b, many, v in p["rows"]:
            a, b, v = (np.array(q, float) for q in (a, b, v))
            deep, step = np.hypot(*v), (b - a) / many
            for k in range(many + 1):
                s = a + step * k
                if (key := tuple(np.round(s + v * 0.5, 1))) not in drawn:
                    drawn.add(key)
                    paint.append(np.round([s, s + v], 2).tolist())
            for k in range(many):
                bays += 1
                x, z = a + step * (k + 0.5) + v * ((LONG_IN + 2.25) / deep)
                rng = np.random.default_rng([int(round(q * 2)) + 100000 for q in (x, z)])
                if rng.random() > FULL or any(math.dist((x, z), q) < 1.6 for q in posts):
                    continue
                turn = math.atan2(*v) + (math.pi if rng.random() < 0.7 else 0) + rng.normal(0, 0.015)
                out.append([round(float(x + rng.normal(0, 0.08)), 2), round(float(z), 2), round(turn, 3), int(rng.integers(0, 1000))])
    say("bays read from the photo", bays, "cars in them", len(out) - before)
    return out, paint


LONG_IN = 0.35  # metres between the closed end of a bay and the car
