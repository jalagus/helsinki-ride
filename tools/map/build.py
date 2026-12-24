"""Turn the cached open data into the game's map files in public/map.

    uv run tools/map/build.py

ground.bin.gz  terrain heights and a 1 m surface grid, plus a flat (x, z) triangle mesh per tile and surface class.
               The mesh is cut along the terrain grid, so the game can drape it exactly.
world.json.gz  buildings, bridges, roads, trees, furniture, names.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "contourpy", "shapely>=2.1", "pyproj", "tifffile"]
# ///
import gzip
import json
import math
import struct
import time
import itertools
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
import tifffile
from pyproj import Transformer
from scipy import ndimage
from shapely import STRtree, affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import linemerge, polygonize, substring, unary_union

import curves
import bjerges
import cars as car_parks
import church
import sights
import facades
import lauttis
import manor
import outcrops
import underpass
from area import CACHE, E0, GRID, HALF, N0, OUT, TILE

# Surface classes; the same numbers are used in src/world/surfaces.ts.
YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, KERB, YARD_ASPHALT, REED, WOOD, PAINT, RUBBER = range(18)
HARD = {ROAD, PATH, COBBLE, PAVER, GRAVEL, KERB, YARD_ASPHALT, WOOD, PAINT, RUBBER}
WATER, SOLID = 255, 128  # surface grid: open water; flag for building footprints
PLANTED = (FOREST, YARD, MEADOW, PLANTS)  # surfaces that get trees or bushes
AREA = box(-HALF, -HALF, HALF, HALF)
rng = np.random.default_rng(7)

to_gk = Transformer.from_crs(4326, 3879, always_xy=True)


def load(name):
    out = []
    for f in json.loads((CACHE / f"{name}.json").read_text())["features"]:
        if f["geometry"]:
            g = shapely.transform(shape(f["geometry"]), lambda c: np.column_stack([c[:, 0] - E0, N0 - c[:, 1]]))
            out.append((f["properties"], g))
    return out


def polys(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [p for part in getattr(g, "geoms", []) for p in polys(part)]


def lines_of(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "LineString" and p.length > 0.3]


def clean(g):
    """Valid, and polygons only: repairs can leave stray lines and points behind."""
    if g.is_valid and g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    return MultiPolygon([q for p in polys(shapely.make_valid(g)) for q in polys(p.buffer(0))])


def union(gs):
    gs = [clean(g) for g in gs]
    return unary_union(gs) if gs else Polygon()


# ---- OpenStreetMap -------------------------------------------------------------
# Ways drawn beside their real place, by the aerial picture of 2026: points before the last two, and the width.
REDRAWN = {529191398: ([(-666.8, -477), (-671.4, -460), (-675, -445), (-678.4, -430), (-681.9, -415)], 3)}  # alley above the retaining wall at Lauttasaarenmäki

FINE = [Polygon([(-689, -408), (-676, -408), (-656, -492), (-668, -492)])]


class Osm:
    def __init__(self):
        self.ways, self.areas, self.nodes = [], [], []
        for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
            t = e.get("tags", {})
            if e["type"] == "node":
                self.nodes.append((t, Point(self.xy([(e["lon"], e["lat"])])[0])))
            elif e["type"] == "way" and len(e.get("geometry", [])) > 1:
                pts = self.xy([(p["lon"], p["lat"]) for p in e["geometry"]])
                nodes = e["nodes"]
                if e["id"] in REDRAWN:
                    line, width = REDRAWN[e["id"]]
                    pts, nodes, t = np.vstack([pts[:-2], line, pts[-2:]]), nodes[:-2] + [-e["id"] * 10 - k for k in range(len(line))] + nodes[-2:], {**t, "width": str(width)}
                self.ways.append({"id": e["id"], "t": t, "pts": pts, "nodes": nodes})
                if e["nodes"][0] == e["nodes"][-1] and len(pts) > 3:
                    self.areas.append((t, clean(Polygon(pts))))
            elif e["type"] == "relation":
                rings = {"outer": [], "inner": []}
                for m in e.get("members", []):
                    if m["type"] == "way" and len(m.get("geometry") or []) > 1 and m["role"] in rings:
                        pts = [(p["lon"], p["lat"]) for p in m["geometry"] if p]
                        if len(pts) > 1:
                            rings[m["role"]].append(LineString(self.xy(pts)))
                if rings["outer"]:
                    g = union(polygonize(unary_union(rings["outer"]))).difference(union(polygonize(unary_union(rings["inner"]))) if rings["inner"] else Polygon())
                    if not g.is_empty:
                        self.areas.append((t, g))

    @staticmethod
    def xy(ll):
        e, n = to_gk.transform(*np.array(ll).T)
        return np.round(np.column_stack([np.asarray(e) - E0, N0 - np.asarray(n)]), 2)


ROAD_WIDTH = {"motorway": 0, "motorway_link": 0, "secondary": 0, "tertiary": 8, "residential": 6.5, "unclassified": 6.5,
              "living_street": 5, "service": 4, "track": 3, "cycleway": 3, "pedestrian": 5, "footway": 2.2, "path": 1.4,
              "secondary_link": 5, "tertiary_link": 5, "steps": 2}
CARS = {"motorway", "motorway_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service"}
SOFT = {"gravel", "fine_gravel", "compacted", "ground", "dirt", "unpaved", "earth", "pebblestone", "grass", "rock"}


def num(v, default=0.0):
    try:
        return float(str(v).split()[0].replace(",", "."))
    except (ValueError, IndexError):
        return default


def way_width(t):
    kind = t["highway"]
    w = num(t.get("width"))
    if w > 0.5:
        return w
    lanes = num(t.get("lanes"))
    if kind == "motorway":
        return (lanes or 3) * 3.6 + 3.5
    if kind == "motorway_link":
        return (lanes or 1) * 3.6 + 2.5
    if kind == "secondary":
        return max(2 if t.get("oneway") != "yes" else 1, lanes or 2) * 3.4 + 0.5
    if kind == "service" and t.get("service") in ("driveway", "parking_aisle"):
        return 3.5 if t["service"] == "driveway" else 5.5
    return ROAD_WIDTH.get(kind, 0)


def way_class(t):
    kind, surface = t["highway"], t.get("surface", "")
    if surface in SOFT:
        return GRAVEL
    if surface in ("sett", "cobblestone", "unhewn_cobblestone"):
        return COBBLE
    if surface in ("paving_stones", "concrete", "concrete:plates"):
        return PAVER
    if surface == "wood":
        return WOOD
    if kind in CARS:
        return ROAD
    if kind in ("path", "track"):
        return GRAVEL
    return PATH


# ---- city street and park register -----------------------------------------------
def ylre_class(p):
    main, sub, mat = p["paatyyppi"], p["alatyyppi"], (p.get("materiaali") or "")
    m = mat.lower()
    if main in ("Silta",) or sub in ("Rakennukset", "Merivesi-alue", "Laiturit, aallonmurtajat", "Pihapiiri"):
        return None
    stone = None
    if "noppakivi" in m or "nupukivi" in m or "kenttäkivi" in m:
        stone = COBBLE
    elif "betonikivi" in m or "laatta" in m or "betoni - valettu" in m or "graniitti" in m or "luonnonkivi" in m:
        stone = PAVER
    elif "sora" in m or "kivituhka" in m or "murske" in m:
        stone = GRAVEL
    elif "nurmi" in m:
        stone = LAWN
    if main == "Ajorata":
        if sub == "Koroke":
            return stone or COBBLE
        return stone if stone in (COBBLE, PAVER, GRAVEL) else ROAD
    if main == "Kevyt liikenne":
        if sub in ("Puistokäytävät", "Polku") and not m.startswith("asf"):
            return stone or GRAVEL
        return stone if stone in (COBBLE, PAVER, GRAVEL) else PATH
    if main == "Nurmikot ja niityt":
        return REED if sub == "Ruovikko" else LAWN if sub.startswith("Nurmikko") or "apila" in sub else MEADOW
    if main in ("Puut, pensaat ja köynnökset", "Kukkakasvit"):
        return PLANTS
    if main == "Kentät":
        return {"Skeittikenttä": PAVER}.get(sub, stone or SAND)
    if main == "Muut alueet":
        return {"Metsä": FOREST, "Avokallio": ROCK, "Hiekkaranta": SAND, "Joutomaa": MEADOW, "Oja, ojanne": MEADOW}.get(sub, stone or LAWN)
    if sub == "Turva-alustat":
        return SAND if "hiekka" in m else RUBBER
    if sub in ("Erotusalue", "Muu katutilan osa"):
        return stone or COBBLE
    if sub == "Juuristoritilä":
        return PLANTS
    if sub in ("Rantakiveys", "Paasikivet", "Tukimuuri", "Rantamuurit", "Koristemuuri", "Maakivet eli kivipulterit", "Linnoituslaitteet"):
        return ROCK
    if sub in ("Reunatuet", "Pintavesikourut", "Portaat"):
        return PAVER
    if sub == "Hiekkalaatikko":
        return SAND
    return None


NATURAL = {"wood": FOREST, "scrub": MEADOW, "bare_rock": ROCK, "scree": ROCK, "shingle": ROCK, "stone": ROCK, "sand": SAND,
           "beach": SAND, "grassland": MEADOW, "heath": MEADOW, "wetland": REED, "shrubbery": PLANTS, "reef": ROCK}
LANDUSE = {"forest": FOREST, "grass": LAWN, "meadow": MEADOW, "industrial": YARD_ASPHALT, "commercial": YARD_ASPHALT,
           "retail": YARD_ASPHALT, "construction": GRAVEL, "flowerbed": PLANTS, "village_green": LAWN}


def osm_area_class(t):
    if t.get("natural") in NATURAL:
        return NATURAL[t["natural"]]
    if t.get("landuse") in LANDUSE:
        return LANDUSE[t["landuse"]]
    if t.get("leisure") in ("park", "garden"):
        return LAWN
    if t.get("leisure") == "playground":
        return SAND
    if t.get("leisure") == "pitch":
        return {"grass": LAWN, "asphalt": YARD_ASPHALT, "sand": SAND, "tartan": RUBBER, "artificial_turf": LAWN}.get(t.get("surface"), GRAVEL)
    if t.get("highway") in ("pedestrian", "footway", "service") and t.get("area") == "yes":
        return way_class(t)
    if t.get("amenity") == "parking":
        return ROAD
    return None


# ---- terrain -----------------------------------------------------------------------
MAPPED_WALLS = lauttis.MAPPED_WALLS.union(manor.MAPPED_WALLS).union(bjerges.MAPPED_WALLS).union(church.MAPPED_WALLS).union(sights.TOWER)
SITES = (lauttis, manor)  # places where the ground has two levels
UPPER = unary_union([s.UPPER for s in SITES])
LEVELS = [UPPER]  # outlines whose ground has other heights than what is around them: level 1, 2


def split_level(dem, site):
    """The two levels at a place as grids like the survey: where they start, the lower one, the upper one."""
    r = site.EDGE.buffer(40).bounds
    x0, z0, x1, z1 = (int(math.floor(v)) for v in r)
    a = dem[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF]
    gx, gz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
    inside = lambda g: shapely.contains_xy(g, gx, gz)
    upper, unsure = inside(site.UPPER), inside(site.UNSURE)

    def only(ok):
        near = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        return ndimage.gaussian_filter(a[tuple(near)], 2)

    low, high = only(~upper & ~unsure), only(upper & ~unsure)
    # Under the building and close to it the survey shows its roof garden.
    a[unsure] = np.where(upper, high, low)[unsure]
    return (x0, z0), low, high


SKIRT = 10.0  # metres


def without_bridges(dem, osm):
    """The survey has some small bridges in it. Where a road goes under one, give the ground the road's own height."""
    spans = [(set(w["nodes"]), LineString(w["pts"]).buffer((max(3, way_width(w["t"])) if w["t"].get("highway") in ROAD_WIDTH else 10) / 2 + 1.5, cap_style="flat")) for w in osm.ways if w["t"].get("bridge") not in (None, "no") and (w["t"].get("highway") or w["t"].get("railway"))]
    tree, taken = STRtree([g for _, g in spans]), []
    for w in osm.ways:
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or t.get("bridge") not in (None, "no") or t.get("tunnel") not in (None, "no"):
            continue
        line, half = LineString(w["pts"]), way_width(t) / 2 + (9 if t["highway"] in CARS - {"service"} else 3.5)
        for i in tree.query(line, predicate="intersects"):
            nodes, span = spans[i]
            if nodes & set(w["nodes"]) or line.intersection(span).length < 1:
                continue
            # The survey slopes from the deck to the ground some metres out on either side.
            taken.append(line.intersection(span.buffer(SKIRT)).buffer(half, cap_style="flat").intersection(span.buffer(SKIRT)))
    # Underpasses with walls of their own are cut later, from the survey as it is.
    own = {i for ids, _ in underpass.BORES for i in ids}
    own = union([LineString(w["pts"]).buffer(14) for w in osm.ways if w["id"] in own])
    filled = []
    for g in polys(union(taken).buffer(5).buffer(-5)):
        if g.intersects(own):
            continue
        x0, z0, x1, z1 = (int(math.floor(v)) for v in g.buffer(22).bounds)
        if min(x0, z0) < -HALF or max(x1, z1) >= HALF:
            continue
        gx, gz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
        a, hole = dem[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF], shapely.contains_xy(g, gx, gz)
        roads = union([LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 1) for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"].get("bridge") in (None, "no") and LineString(w["pts"]).distance(g) < 0.1])
        known = shapely.contains_xy(roads.difference(union([s for _, s in spans]).buffer(SKIRT)), gx, gz) & ~hole
        if not known.any() or not hole.any():
            continue
        zz, xx = np.nonzero(known)
        d = (np.nonzero(hole)[1][:, None] - xx) ** 2 + (np.nonzero(hole)[0][:, None] - zz) ** 2 + 1.0
        under = (a[known] / d ** 1.5).sum(1) / (1 / d ** 1.5).sum(1)
        if np.percentile(a[hole] - under, 80) > 0.8:
            over = a[hole] - under
            a[hole] -= np.where(over > 0.3, over, 0)
            filled.append((round(g.centroid.x), round(g.centroid.y), round(float(np.median(dem[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF][hole])), 1)))
    say("bridges taken out of the ground", filled)


def terrain(sea, osm):
    n = 2 * HALF
    dem = np.zeros((n, n), np.float32)
    for p in (CACHE / "dem").glob("*.tif"):
        e, nn = map(int, p.stem.split("_"))
        col, row = e - (E0 - HALF), (N0 + HALF) - (nn + 800)
        dem[row:row + 800, col:col + 800] = tifffile.imread(p)
    without_bridges(dem, osm)
    levels = [(site, *split_level(dem, site)) for site in SITES]
    xs = np.arange(n) - HALF + 0.5
    shapely.prepare(sea)
    gx, gz = np.meshgrid(xs, xs)
    wet = shapely.contains_xy(sea, gx, gz)
    # Carry shore heights out over the sea, so quays stay level right to their edge.
    near = ndimage.distance_transform_edt(wet, return_distances=False, return_indices=True)
    dem = np.maximum(dem[tuple(near)], 0.25)
    survey, dem = ndimage.gaussian_filter(dem, 0.55), ndimage.gaussian_filter(dem, 1.6)
    k = np.arange(0, n + 1, GRID) - 0.5
    kz, kx = np.meshgrid(k, k, indexing="ij")
    h = ndimage.map_coordinates(dem, [kz, kx], order=1, mode="nearest")
    # Close to the walls every corner gets a height for each level; further away they are the same.
    upper, stairs = {}, []
    for site, (x0, z0), low, high in levels:
        def at(g, x, z):
            return float(ndimage.map_coordinates(g, [[z - z0 - 0.5], [x - x0 - 0.5]], order=1, mode="nearest")[0])
        ex0, ez0, ex1, ez1 = (int(v) for v in site.EDGE.bounds)
        for z in range(ez0 // GRID * GRID - 12, ez1 + 16, GRID):
            for x in range(ex0 // GRID * GRID - 12, ex1 + 16, GRID):
                w = min(1, max(0, (12 - site.EDGE.distance(Point(x, z))) / 5))
                if w > 0:
                    j, i = (z + HALF) // GRID, (x + HALF) // GRID
                    upper[j * len(k) + i] = round(float(h[j, i] + (at(high, x, z) - h[j, i]) * w), 3)
                    h[j, i] += (at(low, x, z) - h[j, i]) * w
        for a, b, w, n in site.STAIRS:
            if site.UPPER.buffer(0.3).contains(Point(b)):
                ya, yb = at(low, *a), at(high, *b)
            else:  # steps laid on a slope: just clear of the ground as it is drawn
                ya, yb = (0.1 + float(ndimage.map_coordinates(h, [[(z + HALF) / GRID], [(x + HALF) / GRID]], order=1)[0]) for x, z in (a, b))
            stairs.append({"a": [*a, round(ya, 2)], "b": [*b, round(yb, 2)], "w": w, "n": n})
    # Steps in the garden of Villa Bjerges lie on the slope as surveyed.
    on = lambda x, z: float(ndimage.map_coordinates(survey, [[z + HALF - 0.5], [x + HALF - 0.5]], order=1)[0])
    stairs += [{"a": [*a, round(on(*a) + 0.05, 2)], "b": [*b, round(on(*b) + 0.08, 2)], "w": w, "n": n} for a, b, w, n in bjerges.STAIRS]
    a, b, w = bjerges.TERRACE
    stairs.append({"a": [*a, 24.05], "b": [*b, 24.05], "w": w, "n": 1})
    stairs += church.STAIRS
    return h, upper, stairs, survey


def fine_heights(survey, h, stay, bores, wet, paved):
    """Heights every metre where the 4 m grid misses the shape of the land: crags, banks, ditches.

    `stay` marks the square metres that keep to the coarse grid: everything paved, buildings, water.
    Returns the 4 m cells that have them, their differences from the coarse grid in cm, and what the underpasses need.
    """
    n = 2 * HALF
    i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1))
    base = height_at(h, i.astype(np.float32) - HALF, j.astype(np.float32) - HALF).astype(np.float32)
    k = np.arange(n + 1, dtype=np.float32) - 0.5
    real = ndimage.map_coordinates(survey, np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")
    room = ndimage.distance_transform_edt(~stay).astype(np.float32)
    room = ndimage.map_coordinates(room, np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")
    t = np.clip((room - 0.9) / 2.4, 0, 1)
    diff = (real - base) * t * t * (3 - 2 * t)
    # Beside a cliff or a bank the coarse grid tilts the pavement. Where it is clearly off, paving follows the survey too.
    calm = ndimage.gaussian_filter(real, 1.0)
    off = ndimage.map_coordinates(paved.astype(np.float32), np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest") * (np.abs(calm - base) > 0.22)
    pull = np.clip(ndimage.gaussian_filter(ndimage.maximum_filter(off, 5), 1.5) * 1.3, 0, 1)
    diff += (calm - base - diff) * pull * (1 - t)
    # Flat enough places do without.
    cell = np.abs(diff[:n, :n]).reshape(n // GRID, GRID, n // GRID, GRID).max((1, 3))
    want = ndimage.binary_dilation(cell > 0.3)
    soft = np.clip(ndimage.zoom(ndimage.uniform_filter(want.astype(np.float32), 3), GRID, order=1), 0, 1)
    diff[:n, :n] *= np.where(soft > 0.99, 1, soft)
    H = base + diff
    # Where nothing is built, the land slopes into the water and on under it. Quays keep their walls.
    at = lambda g: ndimage.map_coordinates(g.astype(np.float32), np.meshgrid(k, k, indexing="ij"), order=1, mode="nearest")
    inland = at(ndimage.gaussian_filter((ndimage.distance_transform_edt(~wet) - ndimage.distance_transform_edt(wet)).astype(np.float32), 0.8))
    free = np.clip((at(ndimage.distance_transform_edt(~(stay & ~wet))) - 0.9) / 2.6, 0, 1)
    slope = np.where(inland > 0, H * np.clip(inland / 5.5, 0, 1), np.maximum(-0.9, 0.18 * inland))
    H += np.where((inland > -6) & (inland < 5.5), slope - H, 0) * free * free * (3 - 2 * free)
    church.shape(real, base, H, i, j, HALF)
    # The banks at an underpass are steep; there the survey counts right up to the walls.
    cuts = []
    for b in bores:
        x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in b.cut.bounds)
        s, u = b.local(i[z0:z1 + 1, x0:x1 + 1] - HALF, j[z0:z1 + 1, x0:x1 + 1] - HALF)
        near = np.clip(np.minimum(np.minimum(s + 7, b.len + 7 - s), b.w / 2 + 4 - np.abs(u)) / 2, 0, 1)
        H[z0:z1 + 1, x0:x1 + 1] += (real - H[...])[z0:z1 + 1, x0:x1 + 1] * near
        cuts.append(underpass.carve(b, H, HALF))
    cm = np.round((H - base) * 100).astype(np.int16)
    # A cell that touches any difference carries the nodes at its north-west corner; the others belong to its neighbours.
    has = ndimage.maximum_filter(np.abs(cm), size=(GRID + 1, GRID + 1), origin=(-(GRID // 2), -(GRID // 2)))[:n:GRID, :n:GRID] > 0
    cells = np.flatnonzero(has).astype(np.uint32)
    blocks = cm[:n, :n].reshape(n // GRID, GRID, n // GRID, GRID).transpose(0, 2, 1, 3)[has]
    return cells, blocks, cuts


def height_at(h, x, z):
    """Same triangles as the mesh: each cell is split along its (0,0)-(1,1) diagonal."""
    u, v = np.clip((np.asarray(x) + HALF) / GRID, 0, h.shape[1] - 1.001), np.clip((np.asarray(z) + HALF) / GRID, 0, h.shape[0] - 1.001)
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(fu > fv, a + fu * (b - a) + fv * (d - b), a + fv * (c - a) + fu * (d - c))


# ---- bridges -----------------------------------------------------------------------
def bridges(osm, h):
    ways = [w for w in osm.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH
            and w["t"]["highway"] != "steps" and LineString(w["pts"]).length > 7]
    outlines = [g for t, g in osm.areas if t.get("man_made") == "bridge"]
    parts = [LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 0.4, cap_style="flat") for w in ways]
    out = []
    for body in polys(union(outlines + parts).buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre")):
        mine = [w for w, p in zip(ways, parts) if body.intersection(p).area > 0.6 * p.area]
        if not mine or not AREA.contains(body.centroid):
            continue
        merged = linemerge([LineString(w["pts"]) for w in mine]) if len(mine) > 1 else LineString(mine[0]["pts"])
        axis = max(getattr(merged, "geoms", [merged]), key=lambda g: g.length)
        if axis.length < 7:
            continue
        # Reach a little past the abutments, where the terrain is at road level again.
        c = np.array(axis.coords)
        def past(a, b, d):
            v = (a - b) / np.linalg.norm(a - b)
            return a + v * d
        reach = 5.0
        c = np.vstack([past(c[0], c[1], reach), c, past(c[-1], c[-2], reach)])
        axis = LineString(c)
        ends = [float(height_at(h, *a)) for a, b in ((c[0], c[1]), (c[-1], c[-2]))]
        # Ends that land in the water (the bridge continues off the map) keep the other end's height.
        if min(ends) < 1.0 < max(ends):
            ends = [max(ends)] * 2
        s = np.unique(np.concatenate([np.linspace(0, axis.length, max(2, int(axis.length / 6) + 1)), [axis.project(Point(p)) for p in c],
                                      [1.5, 3, 5, axis.length - 1.5, axis.length - 3, axis.length - 5]]))
        rise = min(1.6, axis.length * 0.006)
        t = s / axis.length
        y = ends[0] * (1 - t) + ends[1] * t + 4 * rise * t * (1 - t) + 0.03
        pts = [axis.interpolate(d) for d in s]
        wide = body.area / max(1, axis.length - 2 * reach)
        caps = [LineString([c[0], c[1]]).buffer(wide / 2, cap_style="flat"), LineString([c[-1], c[-2]]).buffer(wide / 2, cap_style="flat")]
        # Caps follow the body's own centre line, which need not be the axis way.
        full = body
        for cap, (a, b) in zip(caps, ((c[0], c[1]), (c[-1], c[-2]))):
            v = (a - b) / np.linalg.norm(a - b)
            end = body.intersection(Point(b).buffer(wide * 0.9))
            moved = affinity.translate(end, v[0] * reach, v[1] * reach)
            full = union([full, union([end, moved]).convex_hull.intersection(Point(b).buffer(wide * 0.9 + reach))])
        full = max(polys(full.buffer(0)), key=lambda g: g.area).simplify(0.1)
        out.append({"outline": full, "axis": axis, "profile": [(round(p.x, 2), round(p.y, 2), round(float(yy), 2)) for p, yy in zip(pts, y)],
                    "ways": mine, "body": body})
    return out


def triangulate(g):
    tri = shapely.get_parts(shapely.constrained_delaunay_triangles(g))
    if len(tri) == 0:
        return np.zeros((0, 3, 2))
    c = shapely.get_coordinates(tri).reshape(-1, 4, 2)[:, :3]
    return c


def oriented(c):
    """Counter-clockwise seen from above (y up, z south)."""
    a = (c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 2, 0] - c[:, 0, 0]) * (c[:, 1, 1] - c[:, 0, 1])
    c = c[np.abs(a) > 1e-4]
    a = a[np.abs(a) > 1e-4]
    c[a > 0] = c[a > 0][:, ::-1]
    return c


def overlay(op, a, b):
    """1 cm snapped overlay; the odd degenerate input is nudged and retried."""
    try:
        return MultiPolygon(polys(op(a, b, grid_size=0.01)))
    except shapely.errors.GEOSException:
        return MultiPolygon(polys(op(a.buffer(0.004).buffer(0), b.buffer(0.004).buffer(0))))


def layered(layers, area):
    """[(class, geometry)] low to high priority -> {class: geometry} without overlaps."""
    left, out = area, defaultdict(list)
    for cls, g in reversed(layers):
        got = overlay(shapely.intersection, left, g)
        # Drawings that do not quite meet leave threads of green in the paving: less than about 10 cm wide is nobody's flower bed.
        if cls in (LAWN, MEADOW, PLANTS):
            got = union([p for p in polys(got) if p.area > 0.05 * p.length])
        if got.is_empty:
            continue
        out[cls].append(got)
        left = overlay(shapely.difference, left, got)
        if left.is_empty:
            break
    return {c: shapely.union_all(gs, grid_size=0.01) for c, gs in out.items()}


def tile_mesh(job):
    """Partition one tile into surface classes and cut each along the terrain triangles."""
    x0, z0, layers, land, others = job
    area = box(x0, z0, x0 + TILE, z0 + TILE).intersection(land)
    if area.is_empty:
        return x0, z0, {}, {}, None
    parts = layered([(c, clean(g)) for c, g in layers], area)
    k = TILE // GRID
    i, j = np.meshgrid(np.arange(k), np.arange(k))
    X, Z = x0 + i.ravel() * GRID, z0 + j.ravel() * GRID
    up = np.stack([np.column_stack([X, Z]), np.column_stack([X + GRID, Z]), np.column_stack([X + GRID, Z + GRID])], 1)
    lo = np.stack([np.column_stack([X, Z]), np.column_stack([X + GRID, Z + GRID]), np.column_stack([X, Z + GRID])], 1)
    tris = np.concatenate([up, lo]).astype(float)
    cells = shapely.polygons(tris)
    out = {}
    here = [(k_, g) for k_, g in enumerate(others, 1) if g.intersects(area)]
    for (cls, whole), (up, split) in itertools.product(parts.items(), [(0, None)] + here):
        g = clean(overlay(shapely.intersection, whole, split)) if up else whole
        for _, other in here if not up else ():
            g = clean(overlay(shapely.difference, g, other))
        found = []
        for p in polys(g):
            if p.area < 0.01:
                continue
            shapely.prepare(p)
            inside = shapely.contains_properly(p, cells)
            cut = ~inside & shapely.intersects(p, cells)
            found.append(tris[inside])
            if cut.any():
                pieces = shapely.get_parts(shapely.intersection(cells[cut], p))
                pieces = pieces[(shapely.get_type_id(pieces) == 3) & (shapely.area(pieces) > 5e-4)]
                if len(pieces):
                    simple = shapely.get_num_coordinates(pieces) == 4
                    if simple.any():
                        found.append(shapely.get_coordinates(pieces[simple]).reshape(-1, 4, 2)[:, :3])
                    found += [triangulate(q) for q in pieces[~simple]]
        if found:
            c = oriented(np.concatenate(found))
            if len(c):
                out[cls, up] = c
    # The same surfaces as a 1 m grid, for collisions and the in-game map.
    px, pz = np.meshgrid(x0 + np.arange(TILE) + 0.5, z0 + np.arange(TILE) + 0.5)
    grid = np.full((TILE, TILE), WATER, np.uint8)
    for cls, g in parts.items():
        shapely.prepare(g)
        grid[shapely.contains_xy(g, px, pz)] = cls
    # Cell centres exactly on a border belong to nobody; give them a neighbour's surface.
    shapely.prepare(area)
    gap = (grid == WATER) & shapely.intersects_xy(area, px, pz)
    if gap.any() and not (grid == WATER).all():
        near = ndimage.distance_transform_edt(grid == WATER, return_distances=False, return_indices=True)
        grid[gap] = grid[tuple(near)][gap]
    return x0, z0, out, {c: parts[c] for c in PLANTED if c in parts}, grid


def pack(tris, x0, z0, span):
    q = np.round((tris.reshape(-1, 2) - [x0, z0]) / span * 65535).clip(0, 65535).astype(np.uint16)
    v, idx = np.unique(q, axis=0, return_inverse=True)
    return v, idx.reshape(-1).astype(np.uint32)


# ---- markings ---------------------------------------------------------------------
def markings(osm, road, deck):
    """Lane lines and zebra crossings, placed by measuring the real carriageway."""
    shapely.prepare(road)
    paint = []
    roads = [w for w in osm.ways if w["t"].get("highway") in ("secondary", "tertiary", "residential", "unclassified", "motorway", "motorway_link")
             and w["t"].get("tunnel") is None]
    ends = defaultdict(int)
    for w in roads:
        for n in w["nodes"]:
            ends[n] += 1

    def across(p, d, reach=9):
        """Carriageway edges left and right of p, measured square to direction d."""
        nrm = np.array([-d[1], d[0]])
        line = LineString([p - nrm * reach, p + nrm * reach])
        for part in shapely.get_parts(line.intersection(road)):
            if part.geom_type == "LineString" and part.distance(Point(p)) < 0.6:
                s = [float(np.dot(np.array(q) - p, nrm)) for q in part.coords]
                return min(s), max(s), nrm
        return None

    crossings = [p for t, p in osm.nodes if t.get("highway") == "crossing" and t.get("crossing") != "unmarked"]
    cross_tree = STRtree(crossings) if crossings else None
    found = defaultdict(list)  # the directions of the roads at each crossing
    for w in roads:
        t, line = w["t"], LineString(w["pts"])
        kind = t["highway"]
        junction = [Point(p) for p, n in zip(w["pts"], w["nodes"]) if ends[n] > 1]
        near_junction = unary_union(junction).buffer(9) if junction and not kind.startswith("motorway") else Polygon()
        lanes = int(num(t.get("lanes"))) or (2 if t.get("oneway") != "yes" else 1)
        big = kind in ("secondary", "tertiary") or kind.startswith("motorway")
        if lanes >= 2 and (big or t.get("lanes")):
            step, dash = (12, 3) if not kind.startswith("motorway") else (12, 3)
            for s in np.arange(2, line.length - dash, step):
                a, b = np.array(line.interpolate(s).coords[0]), np.array(line.interpolate(s + dash).coords[0])
                if Point(a).within(near_junction) or Point(b).within(near_junction) or np.linalg.norm(b - a) < 1:
                    continue
                d = (b - a) / np.linalg.norm(b - a)
                edge = across(a, d, 11)
                if not edge or edge[1] - edge[0] < 5.2:
                    continue
                lo, hi, nrm = edge
                for k in range(1, lanes):
                    o = lo + (hi - lo) * k / lanes
                    paint.append(LineString([a + nrm * o, b + nrm * o]).buffer(0.06, cap_style="flat"))
        if kind in ("motorway", "motorway_link"):
            half = way_width(t) / 2 - 1.2
            paint += [line.parallel_offset(half, side).buffer(0.08, cap_style="flat") for side in ("left", "right")]
        if cross_tree is not None and not kind.startswith("motorway"):
            for i in cross_tree.query(line, predicate="dwithin", distance=0.3):
                p = crossings[i]
                s = line.project(p)
                a, b = np.array(line.interpolate(max(0, s - 1)).coords[0]), np.array(line.interpolate(min(line.length, s + 1)).coords[0])
                if np.linalg.norm(b - a) < 0.5:
                    continue
                d = (b - a) / np.linalg.norm(b - a)
                found[int(i)].append(d)
    zebras, done = [], []
    for i, ds in found.items():
        # Where the road is cut in two at the crossing, it is still painted once, square to both halves.
        d = sum(v if np.dot(v, ds[0]) > 0 else -v for v in ds)
        d, c = d / np.linalg.norm(d), np.array(crossings[i].coords[0])
        edge = across(c, d)
        if not edge or not 3 < edge[1] - edge[0] < 17:
            continue
        lo, hi, nrm = edge
        whole = LineString([c + nrm * lo, c + nrm * hi]).buffer(1.5, cap_style="flat")
        if any(whole.intersection(z).area > 0.15 * whole.area for z in done):
            continue
        done.append(whole)
        n = max(2, int((hi - lo - 0.4) // 1.0))
        for k in range(n):
            m = c + nrm * ((lo + hi) / 2 + (k - (n - 1) / 2) * 1.0)
            zebras.append(LineString([m - d * 1.5, m + d * 1.5]).buffer(0.25, cap_style="flat"))
    if done:
        clear = STRtree([z.buffer(0.6) for z in done])
        paint = [q for q in paint if not len(clear.query(q, predicate="intersects"))]
    paint += zebras
    return [p for p in paint if not p.is_empty]


# ---- buildings --------------------------------------------------------------------
FACADE = {"1": "concrete", "2": "brick", "3": "metal", "4": "stone", "5": "wood", "6": "glass", "7": "plaster"}


def building_list(osm, land):
    named = [(t, g) for t, g in osm.areas if t.get("building") not in (None, "no")]
    tree = STRtree([g for _, g in named])
    parts = [(t, g) for t, g in osm.areas if t.get("building:part") not in (None, "no") and "roof" != t.get("building:part")]
    part_tree = STRtree([g for _, g in parts])
    pages = facades.survey()
    used, out, more, covered = set(), [], [], []

    def add(g, reg, t):
        page = facades.match(pages.get(reg.get("c_kiinteistotunnus")), reg.get("katunimi_suomi"), reg.get("osoitenumero"), (reg.get("c_valmpvm") or "")[:4], t.get("name"))
        for p in polys(clean(g)):
            p = p.simplify(0.15)
            if p.area < 5 or not p.within(AREA):
                continue
            covered.append(p)
            floors = int(reg.get("i_kerrlkm") or 0) or int(num(t.get("building:levels")))
            kind = reg.get("tyyppi") or ""
            tag = t.get("building", "")
            year = int((reg.get("c_valmpvm") or t.get("start_date") or "0000")[:4] or 0) if str(reg.get("c_valmpvm") or t.get("start_date") or "0")[:4].isdigit() else 0
            use = ("home" if "suin" in kind or tag in ("apartments", "residential", "terrace", "dormitory")
                   else "house" if tag in ("house", "detached", "semidetached_house")
                   else "cabin" if "Vapaa-ajan" in kind or tag in ("bungalow", "cabin", "hut", "sauna")
                   else "shed" if kind in ("Varastorakennus", "Vaja", "Talousrakennus", "Muuntamo", "Parakki", "Käymälä", "Autotalli", "Sauna", "Pumppaamo", "Pukusuoja") or tag in ("shed", "garage", "garages", "service", "roof")
                   else "work" if floors or tag in ("office", "industrial", "commercial", "retail", "school", "warehouse", "kindergarten", "civic", "public") else "")
            if use == "home" and p.area < 220 and floors <= 2:
                use = "house"
            if not use:
                use = "shed" if p.area < 60 else "work"
            if not floors:
                floors = 1 if use in ("cabin", "shed") else 2 if p.area < 900 else 3
            per = {"home": 3.0, "house": 2.9, "cabin": 2.5, "shed": 2.6, "work": 3.7}[use]
            height = num(t.get("height"))
            if not height:
                height = floors * per + {"home": 1.0, "house": 0.5, "cabin": 0.2, "shed": 0.1, "work": 0.8}[use]
                volume = reg.get("i_raktilav") or 0
                if use == "work" and floors <= 2 and volume:  # halls: volume tells more than floors
                    height = min(max(height, volume / p.area), 16)
            rect = p.minimum_rotated_rectangle
            fill = p.area / rect.area if rect.area else 0
            sides = sorted(np.linalg.norm(np.diff(np.array(rect.exterior.coords)[:3], axis=0), axis=1))
            roof = t.get("roof:shape")
            if roof not in ("gabled", "hipped", "flat"):
                roof = "gabled" if fill > 0.86 and not p.interiors and sides[0] < 17 and (
                    use in ("house", "cabin", "shed") or (use == "home" and 1900 < year < 1962)) else "flat"
            if page.get("shape") and page["shape"] != "flat" and use in ("home", "house") and sides[0] < 19:
                roof = page["shape"]
            if fill < 0.8 or p.interiors:
                roof = "flat"
            wall, colour = page.get("wall") or (FACADE.get(str(reg.get("c_julkisivu")), ""), t.get("building:colour"))
            cover, cover_colour = page.get("roof") or ("", None)
            fence, fence_colour = page.get("balcony") or ("", None)

            # Wings and storeys of different heights, where someone has mapped them.
            pieces = []
            for i in part_tree.query(p, predicate="intersects"):
                pt, pg = parts[i]
                cut = [q.simplify(0.15) for q in polys(clean(pg.intersection(p))) if q.area > 6]
                up = num(pt.get("height")) or num(pt.get("building:levels")) * per + 0.6
                low = num(pt.get("min_height")) or num(pt.get("building:min_level")) * per
                if up > low + 1.5 and up < height * 2 + 8:
                    pieces += [(q, up, low, pt) for q in cut]
            if roof != "flat" or sum(q.area for q, *_ in pieces) < 0.25 * p.area:
                pieces = []
            rest = clean(p.difference(unary_union([q.buffer(0.05) for q, *_ in pieces]))) if pieces else None
            for q, up, low, pt in [(q, height, 0, t) for q in polys(rest) if q.area > 4 and q.buffer(-0.4).area > 1] + pieces if pieces else []:
                more.append({
                    "p": [[round(float(v), 2) for v in xy] for xy in np.array(q.exterior.coords)[:-1]],
                    **({"i": [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in q.interiors]} if q.interiors else {}),
                    "h": round(up, 1), "f": max(1, round(up / per)), "u": use, "r": "flat", "y": year, "m": wall,
                    **({"c": pt.get("building:colour") or colour} if pt.get("building:colour") or colour else {}),
                    **({"lo": round(low, 1)} if low else {}), **({"n": t["name"]} if t.get("name") else {}),
                })
            if pieces:
                continue
            out.append({
                "p": [[round(float(v), 2) for v in xy] for xy in np.array(p.exterior.coords)[:-1]],
                **({"i": [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in p.interiors]} if p.interiors else {}),
                "h": round(height, 1), "f": floors, "u": use, "r": roof, "y": year,
                "m": wall, **({"c": colour} if colour else {}),
                **({"k": [cover, cover_colour]} if cover else {}), **({"b": [fence, fence_colour]} if fence else {}),
                **({"n": t["name"]} if t.get("name") else {}),
            })

    for reg, g in load("Rakennukset_alue_rekisteritiedot"):
        if "Räystäs" in (reg.get("tyyppi") or ""):
            continue
        t = {}
        best = 0
        for i in tree.query(g, predicate="intersects"):
            a = named[i][1].intersection(g).area
            if a > 0.3 * named[i][1].area:
                used.add(int(i))
            if a > best:
                best, t = a, named[i][0]
        add(g, reg, t)
    seen = STRtree(covered)
    for i, (t, g) in enumerate(named):
        if i not in used and len(seen.query(g, predicate="intersects")) == 0 and t.get("building") != "construction":
            add(g, {}, t)
    # Lauttis is modelled by hand on one outline.
    out, more = ([b for b in part if b.get("n") != "Lauttis" and not Point(b["p"][0]).buffer(0.5).within(Polygon(lauttis.PYLON).buffer(1))] for part in (out, more))
    out.append({"p": lauttis.MALL, "h": 27, "f": 8, "u": "work", "r": "flat", "y": 2016, "m": "brick", "n": "Lauttis"})
    out.append({"p": lauttis.PYLON, "h": 8, "f": 1, "u": "shed", "r": "flat", "y": 2016, "m": "metal", "n": "Lauttis sign"})
    out = [b for b in out if not any(Polygon(b["p"]).buffer(1).contains(Point(p)) for p in sights.PITS)]
    more = [b for b in more if not any(Polygon(b["p"]).buffer(1).contains(Point(p)) for p in sights.PITS)]
    for b in out:
        if any(Polygon(b["p"]).contains(Point(p)) for p in manor.SHAFTS):
            b["n"] = "Länsimetron pystykuilu"
        if Polygon(b["p"]).contains(Point(bjerges.INSIDE)):
            b["n"] = bjerges.NAME
    for b in out + more:
        for name, x, z in sights.NAMES:
            if Polygon(b["p"]).contains(Point(x, z)):
                b["n"] = name
        if b.get("n") == sights.TOWER_NAME:
            b["p"] = [[round(x, 2), round(z, 2)] for x, z in sights.FEET.exterior.coords[:-1]]
    return out + more, union([g.difference(sights.TOWER) for g in covered] + [lauttis.MALL_AREA, sights.FEET])


# ---- plants -----------------------------------------------------------------------
SPECIES = {"Pinus": "pine", "Picea": "spruce", "Abies": "spruce", "Larix": "spruce", "Betula": "birch"}
SIZE = {"0 - 10 cm": 5, "10 - 20 cm": 8, "20 - 30 cm": 11, "30 - 50 cm": 14, "50 - 70 cm": 17, "70 cm -": 20}


def plants(classes, buildings, hard):
    trees = []
    for p, g in load("Puurekisteri_piste"):
        if AREA.contains(g):
            genus = (p.get("suku") or "").capitalize()
            tall = SIZE.get(p.get("kokoluokka"), 9)
            if genus in ("Malus", "Sorbus", "Prunus", "Crataegus"):
                tall = min(tall, 7)
            trees.append((g.x, g.y, SPECIES.get(genus, "leaf"), tall * rng.uniform(0.9, 1.1)))
    known = STRtree([Point(t[0], t[1]) for t in trees])
    keep_off = STRtree(polys(hard) + polys(buildings.buffer(1.8)))

    def scatter(cls, gap, mix, tall):
        """Jittered grid, kept clear of paths, buildings and registered trees."""
        n = 0
        for p in polys(classes.get(cls, Polygon())):
            if p.area < gap * gap * 0.6:
                continue
            x0, z0, x1, z1 = p.bounds
            gx, gz = np.meshgrid(np.arange(x0, x1, gap), np.arange(z0, z1, gap))
            pts = np.column_stack([gx.ravel(), gz.ravel()]) + rng.uniform(0, gap, (gx.size, 2)) * 0.9
            shapely.prepare(p)
            pts = pts[shapely.contains_xy(p, pts)]
            if not len(pts):
                continue
            g = shapely.points(pts)
            bad = np.zeros(len(g), bool)
            bad[np.unique(keep_off.query(g, predicate="dwithin", distance=1.2)[0])] = True
            bad[np.unique(known.query(g, predicate="dwithin", distance=gap * 0.7)[0])] = True
            for x, z in pts[~bad]:
                trees.append((x, z, rng.choice(list(mix), p=list(mix.values())), rng.uniform(*tall)))
                n += 1
        return n

    print("  scattered: forest", scatter(FOREST, 6.5, {"pine": .38, "spruce": .14, "birch": .22, "leaf": .26}, (9, 18)),
          "yard", scatter(YARD, 17, {"pine": .25, "spruce": .1, "birch": .3, "leaf": .35}, (7, 15)),
          "meadow", scatter(MEADOW, 13, {"pine": .15, "birch": .35, "leaf": .5}, (4, 9)),
          "beds", scatter(PLANTS, 2.2, {"bush": 1.0}, (0.7, 1.5)))
    return [[round(float(x), 1), round(float(z), 1), s, round(float(t), 1)] for x, z, s, t in trees]


# ---- the shore ----------------------------------------------------------------------
def stony_shore(sea, wild, off):
    """Waves have washed the soil from between the stones: a strip of gravel of uneven width, and the waterline along it."""
    line = sea.boundary.intersection(AREA.buffer(-3)).intersection(wild.buffer(1.5)).difference(off)
    lines, beds = [], []
    for part in shapely.get_parts(shapely.line_merge(line)):
        if part.geom_type != "LineString" or part.length < 6:
            continue
        run = []
        for d in np.arange(0, part.length, 2.0):
            p = part.interpolate(d)
            s = math.sin(p.x * 0.043 + 1.3) + math.sin(p.y * 0.051 - p.x * 0.017) + 0.6 * math.sin(p.x * 0.13 + p.y * 0.11)
            if s > -0.9:
                run.append((round(p.x, 1), round(p.y, 1)))
                beds.append(p.buffer(1.0 + 1.1 * (s + 0.9) + 0.7 * math.sin(p.x * 0.7 + p.y * 0.9)))
            if (s <= -0.9 or d + 2 >= part.length) and run:
                if len(run) > 2:
                    lines.append(run)
                run = []
    return lines, union(beds).buffer(0.4).simplify(0.15)


# ---- roads as a graph ---------------------------------------------------------------
def graph(osm, decks, sea, buildings, bores):
    below = {w["id"] for b in bores for w in b.ways}

    def rideable(t):
        kind = t.get("highway")
        if kind in ("secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "cycleway", "track", "pedestrian"):
            return t.get("area") != "yes"
        if kind == "service":
            return t.get("service") not in ("parking_aisle", "drive-through") and t.get("access") not in ("no",)
        if kind == "path":
            return t.get("bicycle") != "no"
        return kind == "footway" and t.get("footway") not in ("sidewalk", "crossing") and t.get("bicycle") in ("yes", "designated", "permissive")

    ways = [w for w in osm.ways if rideable(w["t"]) and (w["t"].get("tunnel") in (None, "no") or w["id"] in below) and w["t"].get("indoor") != "yes"]
    ways = [w for w in ways if np.all(np.abs(w["pts"]) < HALF - 8)]
    # Slipways and harbour roads that run out over open water have nothing to ride on.
    ways = [w for w in ways if w["t"].get("bridge") not in (None, "no") or LineString(w["pts"]).intersection(sea).length < 1]
    uses = defaultdict(int)
    for w in ways:
        for k, n in enumerate(w["nodes"]):
            uses[n] += 1 if 0 < k < len(w["nodes"]) - 1 else 2
    on_deck = {id(w["pts"]): i for i, b in enumerate(decks) for w in b["ways"]}
    node_ids, nodes, edges = {}, [], []

    def node(n, p):
        if n not in node_ids:
            node_ids[n] = len(nodes)
            nodes.append([round(float(p[0]), 2), round(float(p[1]), 2)])
        return node_ids[n]

    for w in ways:
        start = 0
        t = w["t"]
        for k in range(1, len(w["nodes"])):
            if uses[w["nodes"][k]] > 1 or k == len(w["nodes"]) - 1:
                pts = w["line"][w["where"][start]:w["where"][k] + 1] if "line" in w else w["pts"][start:k + 1]
                edges.append({"a": node(w["nodes"][start], pts[0]), "b": node(w["nodes"][k], pts[-1]),
                              "p": [[round(float(v), 2) for v in q] for q in pts], "k": t["highway"], "w": round(way_width(t), 1),
                              **({"n": t["name"]} if t.get("name") else {}), **({"d": on_deck[id(w["pts"])]} if id(w["pts"]) in on_deck else {}), **({"t": 1} if w["id"] in below else {}),
                              **({"o": 1} if t.get("oneway") == "yes" and t["highway"] != "cycleway" else {})})
                start = k
    # Ways through a courtyard door or a parking hall: the buildings are solid here, so leave those out.
    shut = STRtree(buildings)
    def inside(e):
        line = LineString(e["p"])
        return "d" not in e and "t" not in e and sum(line.intersection(buildings[i]).length for i in shut.query(line, predicate="intersects")) > 1.5
    before = len(edges)
    edges = [e for e in edges if not inside(e)]
    print("  left out, inside buildings:", before - len(edges))
    # A drive that ends at a garage door ends a little before it, so that a rider can turn there.
    ends = defaultdict(int)
    for e in edges:
        ends[e["a"]] += 1
        ends[e["b"]] += 1
    for e in edges:
        for n, at in ((e["a"], 0), (e["b"], -1)):
            if ends[n] > 1 or "d" in e or "t" in e:
                continue
            line = LineString(e["p"] if at else e["p"][::-1])
            near = [buildings[i] for i in shut.query(line, predicate="dwithin", distance=1.4) if buildings[i].distance(Point(e["p"][at])) < 1.4]
            free = line.difference(union(near).buffer(1.4)) if near else line
            free = min(shapely.get_parts(free), key=lambda g: g.distance(Point(line.coords[0]))) if near and not free.is_empty else line
            if free is not line and free.length > 4 and free.distance(Point(line.coords[0])) < 0.05:
                p = [[round(float(v), 2) for v in q] for q in free.coords]
                e["p"], nodes[n] = p if at else p[::-1], p[-1]
    # Keep the main connected network, so the rider never starts on an island of path.
    adj = defaultdict(list)
    for i, e in enumerate(edges):
        adj[e["a"]].append(i)
        adj[e["b"]].append(i)
    comp, best = {}, []
    for s in range(len(nodes)):
        if s in comp:
            continue
        stack, group = [s], []
        comp[s] = s
        while stack:
            n = stack.pop()
            group.append(n)
            for i in adj[n]:
                for m in (edges[i]["a"], edges[i]["b"]):
                    if m not in comp:
                        comp[m] = s
                        stack.append(m)
        if len(group) > len(best):
            best = group
    ids = {n: i for i, n in enumerate(best)}
    edges = [{**e, "a": ids[e["a"]], "b": ids[e["b"]]} for e in edges if e["a"] in ids]
    return [nodes[n] for n in best], edges


T0 = time.time()


def say(*a):
    print(f"{time.time() - T0:5.1f}s", *a, flush=True)


def main():
    osm = Osm()
    sea = union([g for _, g in load("Merialue_kantakartasta")]).intersection(AREA)
    land = AREA.difference(sea)
    h, upper, stairs, survey = terrain(sea, osm)
    bores = underpass.bores(osm, survey)
    say("terrain", h.shape, round(float(h.max()), 1), "m; land km2", round(land.area / 1e6, 2))

    decks = bridges(osm, h)
    say("bridges", len(decks))
    deck_all = union([d["outline"] for d in decks])

    # Surfaces, low to high priority.
    low, green, street_green, hard, base_cars = [], [], [], [], []
    for t, g in osm.areas:
        c = osm_area_class(t)
        if c is not None and t.get("natural") not in ("coastline", "water"):
            low.append((c, g))
    low.sort(key=lambda e: (e[0] in HARD, -e[1].area))
    carriageway = []
    for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue"):
        c = ylre_class(p)
        if c is None:
            continue
        g = clean(g)
        if c == GRAVEL and p["alatyyppi"] == "Puistokäytävät" and p.get("yllapidon_taso_selite") == "Maisemaniitty":
            # Old stone-dust tracks across a meadow: grass has taken their sides back.
            green.append((MEADOW, g))
            g = clean(g.buffer(-1.05).buffer(0.1))
        if p["paatyyppi"] == "Ajorata" and p["alatyyppi"] != "Koroke":
            carriageway.append(g)
        (hard if c in HARD else street_green if p.get("aluetieto") == "Katu" else green).append((c, g))
    hard.sort(key=lambda e: e[0] == ROAD)
    paved = union([g for _, g in hard])
    near_paved = paved.buffer(2.5)
    solid = union([g for t, g in osm.areas if t.get("building") not in (None, "no")])
    still = {n for w in osm.ways if w["t"].get("bridge") not in (None, "no") or w["t"].get("tunnel") not in (None, "no") for n in w["nodes"]}
    drawn = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"]["highway"] != "steps" and w["t"].get("area") != "yes"]
    shapely.prepare(solid)
    curves.round_ways(drawn, lambda w: 10 if w["t"]["highway"] in CARS else 5, still, solid)
    ways = []
    for w in sorted(osm.ways, key=lambda w: w["t"].get("highway") in CARS):
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or (t.get("area") == "yes" and t["highway"] != "service") or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or t.get("indoor") == "yes":
            continue
        line, width, c = LineString(w.get("line", w["pts"])), way_width(t), way_class(t)
        for piece in shapely.get_parts(line.difference(paved)):
            if t["highway"] not in CARS:
                # A path drawn just beside the real pavement is that pavement. Only what leads away from it is new.
                beside = [q for q in shapely.get_parts(piece.intersection(near_paved)) if q.length > 25]
                piece = piece.difference(unary_union(beside).buffer(0.01)) if beside else piece
            for q in shapely.get_parts(piece):
                if q.length < 0.05:
                    continue
                # Reach in under the paving at both ends, so that no strip of grass is left between them.
                g = unary_union([q, line.intersection(q.buffer(min(2, width / 2)))]).buffer(width / 2, cap_style="round" if width < 9 else "flat")
                ways.append((c, g))
                if t["highway"] in CARS and c == ROAD:
                    base_cars.append(g)
    # Where strips meet, corners are rounded: wide ones for cars, small ones for people.
    apart = union([solid, deck_all.buffer(3)] + [b.cut.buffer(3) for b in bores])  # ways at different heights do not meet
    # The measured outlines are a few straight lines too. What a bend gives up goes to its neighbour.
    def beside(pieces, others):
        near = STRtree([g for _, g in others])
        return [(others[int(near.nearest(p.representative_point()))][0], p.buffer(0.01)) for p in pieces]
    cars_only = union(carriageway)
    with ProcessPoolExecutor(2) as pool:
        (wider, narrower), (more, less) = pool.map(curves.ease_outline, (cars_only, paved), (12, 6), (apart, apart))
    hard += beside(more, hard) + [(ROAD, p) for p in wider] + beside(narrower, [e for e in hard if e[0] != ROAD])
    bends = beside(less, street_green + green)
    carriageway = [cars_only.union(union(wider)).difference(union(narrower))]
    say("eased outlines", len(wider), len(narrower), len(more), len(less))
    measured = union([g for c, g in hard])
    cars, all_ways = union(carriageway + base_cars), union([g for _, g in ways] + [measured])
    with ProcessPoolExecutor(2) as pool:
        turns = [pool.submit(curves.corners, *job) for job in ((cars, 4.0, apart), (all_ways, 1.6, apart))]
        fresh, small = ([p for p in polys(union(t.result()).difference(measured)) if p.area > least] for t, least in zip(turns, (0.08, 0.12)))
    # Bare rock: the drawn areas say roughly where, the shape of the ground says exactly.
    drawn = union([g for c, g in low + green if c == ROCK and g.area > 60]).intersection(land)
    k = np.arange(2 * HALF) - HALF + 0.5
    px, pz = np.meshgrid(k, k)
    shapely.prepare(drawn)
    field = outcrops.bareness(survey, shapely.contains_xy(drawn, px, pz), shapely.contains_xy(land, px, pz))
    wild = union([drawn] + [g for c, g in low + green if c in (FOREST, MEADOW)])
    tended = union([g for c, g in green if c not in (FOREST, MEADOW, ROCK)] + [g for c, g in low if c in HARD | {SAND, LAWN, PLANTS} and g.area < 40000] + [solid.buffer(1.5)] + [s.EDGE.buffer(12) for s in SITES])
    bare = union(outcrops.outlines(field, -HALF + 0.5, -HALF + 0.5)).intersection(drawn.buffer(18)).intersection(wild).difference(tended)
    keep = [(ROCK, g) for c, g in low + green if c == ROCK and g.area <= 60]
    low, green = ([(FOREST if c == ROCK else c, g) for c, g in layer] for layer in (low, green))
    green += keep + [(ROCK, p) for p in polys(bare) if p.area > 1.5]
    say("bare rock m2", round(drawn.area), "->", round(bare.area))
    say("rounded corners", len(fresh), len(small))
    kinds = STRtree([g for _, g in ways])
    ways = [(ways[int(kinds.nearest(p.representative_point()))][0], p) for p in small] + ways + [(ROAD, p) for p in fresh]
    base_cars += fresh
    road = union(carriageway + base_cars)
    # A thin granite kerb where the measured carriageway ends.
    # Hairline gaps between measured pieces are closed first, or a kerb would run along them down the road.
    kerb = union(carriageway).buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre")
    mouths = [(int(way_class(b.ways[0]["t"])), b.rect(s0, s1, b.w / 2)) for b in bores for s0, s1 in ((-3.2, 0), (b.len, b.len + 3.2))]
    # Ways that merely touch it do not shave it thinner: the line is opened only where one goes well over it.
    crossing = union([g for _, g in ways + mouths]).buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre")
    kerb = kerb.boundary.difference(kerb.boundary.intersection(crossing.buffer(-0.17)).buffer(0.2))
    kerb = shapely.line_merge(kerb).buffer(0.13, cap_style="flat")
    # Where drives cross it, crumbs of kerb would be left lying on the asphalt.
    kerb = union([p for p in polys(kerb) if p.area > 0.8])
    say("surfaces", len(low), len(green), len(hard), "osm ways", len(ways))

    bldg, footprints = building_list(osm, land)
    say("buildings", len(bldg))
    solid_all = solid
    solid = [clean(Polygon(b["p"], b.get("i", []))) for b in bldg if b.get("lo", 0) < 2.5]
    nodes, edges = graph(osm, decks, sea, solid, bores)
    say("road graph", len(nodes), len(edges))
    on_ground = union([w for w in [road]]).difference(deck_all)
    paint = markings(osm, on_ground, deck_all)
    say("markings", len(paint))
    sandy = union([g for c, g in low + green if c == SAND])
    stony, strand = stony_shore(sea, wild, union([all_ways.buffer(3.5), solid_all.buffer(4), sandy.buffer(4), bare.buffer(0.5), deck_all.buffer(3)]))
    strand = strand.intersection(wild).difference(union([all_ways.buffer(1), bare]))
    say("stony shore m", round(sum(LineString(q).length for q in stony)), "m2", round(strand.intersection(land).area))
    layers = [(YARD, AREA)] + low + green + street_green + [(GRAVEL, p) for p in polys(strand)] + [(PAVER, g) for g in lauttis.PAVED] + ways + hard + bends + [(PAVER, g) for g in lauttis.SQUARE] + [(GRAVEL, manor.GARDEN), (PAVER, manor.SLABS)] + bjerges.GROUND + church.GROUND + sights.GROUND + mouths + [(KERB, g) for g in polys(kerb)] + [(PAINT, p) for p in paint]
    geoms = np.array([g for _, g in layers], dtype=object)
    tree = STRtree(geoms)
    covers = union([b.cover for b in bores])
    jobs = []
    for x0 in range(-HALF, HALF, TILE):
        for z0 in range(-HALF, HALF, TILE):
            b = box(x0, z0, x0 + TILE, z0 + TILE)
            if not land.intersects(b):
                continue
            ids = sorted(tree.query(b, predicate="intersects"))
            jobs.append((x0, z0, [(layers[i][0], shapely.clip_by_rect(clean(geoms[i]), x0, z0, x0 + TILE, z0 + TILE)) for i in ids], land.intersection(b), [UPPER, covers]))
    with ProcessPoolExecutor() as pool:
        tiles = [t for t in pool.map(tile_mesh, jobs, chunksize=2) if t[2]]

    blob = bytearray()
    rows = []
    total = 0
    for x0, z0, meshes, _, _ in tiles:
        groups = []
        for (cls, up), tris in sorted(meshes.items()):
            v, idx = pack(tris, x0, z0, TILE)
            big = len(v) > 65535
            groups.append([cls, len(v), len(idx), len(blob), int(big), up])
            blob += v.tobytes() + idx.astype(np.uint32 if big else np.uint16).tobytes()
            blob += b"\0" * (-len(blob) % 4)
            total += len(idx) // 3
        rows.append([x0, z0, groups])
    say("ground triangles", total, "tiles", len(rows))

    # Whole-map class polygons, for scattering plants.
    classes = {c: MultiPolygon([p for t in tiles if c in t[3] for p in polys(t[3][c])]) for c in PLANTED}
    hard_all = union([g for c, g in hard] + [g for _, g in ways] + [deck_all])
    trees = plants(classes, footprints, hard_all)
    # The register and the road lines disagree by a metre here and there: nobody rides through a trunk.
    lines = STRtree([LineString(e["p"]) for e in edges])
    trees = [t for t in trees if t[2] == "bush" or not len(lines.query(Point(t[0], t[1]), predicate="dwithin", distance=0.9))]
    trees = [t for t in trees if all(math.hypot(t[0] - x, t[1] - z) > 2 for x, z in lauttis.PLANTERS)]
    trees += [[x, z, "pine", 2.6] for x, z in lauttis.PLANTERS]
    trees += [[*t] for t in manor.TREES if all(u[2] == "bush" or math.hypot(u[0] - t[0], u[1] - t[1]) > 3 for u in trees)]
    trees = [t for t in trees if not bjerges.PLOT.contains(Point(t[0], t[1]))] + [[*t] for t in bjerges.TREES]
    trees = [t for t in trees if all(math.hypot(t[0] - x, t[1] - z) > r + (0 if t[2] == "bush" else 0.6) for x, z, r in sights.CLEAR + church.CLEAR)] + [[*t] for t in sights.TREES]
    shaped = union([b.rect(-underpass.REACH, b.len + underpass.REACH, b.w / 2 + 1.2) for b in bores])
    trees = [t for t in trees if not shaped.contains(Point(t[0], t[1]))]
    say("trees and bushes", len(trees))

    surface = np.full((2 * HALF, 2 * HALF), WATER, np.uint8)
    for x0, z0, _, _, grid in tiles:
        surface[z0 + HALF:z0 + HALF + TILE, x0 + HALF:x0 + HALF + TILE] = grid
    for p in polys(footprints):
        x0, z0, x1, z1 = (int(math.floor(v)) for v in p.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        hit = shapely.contains_xy(p, px, pz)
        rows_, cols_ = np.nonzero(hit)
        ok = (rows_ + z0 + HALF < 2 * HALF) & (cols_ + x0 + HALF < 2 * HALF) & (rows_ + z0 + HALF >= 0) & (cols_ + x0 + HALF >= 0)
        cell = (rows_[ok] + z0 + HALF, cols_[ok] + x0 + HALF)
        surface[cell] = np.where(surface[cell] == WATER, WATER, surface[cell] | SOLID)

    # Square metres that keep to the coarse grid.
    shapely.prepare(strand)
    stay = (np.isin(surface, list(HARD)) & ~((surface == GRAVEL) & shapely.contains_xy(strand, *np.meshgrid(*[np.arange(2 * HALF) - HALF + 0.5] * 2)))) | (surface >= SOLID)
    paved_ = np.isin(surface, list(HARD))
    for p in FINE:  # paved, but beside a high wall that the coarse grid would smear over the lane
        x0, z0, x1, z1 = (int(math.floor(v)) for v in p.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
        stay[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF] &= ~shapely.contains_xy(p, px, pz)
    for g in [s.EDGE.buffer(16) for s in SITES] + [deck_all.buffer(2)]:
        for p in polys(g):
            x0, z0, x1, z1 = (int(math.floor(v)) for v in p.intersection(AREA).bounds)
            px, pz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
            on = shapely.contains_xy(p, px, pz)
            stay[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF] |= on
            paved_[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF] &= ~on
    cells, blocks, cuts = fine_heights(survey, h, stay, bores, surface == WATER, paved_)
    say("cells with fine heights", len(cells))
    under = []
    for b, (ya, yb, top, over) in zip(bores, cuts):
        strips = b.strips([(int(way_class(w["t"])), way_width(w["t"])) for w in b.ways])
        under.append({"a": [*np.round(b.at(0), 2), round(ya, 2)], "b": [*np.round(b.at(b.len), 2), round(yb, 2)], "w": b.w, "c": round(top, 2), "s": strips, "h": sorted(over.items())})

    heights = np.round((h + 5) * 500).astype(np.uint16)  # 2 mm steps from -5 m

    deck_out = []
    for d in decks:
        inside = [(PATH, d["outline"])]
        # Main roads: one carriageway with a line along each side, and a kerb between it and the paths.
        main = [LineString(w["pts"]).buffer(way_width(w["t"]) / 2, cap_style="flat") for w in d["ways"] if w["t"]["highway"] == "secondary"]
        lined, carriageway = [], []
        if main:
            whole = union(main).buffer(1.2, join_style="mitre").buffer(-1.05, join_style="mitre")
            ends = LineString([p[:2] for p in d["profile"]]).buffer(60, cap_style="flat").buffer(-0.6)
            carriageway = [(KERB, whole.buffer(0.3, join_style="mitre").intersection(ends)), (ROAD, whole)]
            lined = [(PAINT, g.buffer(-0.12, join_style="mitre").boundary.buffer(0.06).intersection(ends)) for g in main]
        for w in sorted(d["ways"], key=lambda w: (w["t"]["highway"] in CARS)):
            if w["t"]["highway"] in CARS:
                inside += carriageway  # over the paths, under the lanes
                carriageway = []
            line = LineString(w["pts"])
            c = np.array(line.coords)
            ext = LineString(np.vstack([c[0] + (c[0] - c[1]) / np.linalg.norm(c[0] - c[1]) * 6, c, c[-1] + (c[-1] - c[-2]) / np.linalg.norm(c[-1] - c[-2]) * 6]))
            inside.append((way_class(w["t"]), ext.buffer(way_width(w["t"]) / 2, cap_style="flat")))
            lanes = int(num(w["t"].get("lanes")))
            for k in range(1, lanes):
                off = way_width(w["t"]) * (k / lanes - 0.5)
                side = ext.parallel_offset(abs(off), "left" if off > 0 else "right") if abs(off) > 0.01 else ext
                inside += [(PAINT, substring(side, s, s + 3).buffer(0.06, cap_style="flat"))
                           for side in shapely.get_parts(side) for s in np.arange(4, side.length - 3, 12)]
        inside += lined
        # Cut across the axis every few metres, so the deck can follow its profile.
        meshes = {}
        for cls, g in layered(inside, d["outline"]).items():
            ax = np.array([p[:2] for p in d["profile"]])
            cuts = []
            for i in range(1, len(ax) - 1):
                v = ax[i + 1] - ax[i - 1]
                v = v / np.linalg.norm(v)
                nrm = np.array([-v[1], v[0]]) * 40
                cuts.append(LineString([ax[i] - nrm, ax[i] + nrm]))
            pieces = [g]
            if cuts:
                lines = unary_union([gg.boundary for gg in polys(g)] + [c.intersection(g) for c in cuts])
                pieces = [q for q in polygonize(lines) if g.contains(q.representative_point())]
            tri = [triangulate(q) for p in pieces for q in polys(p) if q.area > 0.005]
            if tri:
                meshes[str(cls)] = np.round(oriented(np.concatenate(tri)), 2).reshape(-1).tolist()
        deck_out.append({"o": [[round(float(v), 2) for v in p] for p in np.array(d["outline"].exterior.coords)[:-1]], "p": d["profile"], "m": meshes,
                         "big": int(any(w["t"]["highway"] in CARS for w in d["ways"]))})

    def ring(p):
        return [[round(float(v), 2) for v in q] for q in np.array(p.simplify(0.1).exterior.coords)[:-1]]

    # Piers: city register first, then OSM ones it lacks.
    piers = [clean(g) for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue") if p["alatyyppi"] == "Laiturit, aallonmurtajat"]
    closed = {id(g) for _, g in osm.areas}
    for w in osm.ways:
        if w["t"].get("man_made") == "pier":
            shut = w["nodes"][0] == w["nodes"][-1] and len(w["pts"]) > 3
            piers.append(clean(Polygon(w["pts"])) if shut else LineString(w["pts"]).buffer(num(w["t"].get("width"), 2.0) / 2, cap_style="flat"))
    piers = [p for p in polys(union(piers).difference(land)) if p.area > 2]

    lamps, benches, bins, shelters = [], [], [], []
    for layer in ("YLRE_Katuosat_piste", "YLRE_Viherosat_piste"):
        for p, g in load(layer):
            target = {"Valaisimet": lamps, "Kiintopenkki": benches, "Jäteastiat": bins, "Pysäkkikatos": shelters}.get(p["alatyyppi"])
            if target is not None and AREA.contains(g) and not ("riippuva" in (p.get("materiaali") or "")):
                target.append(g)
    have = STRtree(lamps)
    lamps += [p for t, p in osm.nodes if t.get("highway") == "street_lamp" and AREA.contains(p) and not len(have.query(p, predicate="dwithin", distance=5))]
    road_tree = STRtree([LineString(e["p"]) for e in edges])
    lines = [LineString(e["p"]) for e in edges]

    def facing(p):
        """Direction from p to the nearest road or path, so lamps and shelters face it."""
        q = lines[road_tree.nearest(p)]
        n = q.interpolate(q.project(p))
        return [round(p.x, 1), round(p.y, 1), round(math.atan2(n.x - p.x, n.y - p.y), 2)]

    def gates(line):
        """Openings where a road or path crosses a fence or wall."""
        found = [edges[k] for k in road_tree.query(line, predicate="crosses") if not edges[k].get("t")]
        return union([p.buffer(e["w"] / 2 + 0.35) for e in found for p in shapely.get_parts(line.intersection(LineString(e["p"])))])

    barriers = [{"k": "hedge", "p": [list(p) for p in line], "h": h} for line, h in manor.HEDGES] + [{"k": "rail", "p": [list(p) for p in church.RAIL]}]
    for w in osm.ways:
        kind = w["t"].get("barrier")
        kind = {"retaining_wall": "wall", "guard_rail": "rail", "handrail": "rail"}.get(kind, kind)
        if kind in ("fence", "hedge", "wall", "rail") and np.all(np.abs(w["pts"]) < HALF) and not LineString(w["pts"]).within(MAPPED_WALLS):
            for piece in lines_of(LineString(w["pts"]).difference(shaped).difference(gates(LineString(w["pts"])))):
                barriers.append({"k": kind, "p": np.round(np.array(piece.coords), 2).tolist(), **({"h": num(w["t"]["height"])} if num(w["t"].get("height")) else {})})

    stacks = []
    for t, g in osm.areas:
        if t.get("man_made") in ("chimney", "storage_tank", "tower") and AREA.contains(g):
            tall = num(t.get("height")) or {"chimney": 40, "storage_tank": 14, "tower": 12}[t["man_made"]]
            stacks.append([round(g.centroid.x, 1), round(g.centroid.y, 1), round(math.sqrt(g.area / math.pi), 1), tall, t["man_made"]])

    # Cycle paths on a bridge keep a metre and a half further from the lanes than they are drawn, clear of the kerb.
    for e in edges:
        if "d" not in e or e["k"] != "cycleway" or len(e["p"]) != 2:
            continue
        a, b = np.array(e["p"][0], float), np.array(e["p"][1], float)
        lanes = [LineString(o["p"]) for o in edges if o.get("d") == e["d"] and o["k"] == "secondary"]
        length, mid = np.linalg.norm(b - a), (a + b) / 2
        if not lanes or length < 40:
            continue
        lane = min(lanes, key=lambda g: g.distance(Point(mid)))
        near = lane.interpolate(lane.project(Point(mid)))
        out = mid - np.array([near.x, near.y])
        if 0.5 < np.linalg.norm(out) < 6:
            along, move = (b - a) / length, out / np.linalg.norm(out) * 1.5
            e["p"] = [e["p"][0], *[[round(float(v), 2) for v in p] for p in (a + along * 12 + move, b - along * 12 + move)], e["p"][1]]

    degree = defaultdict(int)
    for e in edges:
        degree[e["a"]] += 1
        degree[e["b"]] += 1
    aisles = [LineString(w["pts"]) for w in osm.ways if w["t"].get("service") == "parking_aisle" and not w["t"].get("tunnel") and not num(w["t"].get("layer")) and np.all(np.abs(w["pts"]) < HALF - 10)]
    parked = car_parks.parked(aisles, edges, degree, surface, HALF, trees, [(p.x, p.y) for p in lamps + bins + benches + shelters] + [c[:2] for c in sights.CLEAR], [LineString(b["p"]) for b in barriers], [b["p"] + b["p"][:1] for b in bldg])
    say("parked cars", len(parked))

    places = [{"n": t["name"], "x": round(p.x, 1), "z": round(p.y, 1), "k": t.get("place") or t.get("natural") or t.get("railway") or t.get("highway") or t.get("shop") or t.get("amenity") or ""}
              for t, p in osm.nodes if t.get("name") and AREA.contains(p) and (t.get("place") or t.get("natural") or t.get("railway") in ("station", "tram_stop"))]

    shore = [ring_ for p in polys(land) for ring_ in [p.exterior, *p.interiors]]
    shore = [np.round(np.array(r.simplify(0.15).coords), 2).tolist() for r in shore if r.length > 8]
    world = {
        "half": HALF, "grid": GRID, "tile": TILE, "tiles": rows, "origin": [E0, N0],
        "buildings": bldg, "bridges": deck_out, "nodes": nodes, "edges": edges, "trees": trees,
        "piers": [ring(p) for p in piers], "lamps": [facing(p) for p in lamps], "benches": [facing(p) for p in benches],
        "bins": [[round(p.x, 1), round(p.y, 1)] for p in bins], "shelters": [facing(p) for p in shelters],
        "cars": parked, "barriers": barriers, "stacks": stacks, "places": places, "shore": shore, "stony": stony,
        "upper": {"o": [s.UPPER.exterior.coords[:-1] for s in SITES], "h": sorted(upper.items())}, "stairs": stairs, "under": under, "block": lauttis.BLOCK + manor.BLOCK + bjerges.BLOCK + church.BLOCK,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ground.bin.gz").write_bytes(gzip.compress(struct.pack("<II", *heights.shape) + heights.tobytes() + b"\0" * (-heights.nbytes % 4) + surface.tobytes() + struct.pack("<I", len(cells)) + cells.tobytes() + blocks.astype("<i2").tobytes() + bytes(blob), 9))
    (OUT / "world.json.gz").write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False, default=float).encode(), 9))
    for p in sorted(OUT.iterdir()):
        say(p.name, p.stat().st_size // 1024, "kB")


if __name__ == "__main__":
    main()
