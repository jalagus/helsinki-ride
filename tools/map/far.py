"""The land seen across the water beyond the mapped area: Espoo in the west, Kuusisaari, Munkkiniemi and Seurasaari in the north,
the city in the east and the islands in the south. Drawn by src/world/farShore.ts, which reads the same formats.

    uv run tools/map/far.py      # puts a new one into a finished map; build.py calls build()

Houses that stand on another of our maps are taken from there (neighbours.py), so a far shore is only as new as the neighbours' maps it was made from.
After any build: first finish every map with build.py, then run far.py once for each area. Their order does not matter, since only the neighbours' buildings are read.

Outlines, buildings, bridges and towers from OpenStreetMap (ODbL), trees by height from the canopy cover dataset 2024 (HSY, CC BY 4.0),
ground heights from Helsinki's elevation model (CC BY 4.0). That model ends at the border: Espoo's ground is a guess that rises gently from the shore.
Only what can be seen from the map itself is kept.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj", "tifffile", "imagecodecs", "pillow"]
# ///
import gzip
import json
import math
import re
import urllib.parse
from importlib import import_module

import numpy as np

import kinds as ways_of
import neighbours
import seen
from area import CACHE, E0, HALF, HERE, HOME, KNOWN, N0, OUT

DIR = CACHE / "far"
STEP = 20                                    # metres between the points of the grid
X0, Z0, X1, Z1 = HERE.far
NX, NZ = (X1 - X0) // STEP, (Z1 - Z0) // STEP
OSM = """[out:json][timeout:200][bbox:%s];
(way["natural"="coastline"];way["building"](if:length()>90);way["building"](if:length()>40)(%s);relation["building"];
way["man_made"~"^(tower|chimney|lighthouse|storage_tank|water_tower|gasometer)$"];node["man_made"~"^(tower|chimney|lighthouse|water_tower|mast)$"]["height"];node["man_made"="lighthouse"];
way["bridge"]["highway"~"^(motorway|trunk|primary|secondary|tertiary|cycleway|footway)$"];way["highway"="motorway"];);
out geom;""" % (HERE.far_osm, HERE.near_osm)
WEST = max(25487000, E0 + X0)  # Helsinki's elevation model starts there
_box = f"{E0 + X0},{N0 - Z1},{E0 + X1},{N0 - Z0}"
CANOPY = {"2_10m": 7, "10_15m": 12.5, "15_20m": 17.5, "yli20m": 22}
JOBS = [(DIR / "osm.json", "https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": OSM}).encode())]
JOBS += [(DIR / f"canopy_{c}.png", "https://kartta.hsy.fi/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true&srs=EPSG:3879"
          f"&bbox={_box}&width={NX * 2}&height={NZ * 2}&layers=asuminen_ja_maankaytto:latvuspeitto_puusto_{c}_2024", None) for c in CANOPY]
if E0 + X1 > WEST + 40:  # further west there is none of it to be had, and the server answers with an error
    JOBS += [(DIR / "dem.tif", "https://kartta.hel.fi/ws/geoserver/avoindata/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=avoindata__Korkeusmalli_2021_1m"
              f"&format=image/tiff&subset=E({WEST},{E0 + X1})&subset=N({N0 - Z1},{N0 - Z0})&scalefactor=0.05", None)]


# Towers known by sight whose height the map lacks: id in OpenStreetMap -> metres. Heights from https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_Finland
TALL = {24474639: 84}  # Finago Tower, once the head office of Neste and Fortum


def slices(p, low, high, bearing, n=9):
    """A building whose roof is one long slope down towards a compass bearing, as steps: (piece, height) from the low end up."""
    from shapely import affinity
    from shapely.geometry import box
    q = affinity.rotate(p, 180 - bearing, origin=(0, 0))  # down the slope is now +z
    x0, z0, x1, z1 = q.bounds
    for k in range(n):
        strip = q.intersection(box(x0, z1 - (z1 - z0) * (k + 1) / n, x1, z1 - (z1 - z0) * k / n))
        for g in getattr(strip, "geoms", [strip]):
            if g.geom_type == "Polygon" and g.area > 20:
                yield affinity.rotate(g, bearing - 180, origin=(0, 0)), low + (high - low) * (k + 0.5) / n


def number(v):
    m = re.match(r"\s*(\d+(?:[.,]\d+)?)", str(v or ""))
    return float(m[1].replace(",", ".")) if m else 0.0


def text(t):
    """Whole numbers from -20 to 70 as one character each, without the ones JSON would escape."""
    c = np.asarray(t, int) + 55
    return np.where(c >= 92, c + 1, c).astype(np.uint8).tobytes().decode("ascii")


def dry_land(things, local, frame):
    """The land within `frame` by OpenStreetMap's coastlines."""
    import shapely
    from shapely.geometry import LineString
    from shapely.ops import polygonize, unary_union
    # Land lies to the left of a coastline as it is drawn. z points south here, so left of (dx, dz) is (dz, -dx).
    coast = [LineString(local(e["geometry"])) for e in things if e.get("tags", {}).get("natural") == "coastline" and e.get("geometry")]
    votes = []
    for l in coast:
        for (ax, az), (bx, bz) in zip(l.coords[:-1], l.coords[1:]):
            d = math.hypot(bx - ax, bz - az)
            if d > 2:
                votes += [((ax + bx) / 2 + s * (bz - az) / d, (az + bz) / 2 - s * (bx - ax) / d, s) for s in (0.5, -0.5)]
    faces = list(polygonize(unary_union([*coast, frame.exterior])))
    tree = shapely.STRtree(faces)
    score = np.zeros(len(faces))
    for v, f in tree.query(shapely.points([v[:2] for v in votes]), predicate="within").T:
        score[f] += votes[v][2]
    return unary_union([f for f, s in zip(faces, score) if s > 0])


def build(say=print, drawn=()):
    """`drawn` are the outlines of the houses the map itself draws: every other one is drawn here, also those the edge cuts through."""
    import shapely
    import tifffile
    from PIL import Image
    from pyproj import Transformer
    from scipy import ndimage
    from shapely.geometry import LineString, Point, Polygon, box
    from shapely.ops import polygonize, unary_union

    to_gk = Transformer.from_crs(4326, 3879, always_xy=True)

    def local(geom):
        e, n = to_gk.transform([p["lon"] for p in geom], [p["lat"] for p in geom])
        return [(a - E0, N0 - b) for a, b in zip(e, n)]

    things = json.loads((DIR / "osm.json").read_text())["elements"]
    tags = lambda e: e.get("tags", {})
    frame, home = box(X0, Z0, X1, Z1), Polygon(KNOWN) if KNOWN else box(-HALF, -HALF, HALF, HALF)

    land = dry_land(things, local, frame)
    shapely.prepare(land)
    x, z = np.meshgrid(X0 + STEP * np.arange(NX + 1), Z0 + STEP * np.arange(NZ + 1))
    points = shapely.points(x, z)
    dry = shapely.contains(land, points)
    away = shapely.distance(shapely.boundary(land), points)

    dem = tifffile.imread(DIR / "dem.tif") if (DIR / "dem.tif").exists() else np.full((2, 2), -99.0)
    e, n = (E0 + x - WEST) / 20 - 0.5, (N0 - Z0 - (N0 - z)) / 20 - 0.5
    known = ndimage.map_coordinates((dem > -50).astype(float), [n, e], order=0, cval=0) > 0.5
    h = ndimage.map_coordinates(np.where(dem > -50, dem, 0), [n, e], order=1, cval=0)
    rng = np.random.default_rng(5)
    hills = ndimage.gaussian_filter(rng.standard_normal(x.shape), 9)
    hills = np.clip(0.55 + 0.45 * hills / hills.std(), 0, 1.6)
    for s in HERE.sources:  # another city's ground is known from the neighbour's data
        other = import_module(s).far(x, z)
        h, known = np.where(known | np.isnan(other), h, other), known | ~np.isnan(other)
    h = np.where(known, h, 2.2 + np.minimum(away * 0.035, 9) * hills)
    # The line where this crosses the water is the shore.
    y = np.where(dry, np.clip(np.minimum(h, away * 0.3), 0.08, 46), -np.clip(away * 0.3, 0.08, 5))

    # Heights of trees and houses per square between the points.
    canopy = np.zeros((NZ, NX))
    share = np.zeros((NZ, NX))
    for c, top in CANOPY.items():
        a = np.asarray(Image.open(DIR / f"canopy_{c}.png").convert("RGBA"))[..., 3] / 255
        a = a.reshape(NZ, 2, NX, 2).mean((1, 3))
        share += a
        canopy += a * top
    canopy = np.where(share > 0.28, canopy / np.maximum(share, 1e-6), 0)
    ground = (y[:-1, :-1] + y[1:, :-1] + y[:-1, 1:] + y[1:, 1:]) / 4
    canopy[ground < 0.3] = 0
    middle = shapely.points(x[:-1, :-1] + STEP / 2, z[:-1, :-1] + STEP / 2)

    houses, towers = [], []
    # Near the map some large buildings are mapped in parts of their own heights: those say more than the whole. Lauttasaari's far land was made without them.
    parts = [] if HOME else [(Polygon(local(e["geometry"])).buffer(0), e["tags"]) for e in json.loads((CACHE / "osm.json").read_text())["elements"]
                             if e["type"] == "way" and "building:part" in e.get("tags", {}) and len(e.get("geometry", [])) > 3]
    parts = [(p, t) for p, t in parts if p.geom_type == "Polygon" and p.area > 30 and (number(t.get("height")) or number(t.get("building:levels")))]
    for e in things:
        t = tags(e)
        kind = t.get("man_made")
        if e["type"] == "node":
            px, pz = local([e])[0]
            if kind in ("tower", "chimney", "lighthouse", "water_tower", "mast") and not home.contains(Point(px, pz)):
                towers.append((px, pz, 1.5, number(t.get("height")) or (22 if kind == "lighthouse" else 0), kind))
            continue
        rings = [e["geometry"]] if e["type"] == "way" else [m["geometry"] for m in e.get("members", []) if m.get("role") == "outer" and "geometry" in m]
        for g in rings:
            if kind is None and "building" not in t or len(g) < 4:
                continue
            p = Polygon(local(g)).buffer(0)
            if p.is_empty or p.geom_type != "Polygon" or not land.intersects(p) or p.within(home):
                continue
            tall = number(t.get("height"))
            if kind in ("chimney", "tower", "lighthouse", "water_tower", "gasometer", "storage_tank"):
                c = p.centroid
                towers.append((c.x, c.y, math.sqrt(p.area / math.pi), tall or {"water_tower": 45, "lighthouse": 24, "gasometer": 38, "storage_tank": 18}.get(kind, 0), kind))
                continue
            if "building" not in t or t["building"] in ("roof", "carport", "ruins", "bridge", "no"):
                continue
            work = t["building"] in ("office", "commercial", "retail", "industrial", "warehouse", "university", "school", "public", "civic", "hospital", "service", "train_station")
            if not HOME:
                if t["building"] == "construction":
                    continue
                tall = TALL.get(e["id"], tall)
                if t.get("roof:shape") == "skillion" and number(t.get("roof:height")) > 20:
                    houses += [(q, high, 1, t.get("name", "")) for q, high in slices(p, number(t.get("roof:min_height")), tall, number(t.get("roof:direction")))]
                    continue
                own = [(q, u) for q, u in parts if q.intersection(p).area > 0.8 * q.area]
                if sum(q.area for q, _ in own) > 0.6 * p.area:
                    houses += [(q, number(u.get("height")) or number(u["building:levels"]) * 3.6 + 1, int(work), "") for q, u in own]
                    continue
            floors = number(t.get("building:levels"))
            villa = p.area < 420 and floors < 4
            tall = tall or (floors * (2.9 if villa else 3.2) + 1 if floors else 6 if villa else 8 if p.area < 900 else 13)
            houses.append((p, tall, 2 if villa else 1 if work else 0, t.get("name", "")))

    houses, looks = neighbours.replace(*seen.dress(houses, home), home)
    mine = [Polygon(p).buffer(0) for p in drawn]
    near = shapely.STRtree(mine) if mine else None
    theirs = lambda p: near is not None and sum(p.intersection(mine[k]).area for k in near.query(p)) > 0.3 * p.area
    fresh = [k for k, h in enumerate(houses) if not (home.intersects(h[0]) and (h[0].within(home) or theirs(h[0])))]
    houses, looks = [houses[k] for k in fresh], {n: looks[k] for n, k in enumerate(fresh) if k in looks}
    top = np.zeros_like(canopy)
    tree = shapely.STRtree(middle.ravel())
    cells = [np.unravel_index(tree.query(p.buffer(9), predicate="contains"), canopy.shape) for p, *_ in houses]
    for (_, tall, *_), c in zip(houses, cells):
        top[c] = np.maximum(top[c], tall)
    paved = ndimage.uniform_filter((top > 6).astype(float), 5) > 0.22

    # How high something has to be in each square to be seen from somewhere on the island: from the shore, and from a few heights.
    solid = np.where(top > 0, ground + top, ground + canopy * 0.85)
    inside = shapely.contains_xy(home, x[:-1, :-1] + 10, z[:-1, :-1] + 10)
    solid[inside] = 0
    rim = np.argwhere(inside & (ground > 0.2) & (ground < 2.5))[::23]
    eyes = [(X0 + STEP * i + 10, Z0 + STEP * j + 10, 5.0) for j, i in rim] + ([(a, b, 26.0) for a in (-1100, -300, 500) for b in (-900, 0, 900)] + [(-1590, 60, 9.0), (1200, -500, 14.0)] if HOME else [(a * HALF, b * HALF, 26.0) for a in (-0.6, 0, 0.6) for b in (-0.6, 0, 0.6)])
    need = np.full(canopy.size, 1e3)
    turn, r = np.linspace(0, 2 * math.pi, 2600, endpoint=False)[:, None], np.arange(30, 9000, 14.0)[None]
    for ex, ez, ey in eyes:
        i, j = ((ex + np.sin(turn) * r - X0) // STEP).astype(int), ((ez + np.cos(turn) * r - Z0) // STEP).astype(int)
        ok = (i >= 0) & (i < NX) & (j >= 0) & (j < NZ)
        k = np.where(ok, j * NX + i, 0)
        slope = np.where(ok, (solid.ravel()[k] - ey) / r, -9)
        before = np.maximum.accumulate(slope, 1)
        before = np.concatenate([np.full((len(turn), 1), -9.0), before[:, :-1]], 1)
        np.minimum.at(need, k[ok], (before * r + ey)[ok])
    need = need.reshape(canopy.shape)
    wooded = (canopy > 0) & (ground + canopy > need + 1.5) & ~inside & ((top == 0) | (canopy > top - 2) & (top < 11))  # gardens keep the trees that stand among low houses
    kept = [(q, looks.get(k)) for k, (q, c) in enumerate(zip(houses, cells)) if len(c[0]) and (ground[c] + q[1] > need[c] + 1).any()]
    built = np.zeros_like(wooded)
    for q, c in zip(houses, cells):
        built[c] |= bool((ground[c] + q[1] > need[c] + 1).any()) if len(c[0]) else False
    bare = (ground > -0.3) & (ground > need - 1.5)
    shown = ndimage.binary_dilation(wooded | built | bare, iterations=1) & ~inside
    node = np.zeros(x.shape, bool)
    for a, b in ((0, 0), (0, 1), (1, 0), (1, 1)):
        node[a:NZ + a, b:NX + b] |= shown

    code = np.where(node, np.clip(np.round(np.sign(y) * np.sqrt(abs(y) * 78)), -19, 60), -20)
    kinds = np.searchsorted([1, 10, 15, 20], canopy, side="right")
    cover = np.where(~shown, -1, np.where(wooded, kinds + 5 * (top > 0), np.where(paved, 5, 0)))

    out, known_by = [], []
    for (p, tall, kind, name), look in kept:
        q = p.simplify(2.5)
        ring = [(round(a), round(b)) for a, b in shapely.geometry.polygon.orient(q if q.geom_type == "Polygon" and not q.is_empty else p, 1).exterior.coords[:-1]]
        ring = [a for i, a in enumerate(ring) if a != ring[i - 1]]
        if len(ring) > 2:
            if look:
                known_by.append([len(out), *look])
            out.append([round(tall), kind, *ring[0], *[v for a, b in zip(ring[1:], ring) for v in (a[0] - b[0], a[1] - b[1])]])
    stacks = [[round(a, 1), round(b, 1), round(max(r_, 1.2), 1), round(t), k] for a, b, r_, t, k in towers
              if frame.contains(Point(a, b)) and t >= 20 and land.contains(Point(a, b)) and not home.contains(Point(a, b))
              and (t + ground[int((b - Z0) // STEP), int((a - X0) // STEP)] > need[int((b - Z0) // STEP), int((a - X0) // STEP)] + 1)]
    # Bridges over the sea, and the motorway to the west.
    spans, sea = [], frame.difference(land).difference(home)
    for e in things:
        t = tags(e)
        if "highway" not in t or e["type"] != "way":  # a square may be a relation, without a line of its own
            continue
        l = LineString(local(e["geometry"])).intersection(frame).difference(home)
        for q in getattr(l, "geoms", [l]):
            wet = "bridge" in t and q.intersection(sea).length > 12
            if q.is_empty or not wet and not (t["highway"] == "motorway" and HERE.motorway and q.distance(Point(HERE.motorway)) < 1500):
                continue
            w = {"motorway": 13, "trunk": 13, "primary": 11, "secondary": 10, "tertiary": 9}.get(t["highway"], 3.5)
            spans.append([w, int(wet), *[round(v, 1) for c in q.simplify(1).coords for v in c]])
    if not HOME:  # A bridge that leads off the map must not end in a meadow: the streets beyond it, as far as the area's own extract of the map goes.
        for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
            t = tags(e)
            if e["type"] != "way" or t.get("tunnel") or t.get("bridge") or ways_of.AS.get(t.get("highway"), t.get("highway")) not in ways_of.DRIVEN - {"service", "living_street"} | {"cycleway"} or t["highway"] == "motorway" and HERE.motorway:
                continue
            l = LineString(local(e["geometry"])).intersection(frame).difference(home)
            for q in getattr(l, "geoms", [l]):
                if not q.is_empty and q.length > 8 and q.intersection(sea).length < 1:
                    w = {"motorway": 13, "trunk": 13, "primary": 11, "secondary": 9, "tertiary": 8, "cycleway": 3.5}.get(t["highway"], 6)
                    spans.append([w, 0, *[round(v, 1) for c in q.simplify(0.6).coords for v in c]])
    say(f"far shore: {len(out)} of {len(houses)} houses, {int(wooded.sum())} wooded squares, {len(stacks)} towers, {len(spans)} bridges and roads")
    return {"x": X0, "z": Z0, "step": STEP, "w": NX, "h": NZ, "ground": text(code.ravel()), "cover": text(cover.ravel()), "houses": out, "looks": known_by, "towers": stacks, "spans": spans}


def nothing():
    """In place of the far land where it could not be worked out: open sea."""
    return {"x": X0, "z": Z0, "step": STEP, "w": NX, "h": NZ, "ground": text(np.full((NZ + 1) * (NX + 1), -20)), "cover": text(np.full(NZ * NX, -1)), "houses": [], "looks": [], "towers": [], "spans": []}


if __name__ == "__main__":
    OUT_ = OUT / "world.json.gz"
    world = json.loads(gzip.decompress(OUT_.read_bytes()))
    far = build(drawn=[b["p"] for b in world["buildings"]])
    for k, v in far.items():
        print(k, len(gzip.compress(json.dumps(v, separators=(",", ":")).encode(), 9)) // 1024, "kB")
    world["far"] = far
    OUT_.write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False).encode(), 9))
    print("put into", OUT_, OUT_.stat().st_size // 1024, "kB")
    from PIL import Image
    a = np.frombuffer(far["cover"].encode(), np.uint8).reshape(NZ, NX)
    Image.fromarray((a.astype(int) * 0 + (a - a.min()) * 40).astype(np.uint8)).save(CACHE / "far" / "check.png")
