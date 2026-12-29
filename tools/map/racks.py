# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj"]
# ///
"""Bicycle parking, by rule from OpenStreetMap: `world.racks`, drawn by src/world/racks.ts.

    AREA=otaniemi uv run tools/map/racks.py     # puts new ones into an existing map in a few seconds; after stops.py

The map has areas or single points with a number of places. Rows are laid into the areas, and at a point along the nearest wall or way. Each place must be on paving
(or on grass, where slabs are laid under it), clear of ways, tracks, doors, steps and whatever else stands there; a row that does not fit slides up to three metres, and is shortened or left out if that does not help.
"""
import gzip
import json
import math
import re
import struct

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.strtree import STRtree

from area import CACHE, E0, HALF, N0, OUT
from hand import given

LONG = 1.8                 # metres a bicycle takes along itself
CORNER = 4                 # metres along both ways of a corner that stay free
PAVED = {2, 3, 4, 5, 13}   # path, cobble, paver, gravel, asphalt of yards: classes of src/world/surfaces.ts
SOFT = {0, 6, 7, 8, 11}    # yard, lawn, meadow, forest, plants: the ends of a paved spot too small for the survey
ROAD, WATER = 1, 255
UNSEEN = {"lockers", "building", "shed", "floor", "informal", "bollard", "tree"}  # indoors, or nothing to draw
STANDS = {"stands", "anchors", "lean_and_stick", "bollard"}  # hoops for two; anything else holds the front wheel
_gk = Transformer.from_crs(4326, 3879, always_xy=True)


def local(points):
    e, n = _gk.transform([p["lon"] for p in points], [p["lat"] for p in points])
    return np.column_stack([np.asarray(e) - E0, N0 - np.asarray(n)])


def number(v):
    m = re.match(r"\d+", str(v or ""))
    return int(m[0]) if m else 0


def box(o, ax, l, w):
    n = np.array([-ax[1], ax[0]])
    return Polygon([o + ax * i * l / 2 + n * j * w / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def shut(world):
    """Outlines where no bicycle may stand."""
    out = []
    for e in world["edges"] + (world.get("drives") or []):
        if e.get("t"):
            continue
        cars = e["k"] not in ("footway", "path", "cycleway", "pedestrian", "track")
        out.append(LineString(e["p"]).buffer(e["w"] / 2 + 0.2 if cars else min(e["w"] * 0.28, 2) + 0.6))
    # The inside of a corner between two ways, where a turning bicycle cuts across.
    meet = {}
    for e in world["edges"]:
        line = LineString(e["p"])
        for end, along in ((e["p"][0], line), (e["p"][-1], line.reverse())):
            meet.setdefault((round(end[0], 1), round(end[1], 1)), []).append(along.interpolate(min(CORNER, along.length)))
    for at, arms in meet.items():
        out += [MultiPoint([at, p, q]).convex_hull.buffer(0.6) for k, p in enumerate(arms) for q in arms[:k] if p.distance(q) > 0.5]
    out += [LineString(r["p"]).buffer(2.3) for r in world.get("rails") or []]
    for p in world.get("platforms") or []:
        s, c = math.sin(p["a"]), math.cos(p["a"])
        out.append(box(np.array([p["x"], p["z"]]), np.array([s, c]), p["l"] + 3, p["w"] + 1))
    for f in [*(world.get("steps") or []), *({"p": [s["a"][:2], s["b"][:2]], "w": s["w"]} for s in world.get("stairs") or [])]:
        p = np.array(f["p"], float)
        l = np.hypot(*(p[-1] - p[0])) or 1
        u = (p[-1] - p[0]) / l
        out.append(LineString([p[0] - u * 1.2, *p[1:-1], p[-1] + u * 1.2]).buffer(f["w"] / 2 + 0.3, cap_style="flat"))
    out += [Polygon(b["p"]).buffer(0) for b in world["buildings"] if not b.get("lo")]
    out += [LineString(b["p"]).buffer(0.55 if b["k"] == "hedge" else 0.2) for b in world["barriers"] if len(b["p"]) > 1]
    round_ = [(x, z, 1.7) for x, z, *_ in world.get("doors") or []] + [(x, z, 1.5) for b in world["buildings"] for x, z in b.get("w") or []]
    round_ += [(t[0], t[1], 0.8 if t[2] == "bush" else 0.45) for t in world["trees"]] + [(l[0], l[1], 0.35) for l in world["lamps"]] + [(b[0], b[1], 0.45) for b in world["bins"]]
    round_ += [(b[0], b[1], 1.2) for b in world["benches"]] + [(s[0], s[1], 2.6) for s in world["shelters"]] + [(s[0], s[1], 0.5) for s in world.get("signals") or []] + [(x, z, 0.3) for r in world.get("roofs") or [] for x, z in r["s"]]
    out += list(shapely.buffer(shapely.points([r[:2] for r in round_]), [r[2] for r in round_], quad_segs=3)) if round_ else []
    out += [box(np.array(c[:2]), np.array([math.sin(c[2]), math.cos(c[2])]), 4.9, 2.1) for c in world.get("cars") or []]
    return [g for g in out if not g.is_empty]


def rows(world):
    """What the map has: middle, direction of the row, length, places, kind, roof, and whether it is an outline or a point."""
    walls = [LineString(b["p"] + b["p"][:1]) for b in world["buildings"] if not b.get("lo")]
    wall_tree = STRtree(walls)
    ways = [LineString(e["p"]) for e in world["edges"] if not e.get("t")]
    way_tree = STRtree(ways)

    def heading(o, reach=8):
        """Along the nearest wall, or else the nearest way; and the way to face."""
        for tree, lines, far in ((wall_tree, walls, reach), (way_tree, ways, 40)):
            i = tree.query_nearest(Point(o), max_distance=far)
            if len(i):
                l = lines[i[0]]
                s = l.project(Point(o))
                a, b = (np.array(l.interpolate(v).coords[0]) for v in (max(0, s - 0.6), min(l.length, s + 0.6)))
                q = np.array(l.interpolate(s).coords[0])
                if np.hypot(*(b - a)) > 0.1:
                    u = (b - a) / np.hypot(*(b - a))
                    return u, (q - o) if tree is wall_tree else (o - q)
        return np.array([1.0, 0.0]), np.array([0.0, 1.0])

    path = CACHE / "bikes.json"
    for e in json.loads(path.read_text())["elements"] if path.exists() else []:
        t = e.get("tags") or {}
        sort = t.get("bicycle_parking", "stands")
        if sort in UNSEEN or t.get("indoor") == "yes" or str(t.get("level", "0")) not in ("0", "") or t.get("layer", "0").startswith("-") or t.get("location") in ("underground", "indoor"):
            continue
        many, kind, roof = number(t.get("capacity")), 0 if sort in STANDS else 1, t.get("covered") == "yes" and sort != "arcadia"
        g = local(e["geometry"]) if e.get("geometry") else local([e]) if "lat" in e else None
        if g is None or np.abs(g).max() > HALF - 6:
            continue
        if len(g) > 3 and np.allclose(g[0], g[-1]) and Polygon(g).area > 1:
            r = np.array(Polygon(g).minimum_rotated_rectangle.exterior.coords)
            s = np.hypot(*(r[1:3] - r[:2]).T)
            i = int(np.argmax(s))
            l, w, u, o = s[i], s[1 - i], (r[i + 1] - r[i]) / s[i], r[:4].mean(axis=0)
            n = np.array([-u[1], u[0]])
            facing = heading(o, 5)[1]
            deep = 1 if w < 3.3 else 2 if w < 6 else max(2, round(w / 2.9))
            many = many or round(l * deep / 0.7)
            for k in range(deep):
                # Two rows meet wheel to wheel; more stand one behind the other with room to walk between pairs.
                off = 0 if deep == 1 else (k - (deep - 1) / 2) * (min(w / deep, 2.9))
                f = n * (1 if (n @ facing) > 0 else -1) if deep == 1 else n * (1 if k % 2 == 0 else -1)
                yield o + n * off, u, l, max(1, round(many / deep)), kind, roof, f, True
        elif len(g) > 1:
            many = many or round(LineString(g).length / 0.6)
            total = LineString(g).length or 1
            for a, b in zip(g, g[1:]):
                l = np.hypot(*(b - a))
                if l > 1:
                    o, u = (a + b) / 2, (b - a) / l
                    n = np.array([-u[1], u[0]])
                    yield o, u, l, max(2, round(many * l / total)), kind, roof, n * (1 if n @ heading(o)[1] > 0 else -1), True
        else:
            o = g[0]
            u, f = heading(o)
            many = many or 8
            n = np.array([-u[1], u[0]])
            # Where the map has only a point nobody knows the shape: up to 9 m in one row, two rows wheel to wheel beyond that.
            deep = 2 if many * 0.55 > 9 else 1
            for k in range(deep):
                m = n * (1 if n @ f > 0 else -1) * (1 if k == 0 else -1)
                yield o - m * (0.95 if deep > 1 else 0), u, min(24, many / deep * (0.55 if kind == 0 else 0.5)), max(2, round(many / deep)), kind, roof, m, False
    for x, z, a, n, d, kind, *roof in given("RACKS"):  # read from a photo: middle, heading of the bicycles, places, metres between them, kind
        f = np.array([math.sin(a), math.cos(a)])
        yield np.array([x, z]), np.array([f[1], -f[0]]), n * d, n, kind, bool(roof and roof[0]), f, True


def find(world, surface, say=print):
    taken = shut(world)
    tree, out, laid, asked, lost = STRtree(taken), [], [], 0, 0
    size = 2 * HALF
    roofed = [Polygon(r["p"]) for r in world.get("roofs") or []]
    roads = [LineString(e["p"]).buffer(e["w"] / 2 + 1.6) for e in world["edges"] + (world.get("drives") or []) if e["k"] not in ("footway", "path", "cycleway", "pedestrian", "track", "service")]
    road_tree = STRtree(roads)


    slides = np.array(sorted(((a, b) for a in np.arange(-3, 3.1, 0.5) for b in np.arange(-2.5, 2.6, 0.25)), key=lambda q: math.hypot(*q)))
    for o, u, l, many, kind, roof, f, drawn in rows(world):
        if surface[int(o[1] + HALF), int(o[0] + HALF)] == WATER:
            continue  # beyond what is known here
        asked += many
        # Hoops carry two and need more room than a slot for a front wheel.
        least, most = (0.40, 0.75) if kind == 0 else (0.38, 0.62)
        d = min(most, max(least, l / many))
        n = max(1, min(many, int(l / d + 0.5)))
        if kind == 0:
            n += n % 2
        if n * d > l + 1.2:
            n = max(2, int((l + 1.2) / d) // 2 * 2)
        at = (np.arange(n) - (n - 1) / 2) * d
        # Every way to slide it at once: does each bicycle fit there? Nine points along it on the right ground, and nothing in its way.
        by = slides if drawn else np.vstack([slides, slides[np.hypot(*slides.T) > 2] * 1.8])
        p = o + u * (at + by[:, :1])[..., None] + f * by[:, 1:, None]
        s = p[..., None, :] + f * np.linspace(-0.95, 0.95, 9)[:, None]
        i, j = (np.clip(np.floor(s[..., k] + HALF).astype(int), 0, size - 1) for k in (0, 1))
        c = surface[j, i]
        near = Point(o).buffer(l / 2 + 7)
        wall = shapely.union_all([taken[k] for k in tree.query(near)])
        shapely.prepare(wall)
        clear = ~shapely.intersects(wall, shapely.linestrings(s[..., [0, -1], :]))
        if laid:
            old = np.array(laid)
            old = old[np.hypot(*(old - o).T) < l / 2 + 8]
            if len(old):
                # Rows that face each other may mesh by a front wheel, no more.
                far = p[..., None, :] - old
                clear &= ~((np.abs(far @ u) < 0.5) & (np.abs(far @ f) < 1.45)).any(axis=-1)
        streets = [roads[k] for k in road_tree.query(near)]
        lane = shapely.union_all(streets) if streets else Point(1e6, 1e6)
        shapely.prepare(lane)
        off = ~shapely.intersects(lane, shapely.linestrings(s[..., [0, -1], :]))
        best = None
        # Best on paving, then on asphalt nobody drives on, and last on grass.
        for k, on in enumerate((PAVED, PAVED | {ROAD}, PAVED | SOFT, PAVED | SOFT | {ROAD})):
            ok = clear & np.isin(c, list(on)).all(axis=-1) & (off | (c != ROAD).all(axis=-1))
            if kind == 0 and n % 2 == 0:  # both sides of a hoop, or neither
                ok = np.repeat(ok[:, 0::2] & ok[:, 1::2], 2, axis=1)
            score = ok.mean(axis=1) - 0.05 * np.hypot(*by.T) - (0, 0.05, 0.2, 0.25)[k]
            q = int(np.argmax(score))
            if best is None or score[q] > best[0] + 1e-9:
                best = (score[q], p[q], ok[q], c[q])
        _, p, ok, c = best
        if ok.sum() < min(3, n) or ok.mean() < 0.3:
            lost += n
            continue
        lost += int((~ok).sum())
        # Runs of places side by side.
        k = 0
        while k < n:
            if not ok[k]:
                k += 1
                continue
            e = k
            while e + 1 < n and ok[e + 1]:
                e += 1
            m = p[k:e + 1].mean(axis=0)
            if e - k + 1 >= min(4, n):  # two or three left over of a long row look lost
                r = {"x": round(float(m[0]), 2), "z": round(float(m[1]), 2), "a": round(math.atan2(f[0], f[1]), 3), "n": e - k + 1, "d": round(d, 3), "k": kind}
                if roof and not any(q.contains(Point(m)) for q in roofed):
                    r["c"] = 1
                if np.isin(c[k:e + 1], list(SOFT)).any():
                    r["g"] = 1  # slabs under it
                out.append(r)
                laid += p[k:e + 1].tolist()
            else:
                lost += e - k + 1
            k = e + 1
    under = sum(r["n"] for r in out if r.get("c"))
    one_roof(out)
    say(f"bicycle parking: {len(out)} rows with {sum(r['n'] for r in out)} places, {under} under a roof, {sum(r['n'] for r in out if r.get('g'))} on new slabs; no room for {lost} of {asked}")
    return {"racks": out}


def one_roof(rows):
    """Rows side by side or back to back share a roof: `c` becomes its reach along the row and across it, and only one of them keeps it."""
    left = [r for r in rows if r.get("c")]
    while left:
        r = left.pop(0)
        s, c = math.sin(r["a"]), math.cos(r["a"])
        reach = lambda q: ((q["x"] - r["x"]) * c - (q["z"] - r["z"]) * s, (q["x"] - r["x"]) * s + (q["z"] - r["z"]) * c, q["n"] * q["d"] / 2 + 0.3)
        have = [-reach(r)[2], reach(r)[2], -1.12, 1.14]
        parts = shapely.box(have[0], have[2], have[1], have[3])
        grown = True
        while grown:
            grown = False
            for q in left:
                u, v, half = reach(q)
                if abs(math.sin(q["a"] - r["a"])) > 0.1:
                    continue
                part = shapely.box(u - half, v - 1.12, u + half, v + 1.12)
                both = shapely.union(parts, part)
                x0, y0, x1, y1 = both.bounds
                # Not over what stands beside them, such as a car.
                if parts.distance(part) < 0.8 and (x1 - x0) * (y1 - y0) < 1.35 * both.area:
                    have, parts = [x0, x1, y0, y1], both
                    left.remove(q)
                    del q["c"]
                    grown = True
                    break
        r["c"] = [round(b, 2) for b in have]


def ground():
    """The classes of the ground from an existing map (see tiles.py for the file)."""
    raw = gzip.decompress((OUT / "ground.bin.gz").read_bytes())
    a, b = struct.unpack("<II", raw[:8])
    at = 8 + a * b * 2
    at += -(a * b * 2) % 4
    return np.frombuffer(raw, np.uint8, (2 * HALF) ** 2, at).reshape(2 * HALF, 2 * HALF)


if __name__ == "__main__":
    path = OUT / "world.json.gz"
    world = json.loads(gzip.decompress(path.read_bytes()))
    world.update(find(world, ground()))
    path.write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False).encode(), 9))
    print("put into", path)
