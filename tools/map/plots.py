"""The edge between private plots and the street, and what the city's aerial photo tells about it: hedges, gates, the kind of wall, and the shape of roofs.

The street and park areas in the city's register end where plots begin, and it lists every drive that crosses that line. The photo (orthophoto 2026, City of Helsinki,
CC BY 4.0) is only measured: how green a strip is, and whether the two halves of a roof are lit alike. Taken in April, it shows evergreen hedges; bare ones are guessed.
"""
import io
import json
import math

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

import wings
from area import CACHE, E0, HALF, HERE, N0

PER = 4  # pixels to the metre
SPAN = 600 if HALF % 300 == 0 else 400  # metres across one picture
PHOTO = URL = ("https://kartta.hel.fi/ws/geoserver/avoindata/wms?service=WMS&version=1.3.0&request=GetMap&layers=avoindata:Ortoilmakuva_2026_5cm&styles=&format=image/jpeg"
               "&crs=EPSG:3879&bbox={},{},{},{}&width={}&height={}")
SQUARES = [(x, z, CACHE / "photo" / f"{x}_{z}.jpg") for x in range(-HALF, HALF, SPAN) for z in range(-HALF, HALF, SPAN) if x + SPAN <= HALF and z + SPAN <= HALF]
if "espoo" in HERE.sources:  # Helsinki's photo ends at the border
    import espoo
    URL = None
JOBS = [(path, espoo.photo_url(E0 + x, N0 - z - SPAN, SPAN, SPAN * PER) if URL is None else URL.format(N0 - z - SPAN, E0 + x, N0 - z, E0 + x + SPAN, SPAN * PER, SPAN * PER), None) for x, z, path in SQUARES]


def blank(a):
    """Where a city's photo is white beyond its border."""
    return ndimage.binary_dilation(ndimage.binary_opening(a.min(-1) > 245, iterations=6), iterations=9)


def beyond():
    """What is still to be fetched: where a neighbour's photo ends inside a picture, Helsinki's own. White would pass for bright paving. Asked once the others are there."""
    from PIL import Image
    if URL is not None:
        return []
    white = lambda path: (np.asarray(Image.open(path).convert("RGB").reduce(8)).min(-1) > 245).mean() > 0.002
    return [(path.parent / "helsinki" / path.name, PHOTO.format(N0 - z - SPAN, E0 + x, N0 - z, E0 + x + SPAN, SPAN * PER, SPAN * PER), None) for x, z, path in SQUARES if path.exists() and white(path)]


def photo():
    """The whole area as red, green and blue, or None where it has not been fetched. Kept as bytes, which take a quarter of the room: `pick` gives 0 to 1."""
    from PIL import Image
    if not all(path.exists() for *_, path in SQUARES):
        return None
    out = np.zeros((2 * HALF * PER, 2 * HALF * PER, 3), np.uint8)
    for x, z, path in SQUARES:
        i, j = (x + HALF) * PER, (z + HALF) * PER
        a = np.asarray(Image.open(io.BytesIO(path.read_bytes())).convert("RGB"))
        if (other := path.parent / "helsinki" / path.name).exists():
            a = np.where(blank(a)[..., None], np.asarray(Image.open(other).convert("RGB")), a)
        out[j:j + SPAN * PER, i:i + SPAN * PER] = a
    return out


def pick(a, x, z):
    got = a[np.clip(((np.asarray(z) + HALF) * PER).astype(int), 0, a.shape[0] - 1), np.clip(((np.asarray(x) + HALF) * PER).astype(int), 0, a.shape[1] - 1)]
    return got.astype(np.float32) / 255 if a.dtype == np.uint8 else got


def dwelling(b):
    """A house for a family or a few, terraces included; not a block of flats."""
    return b["u"] == "house" or b["u"] == "home" and b["f"] <= 2


def chance(*k):
    """A number from 0 to 1 that is always the same for the same place."""
    v = math.sin(sum(float(q) * f for q, f in zip(k, (12.9898, 78.233, 37.719)))) * 43758.5453
    return v - math.floor(v)


class Villas:
    """Where low houses in gardens set the look of the street."""

    def __init__(self, buildings):
        self.all = [b for b in buildings if b["u"] != "shed" and not b.get("lo")]
        self.tree = shapely.STRtree([Polygon(b["p"]) for b in self.all])

    def near(self, x, z, r=60):
        return [self.all[k] for k in self.tree.query(Point(x, z), predicate="dwithin", distance=r)]

    def here(self, x, z):
        """Are at least three in four of the buildings round here low houses, and none of them a block?"""
        b = self.near(x, z)
        return len(b) >= 3 and sum(map(dwelling, b)) >= 0.75 * len(b) and not any(q["u"] == "home" and q["f"] >= 4 for q in b)

    def house(self, x, z, r):
        """The nearest house within r metres."""
        k = self.tree.query(Point(x, z), predicate="dwithin", distance=r)
        near = sorted(k, key=lambda i: self.tree.geometries[i].distance(Point(x, z)))
        return next((self.all[i] for i in near if dwelling(self.all[i])), None)

    def stuff(self, line):
        """What a garden wall is made of: natural stone as a rule, sometimes rendered or of brick to go with a newer house. None is concrete."""
        p = LineString(line).interpolate(0.5, normalized=True)
        if not self.here(p.x, p.y):
            return None
        b = self.house(p.x, p.y, 40)
        if not b:
            return "stone"
        r = chance(*b["p"][0], 5)
        if b["y"] >= 1975 and b["m"] in ("plaster", "concrete", "stone") and r < 0.4:
            return "render"
        return "brick" if b["m"] == "brick" and b["y"] >= 1960 and r < 0.25 else "stone"


def tone_of(r, g, bl):
    """Paint of a sheet roof that is neither red nor green."""
    tone = (r + g + bl) / 3
    return "#c4c6c4" if tone > 0.74 else "#8f9290" if tone > 0.56 else "#7a6f62" if r > 1.08 * bl else "#5f6365" if tone > 0.38 else "#3f4346"


def blocks(buildings, eaves, image):
    """The colour of every larger roof as the photo has it. Its shape is told by the map and the year, not by its colour."""
    for b in buildings:
        if dwelling(b) or b["u"] == "shed" or b.get("lo") or b.get("k"):
            continue
        p = Polygon(b["p"], b.get("i", []))
        x0, z0, x1, z1 = p.bounds
        gx, gz = np.meshgrid(np.arange(x0, x1, 0.75), np.arange(z0, z1, 0.75))
        inside = shapely.contains_xy(p.buffer(-1.5), gx, gz)
        if inside.sum() < 40:
            continue
        c = pick(image, gx[inside], gz[inside])
        r, g, bl = np.median(c[c.sum(1) >= np.median(c.sum(1))], 0)
        if b["r"] != "flat":
            b["k"] = ["tile", "#96553c" if r > 0.55 else "#6e463a"] if r > 1.22 * bl and r > 1.1 * g else ["copper", "#6f8c7c"] if g > 1.04 * r and g > 1.02 * bl else ["sheet", tone_of(r, g, bl)]
        else:
            tone = (r + g + bl) / 3
            b["k"] = ["felt", "#b9b8b2" if tone > 0.72 else "#7c5a4c" if r > 1.3 * bl and r > 1.12 * g else "#8b857a" if r > 1.05 * bl and tone > 0.40 else "#6d6f70" if tone > 0.45 else "#45474a"]


def roofs(buildings, eaves, image, villas):
    """Correct the guessed roofs of houses by the photo: tiles are red or brown, and since 1955 a dark or pale rectangle is a flat roof whatever its outline."""
    count = [0, 0]
    blocks(buildings, eaves, image)
    paint = ["#4a4038", "#6b6257", "#cfcabd", "#857d6d", "#3d4144", "#76593f"]
    for b in buildings:
        old = b["u"] == "shed" and 0 < b["y"] < 1955
        if b.get("said") and b["r"] == "flat" or not (dwelling(b) or b["u"] == "shed" and villas.here(*b["p"][0]) and not old) or b.get("lo") or b.get("k"):
            continue
        if b["u"] == "shed" and not b.get("c") and not b.get("n") and b["m"] in ("", "wood"):
            b.update(c=paint[int(chance(*b["p"][0], 6) * len(paint))], m="wood")
        p = Polygon(b["p"], b.get("i", []))
        x0, z0, x1, z1 = p.bounds
        gx, gz = np.meshgrid(np.arange(x0, x1, 0.5), np.arange(z0, z1, 0.5))
        inside = shapely.contains_xy(p.buffer(-0.7 if b["u"] == "shed" else -1.2), gx, gz)
        if inside.sum() < (12 if b["u"] == "shed" else 40):
            continue
        c = pick(image, gx[inside], gz[inside])
        lit = c[c.sum(1) > np.median(c.sum(1)) * 0.9]
        r, g, bl = np.median(lit, 0)
        rect = p.minimum_rotated_rectangle
        fill = p.area / rect.area
        sides = sorted(np.linalg.norm(np.diff(np.array(rect.exterior.coords)[:3], axis=0), axis=1))
        flat = lambda k: (b.update(r="flat", k=k), b.pop("e", None))
        if r > 1.22 * bl and r > 1.12 * g:
            if b.get("said") or fill >= 0.8 and sides[0] < 22 and not b.get("i") or wings.fits(b["p"], b.get("i", [])):
                b.update(r=b["r"] if b.get("said") else "hipped" if fill < 0.8 or b["f"] == 1 else "gabled", k=["tile", "#96553c" if r > 0.55 else "#6e463a"])
                b.pop("e", None)
                edge = eaves(p, 0.45)
                b.update({"e": edge} if edge else {})
                count[0] += 1
        elif g > 1.04 * r and g > 1.02 * bl and r > 0.35:
            # Green sheet metal is nearly always pitched: the colour says nothing about the shape.
            if b["r"] != "flat" or b["y"] < 1955 and (fill >= 0.8 and not b.get("i") or wings.fits(b["p"], b.get("i", []))):
                b.update(r=b["r"] if b["r"] != "flat" else "hipped", k=["copper", "#6f8c7c"])
            else:
                flat(["copper", "#6f8c7c"])
        elif b.get("said"):
            b["k"] = ["sheet", tone_of(r, g, bl)]
        elif b["y"] >= 1955 or b["r"] == "flat" or b["u"] == "shed":
            tone = (r + g + bl) / 3
            count[1] += b["r"] != "flat"
            flat(["felt", "#b9b8b2" if tone > 0.72 else "#8b857a" if r > 1.03 * bl and tone > 0.40 else "#6d6f70" if tone > 0.45 else "#45474a"])
    return count


def fronts(buildings, streets, villas):
    """Tell each house in a garden which way the street lies: `v` is the heading from the house to it. The garden is on the other side, or to the south."""
    tree, n = shapely.STRtree(streets), 0
    for b in buildings:
        c = Polygon(b["p"]).centroid
        # At the end of a street there are few neighbours: then it is enough that no block of flats is among them.
        lone = b["f"] <= 2 and not any(q["u"] == "home" and q["f"] >= 3 for q in villas.near(c.x, c.y, 70))
        if not dwelling(b) or b.get("lo") or b.get("g") or b.get("n") or not (lone or villas.here(c.x, c.y)):
            continue
        k = tree.query_nearest(c, max_distance=90, all_matches=False)
        if len(k):
            q = streets[k[0]].interpolate(streets[k[0]].project(c))
            b["v"], n = round(math.atan2(q.x - c.x, q.y - c.y), 2), n + 1
            if b["r"] != "flat" and Polygon(b["p"]).area < 420:
                b["u"] = "house"  # a large villa under tiles is still a villa, not a block with a high plinth
    return n


def alike(buildings):
    """Houses of the same year and material that stand side by side were drawn by one hand: `s` is the number they share, which decides their colours."""
    todo = [b for b in buildings if "v" in b and b["y"]]
    shapes = [Polygon(b["p"]) for b in todo]
    tree, group = shapely.STRtree(shapes), list(range(len(todo)))
    def root(k):
        while group[k] != k:
            k = group[k]
        return k
    for k, b in enumerate(todo):
        for j in tree.query(shapes[k], predicate="dwithin", distance=30):
            q = todo[j]
            if j > k and abs(q["y"] - b["y"]) <= 1 and q["m"] == b["m"] and q["f"] == b["f"] and 0.6 < shapes[j].area / shapes[k].area < 1.7:
                group[root(int(j))] = root(k)
    many = [root(k) for k in range(len(todo))]
    for k, b in enumerate(todo):
        if many.count(many[k]) > 1:
            b["s"] = many[k]
    return len(set(k for k in many if many.count(k) > 1))


def drives(register, edges, villas):
    """Where drives of villa plots lie: their asphalt has no kerb once it has left the street. Returns where kerbs are left out, and outlines round the drives for `flush`."""
    homes = [Polygon(b["p"]).buffer(35) for b in villas.all if dwelling(b) and villas.here(*b["p"][0])]
    if not homes:
        return Polygon(), []
    own = unary_union(homes).difference(unary_union([g for _, g in register]).buffer(0.4))
    out = []
    for e in edges:
        if e["k"] != "service" or e.get("d") is not None or e.get("t"):
            continue
        for q in lines_of(LineString(e["p"]).intersection(own)):
            if q.length > 4:
                out.append(np.round(q.buffer(e["w"] / 2 + 2, cap_style="flat").simplify(0.4).exterior.coords[:-1], 1).tolist())
    if not out:
        return Polygon(), out
    # Along the streets themselves the kerb stays, even where the register leaves a strip out.
    streets = unary_union([LineString(e["p"]).buffer(e["w"] / 2 + 1.2) for e in edges if e["k"] not in ("service", "cycleway", "footway", "path", "steps", "pedestrian", "track")])
    return own.intersection(unary_union([Polygon(q).buffer(0) for q in out]).buffer(1.5)).difference(streets), out


def lines_of(g):
    return [q for q in shapely.get_parts(g) if q.geom_type == "LineString" and q.length > 0.05]


def halves(osm):
    """The white line between those who walk and those who cycle."""
    return [LineString(w["pts"]).buffer(0.05, cap_style="flat") for w in osm.ways if w["t"].get("highway") == "cycleway" and w["t"].get("segregated") == "yes" and w["t"].get("tunnel") in (None, "no") and LineString(w["pts"]).length > 6]


def whole(a, b, fences, deep=3.0):
    """Is the way through a gate from a to b free, a few metres before and behind it?"""
    u = (b - a) / np.linalg.norm(b - a)
    n = np.array([-u[1], u[0]]) * deep
    p, q = a + u * 0.45, b - u * 0.45
    way = Polygon([p - n, q - n, q + n, p + n])
    return not any(fences.geometries[k].intersection(way).length > 0.4 for k in fences.query(way, predicate="intersects"))


def across(a, b, fences, first, many):
    """The one wall that runs straight across the way from a to b, as (its number, both sides of an opening in it); only one of `many` from the number `first` on."""
    u = (b - a) / np.linalg.norm(b - a)
    n = np.array([-u[1], u[0]]) * 3
    p, q = a + u * 0.45, b - u * 0.45
    way = Polygon([p - n, q - n, q + n, p + n])
    hit = [k for k in fences.query(way, predicate="intersects") if fences.geometries[k].intersection(way).length > 0.05]
    if len(hit) != 1 or not first <= hit[0] < first + many:
        return None
    line = fences.geometries[hit[0]].intersection(way)
    if line.geom_type != "LineString":
        return None
    c, d = np.array(line.coords[0]), np.array(line.coords[-1])
    if (d - c) @ u < 0:
        c, d = d, c
    l = np.linalg.norm(d - c)
    return (hit[0], c, d) if 2.2 < l < 6.6 and line.length < 1.03 * l and (d - c) @ u / l > 0.85 else None


def opening_near(a, b, fences, through, reach=8.0):
    """The gap between two ends of walls near a to b that the same drive goes through, as the two sides of a gate with room for its posts."""
    mid = Point((a + b) / 2)
    ends = [np.array(p) for k in fences.query(mid, predicate="dwithin", distance=reach) for p in shapely.get_coordinates(fences.geometries[k]) if mid.distance(Point(p)) < reach]
    best = None
    for i, p in enumerate(ends):
        for q in ends[i + 1:]:
            l = np.linalg.norm(q - p)
            if not 3.0 < l < 7.6 or best and l >= best[0]:
                continue
            u = (q - p) / l
            c, d = p + u * 0.47, q - u * 0.47
            if any(line.intersects(LineString([c, d])) for line in through) and whole(c, d, fences, 1.0):
                best = l, c, d
    return best and best[1:]


def joined(hard, least=250):
    """What is paved and joined to a street, over a kerb at most. A scrap of slabs by itself leads nobody home."""
    nets = [g for g in shapely.get_parts(hard.buffer(0.35, quad_segs=2)) if g.area >= least]
    tree = shapely.STRtree(nets)
    return unary_union([g for g in shapely.get_parts(hard) if g.geom_type == "Polygon" and len(tree.query(g.representative_point(), predicate="intersects"))])


def front_paths(buildings, hard, solid, sea, barriers, height, kinds):
    """A path from each front door of the villas and row houses to the street or the nearest drive or path, where nothing leads there yet and there is room.

    `hard` is everything paved (only what is joined to a street counts), `height` gives the ground at arrays of x and z, `kinds` the surfaces for slabs, gravel and asphalt. Each house gets `w`, the places of its
    doors: villa.ts puts them there. Returns [surface, outline, line, width]."""
    walls = shapely.STRtree([line for k, line in barriers if k == "wall"])
    soft = shapely.STRtree([line for k, line in barriers if k != "wall"])
    houses = shapely.STRtree(solid)
    shapely.prepare(sea)
    hard = joined(hard)
    out, count = [], {"doors": 0, "laid": 0, "there already": 0, "no room": 0}
    for b in buildings:
        if "v" not in b or b["r"] != "flat" or b.get("i") or b.get("lo") or "g" in b or b["f"] > 3 or b["h"] <= 2.6:
            continue  # as isVilla() in villa.ts
        ring = np.array(shapely.simplify(shapely.geometry.polygon.orient(Polygon(b["p"]), 1), 0.12).exterior.coords)
        own, way = Polygon(ring), np.array([math.sin(b["v"]), math.cos(b["v"])])
        fronts = []
        for p, q in zip(ring, ring[1:]):
            l = np.linalg.norm(q - p)
            if l > 2.3 and (n := np.array([(q - p)[1], -(q - p)[0]]) / l) @ way > 0.55:
                fronts.append((p, (q - p) / l, n, l))
        total = sum(f[3] for f in fronts)
        if not fronts:
            continue
        units = 1 if b["u"] == "house" else max(1, min(9, round(own.area / 125)))
        taste = (b["s"], b["y"]) if "s" in b else tuple(b["p"][0])
        c, near = chance(*taste, 21), own.buffer(32)
        kind = kinds[0] if c < 0.55 else kinds[1] if c < 0.85 else kinds[2]
        wide = 1.2 if units > 1 else 1.5
        around = unary_union([shapely.clip_by_rect(hard, *near.bounds).buffer(0)] + [p[1] for p in out if p[1].intersects(near)])
        others = [solid[k] for k in houses.query(near, predicate="intersects")]
        # The level of the floor, as villa.ts works it out: on a slope some doors would be in the ground or high in the wall.
        level = height(*ring[:-1].T)
        step = [(float(height(*(p + u * l * k + n * 0.9)[:, None])[0]), l) for p, u, n, l in fronts for k in (0.25, 0.5, 0.75)]
        floor = max(level.mean() - 0.3, min(sum(y * l for y, l in step) / sum(l for _, l in step) + 0.1, level.min() + 2.1))
        doors = []
        for i in range(units):
            at = total * (i + (0.5 if units > 1 else 0.36 + 0.3 * chance(*b["p"][0], 8))) / units
            spot = None
            for p, u, n, l in fronts:
                if at > l:
                    at -= l
                    continue
                for d in (0, 0.8, -0.8, 1.8, -1.8, 3, -3):
                    s = max(1.15, min(l - 1.15, at)) + d
                    if not 1.05 < s < l - 1.05:
                        continue
                    door = p + u * s
                    y = height(*np.array([door + n * o for o in (0.8, 1.6, 2.4)]).T)
                    if max(abs(np.diff(y))) < 0.3 and floor - 1.5 < y[0] < floor + 0.35 and not any(g.intersects(LineString([door + n * 0.4, door + n * 2.2]).buffer(0.7, cap_style="flat")) for g in others):
                        spot = door, n
                        break
                break
            if not spot:
                continue
            door, n = spot
            count["doors"] += 1
            doors.append(np.round(door, 2).tolist())
            if around.distance(Point(door + n * 1.4)) < 0.5:
                count["there already"] += 1
                continue
            start = door + n * 2.3
            least = around.distance(Point(start))
            reach = min(28.0, least * 1.5 + 2)
            goals = [q for g in lines_of(shapely.line_merge(around.boundary.intersection(Point(start).buffer(reach)))) for q in shapely.get_coordinates(shapely.line_interpolate_point(g, np.arange(0.4, max(0.5, g.length - 0.3), 1.0)))] if least < 28 else []
            best = None
            for q in goals:
                go = q - start
                l = np.linalg.norm(go)
                if l < 0.3:
                    best = 0, q
                    break
                line = LineString([start, q])
                # Straight ahead looks best; a hedge or fence can have an opening, a wall not.
                cost = l + 3.5 * (1 - go @ n / l) + 3 * len(soft.query(line, predicate="intersects"))
                if best and cost >= best[0] or go @ n / l < -0.2 or len(walls.query(line, predicate="dwithin", distance=0.9)) or sea.dwithin(line, 1.5) or any(g.intersects(line.buffer(wide / 2 + 0.35, cap_style="flat")) for g in others):
                    continue
                k = np.linspace(0, 1, max(3, int(l / 0.7) + 1))[:, None]
                if np.abs(np.diff(height(*(start + go * k).T))).max() / (l * k[1, 0]) < 0.36:
                    best = cost, q
            if not best:
                count["no room"] += 1
                continue
            q = best[1]
            go = (q - start) / max(np.linalg.norm(q - start), 1e-6)
            # Round the bend where the path turns to the street, and reach in under what it meets.
            turn = [door + n * 0.5, door + n * 1.2]
            if np.linalg.norm(q - start) > 1.5:
                a, e = start - n * 1.1, start + go * min(1.4, np.linalg.norm(q - start) / 2)
                turn = [door + n * 0.5] + [a * (1 - t) ** 2 + start * 2 * t * (1 - t) + e * t * t for t in np.linspace(0, 1, 7)]
            line = LineString([*turn, q + go * 0.5])
            apron = LineString([door + n * 0.3, door + n * 1.7]).buffer(1.05, cap_style="flat")
            shape = unary_union([line.buffer(wide / 2, cap_style="flat"), apron]).difference(own)
            out.append((kind, shape, line, wide))
            around = around.union(shape)
            count["laid"] += 1
        if doors:
            b["w"] = doors
    return out, count


def frontage(register, villas, known, ways, taken, image, keep, walls=0):
    """Hedges, low walls and gates where villa plots meet the street: barriers as the map has them, wherever nothing is mapped yet.

    `register` holds the city's street and park areas with their drives, `known` barriers and retaining walls that stand already, `ways` lines of roads and paths with
    their widths, `taken` what nothing may stand in, `keep` places that are drawn by hand. The first `walls` of `known` may be cut open: the last result says where."""
    street = unary_union([g.buffer(0.05) for _, g in register]).buffer(-0.05)
    drives = [g for p, g in register if p["alatyyppi"] == "Tonttiliittymä"]
    drive_tree, known_tree, way_tree = shapely.STRtree(drives), shapely.STRtree(known), shapely.STRtree([line for line, _ in ways])
    rims = [LineString(r.coords) for p in shapely.get_parts(street) if p.geom_type == "Polygon" for r in [p.exterior, *p.interiors] if r.length > 12]
    shapely.prepare(street)
    out, gates, holes, report = [], [], [], {"evergreen": 0, "leafy": 0, "stone": 0, "open": 0}
    for rim in rims:
        rim = shapely.simplify(rim, 0.12)
        near = drive_tree.query(rim, predicate="dwithin", distance=0.6)
        mouths = unary_union([rim.intersection(drives[k].buffer(0.6)) for k in near]) if len(near) else LineString()
        cross = unary_union([p.buffer(w / 2 + 0.5) for line, w in (ways[k] for k in sorted(way_tree.query(rim, predicate="dwithin", distance=0.1))) for p in shapely.get_parts(line.intersection(rim))] or [Point()])
        rest = rim.difference(mouths.buffer(0.25)).difference(cross).difference(taken).difference(keep)
        for m in lines_of(shapely.line_merge(mouths) if mouths.geom_type == "MultiLineString" else mouths):
            c = m.interpolate(0.5, normalized=True)
            if 2.2 < m.length < 7.5 and villas.here(c.x, c.y) and not keep.dwithin(c, 1) and not taken.dwithin(m, 0.2):
                gates.append((m, any(line.dwithin(c, m.length / 2) for line, _ in ways)))
        for piece in lines_of(shapely.line_merge(rest) if rest.geom_type == "MultiLineString" else rest):
            n = int(piece.length)
            if n < 3:
                continue
            s = np.linspace(0, piece.length, n + 1)
            q = shapely.get_coordinates(shapely.line_interpolate_point(piece, s))
            d = np.gradient(q, axis=0)
            d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
            side = np.column_stack([-d[:, 1], d[:, 0]])
            # Towards the plot, which is where the street is not.
            flip = np.where(shapely.contains_xy(street, *(q + side * 0.7).T), -1, 1)
            both = shapely.contains_xy(street, *(q + side * 0.7 * flip[:, None]).T)
            side = side * flip[:, None]
            kind = []
            for k in range(n + 1):
                x, z = q[k] + side[k] * 0.55
                b = None if both[k] or len(known_tree.query(Point(x, z), predicate="dwithin", distance=2.2)) or not villas.here(x, z) else villas.house(*(q[k] + side[k] * 12), 28)
                if not b:
                    kind.append(None)
                    continue
                strip = q[k] + side[k] * np.arange(0.1, 1.5, 0.2)[:, None] + d[k] * np.array([-0.35, 0, 0.35])[:, None, None]
                c = pick(image, *strip.reshape(-1, 2).T)
                green = ((2 * c[:, 1] - c[:, 0] - c[:, 2]) / np.maximum(c.sum(1), 0.05) > 0.035) & (c.sum(1) < 1.35)
                r = chance(*b["p"][0], 9)
                kind.append(("green" if green.mean() > 0.5 else "bare", r, b))
            # Single metres follow their neighbours; a house has one kind of front where the photo does not tell.
            names = ["" if k is None else "evergreen" if k[0] == "green" else "leafy" if k[1] < 0.5 else "stone" if k[1] < 0.7 else "open" for k in kind]
            for k in range(1, n):
                if names[k - 1] and names[k - 1] == names[k + 1]:
                    names[k] = names[k] and names[k - 1]
            a = 0
            while a <= n:
                e = a
                while e < n and names[e + 1] == names[a]:
                    e += 1
                if names[a] and e - a >= 3:
                    report[names[a]] += e - a
                    line = LineString(q[a:e + 1] + side[a:e + 1] * (0.6 if names[a] != "stone" else 0.25)).simplify(0.15)
                    r = chance(*kind[a][2]["p"][0], 13)
                    if names[a] != "open" and line.length > 2:
                        out.append({"k": "wall", "h": round(0.5 + 0.4 * r, 2), "m": "stone"} if names[a] == "stone" else
                                   {"k": "hedge", "h": round(1.55 + 0.45 * r if names[a] == "evergreen" else 1.05 + 0.6 * r, 2)})
                        out[-1]["p"] = np.round(shapely.get_coordinates(line), 2).tolist()
                a = e + 1
    # A gate where something stands on at least one side of the drive; without that a pair of posts would stand alone.
    fences = shapely.STRtree([LineString(b["p"]) for b in out] + list(known))
    for m, way in gates:
        # Between the ends of the walls as they stand, not across them.
        l, lo, hi = m.length, 0.0, m.length
        for k in fences.query(m, predicate="dwithin", distance=1.2):
            on = fences.geometries[k].intersection(m.buffer(1.2, cap_style="flat"))
            if not on.is_empty and on.length > 0.1:
                s = [m.project(Point(q)) for q in shapely.get_coordinates(on)]
                if max(s) < 0.55 * l:
                    lo = max(lo, max(s) + 0.25)
                elif min(s) > 0.45 * l:
                    hi = min(hi, min(s) - 0.25)
        if hi - lo < 2.2:
            continue
        m = substring(m, lo, hi)
        a, b = (np.array(m.coords[k]) for k in (0, -1))
        beside = [len(fences.query(Point(p), predicate="dwithin", distance=2.0)) > 0 for p in (a, b)]
        if not any(beside) or chance(*a, 3) > 0.75:
            continue
        # A wall or hedge that runs on behind the drive's mouth has its opening elsewhere: the gate goes there, or nowhere.
        shut = not whole(a, b, fences)
        if shut:
            found = opening_near(a, b, fences, [line for line, _ in ways if line.dwithin(m, 0.5)])
            if found is None and (through := across(a, b, fences, len(out), walls)):
                # The register has a drive here and the map a wall across it: the wall has a gate that nobody drew.
                found = through[1:]
                holes.append(LineString(found).buffer(0.47, cap_style="square"))
                report["cut"] = report.get("cut", 0) + 1
            if found is None:
                report["shut"] = report.get("shut", 0) + 1
                continue
            a, b = found
            report["moved"] = report.get("moved", 0) + 1
        away = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)
        mid = (a + b) / 2
        if shapely.contains_xy(street, *(mid + away * 0.8)):
            away = -away
        if not shut:
            a, b = a + away * 0.35, b + away * 0.35
        # The leaves of an open gate swing into the plot: `o` is the side they are on, as the turn from a to b.
        inward = 1 if (b - a)[0] * away[1] - (b - a)[1] * away[0] > 0 else -1
        house = villas.house(*mid, 45)
        # Open leaves must leave room for those who ride through. Where the drive bends they would stand in it: there the gate slides aside behind the wall (see `leaves` in barriers.ts).
        u, l = (b - a) / np.linalg.norm(b - a), np.linalg.norm(b - a)
        n = np.array([-u[1], u[0]]) * inward
        w = l / 2 if l > 2.9 else l
        clear = lambda *pieces: not any(line.dwithin(LineString(p), min(q * 0.28, 2) + 0.6) for line, q in ways for p in pieces) and not any(taken.intersects(LineString(p)) or len(fences.query(substring(LineString(p), 0.4, 99), predicate="dwithin", distance=0.12)) for p in pieces)
        opening = inward if way or chance(*a, 7) < 0.6 else 0
        if opening and not clear(*([(a, a + n * w - u * 0.1 * w), (b, b + n * w + u * 0.1 * w)] if l > 2.9 else [(a, a + n * w - u * 0.1 * w)])) or opening and l > 3.2 and chance(*a, 8) < 0.3:
            side = lambda p, d, far: (p + inn + d * 0.3, p + inn + d * (far + 0.2))
            inn = np.array([-u[1], u[0]]) * inward * 0.36
            ways_to = ((2, (side(b, u, l),)), (3, (side(a, -u, l),))) if l < 4.4 else ((4, (side(b, u, l / 2), side(a, -u, l / 2))),)
            slid = next((s for s, p in ways_to if clear(*p)), None)
            if slid is None:
                continue
            opening = inward * slid
        out.append({"k": "gate", "p": np.round([a, b], 2).tolist(), "h": round(1.1 + 0.6 * chance(*b, 4), 2), "o": opening,
                    "m": villas.stuff([a, b]) or "stone", **({"y": house["y"]} if house and house["y"] else {})})
    return out, report, holes
