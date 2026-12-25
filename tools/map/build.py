"""Turn the cached open data into the game's map files in public/map.

    uv run tools/map/build.py

ground.bin.gz  terrain heights and a 1 m surface grid, plus a flat (x, z) triangle mesh per tile and surface class.
               The mesh is cut along the terrain grid, so the game can drape it exactly.
world.json.gz  buildings, bridges, roads, trees, furniture, names.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "contourpy", "shapely>=2.1", "pyproj", "tifffile", "pillow"]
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
import cars as car_parks
import facades
import far
import lanes as driving
import outcrops
import plots
import sports
import steps
import underpass
import walls
import woods
import yards
from area import CACHE, E0, GRID, HALF, HOME, ID, KNOWN, N0, OUT, SURVEYED, TILE
from hand import SITES, bjerges, brook, cafe, church, given, lauttis, manor, sights

# Surface classes; the same numbers are used in src/world/surfaces.ts.
YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, KERB, YARD_ASPHALT, REED, WOOD, PAINT, RUBBER = range(18)
HARD = {ROAD, PATH, COBBLE, PAVER, GRAVEL, KERB, YARD_ASPHALT, WOOD, PAINT, RUBBER}
WATER, SOLID = 255, 128  # surface grid: open water; flag for building footprints
PLANTED = (FOREST, YARD, MEADOW, PLANTS)  # surfaces that get trees or bushes
SQUARE = box(-HALF, -HALF, HALF, HALF)
AREA = Polygon(KNOWN) if KNOWN else SQUARE  # what is drawn in full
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
    try:
        return unary_union(gs) if gs else Polygon()
    except shapely.GEOSException:  # edges that all but coincide: on a grid of a tenth of a millimetre they do
        return shapely.union_all([shapely.set_precision(g, 1e-4) for g in gs], grid_size=1e-4)


# ---- OpenStreetMap -------------------------------------------------------------
# Ways drawn beside their real place, by the aerial picture of 2026: points before the last two, and the width.
REDRAWN = {529191398: ([(-666.8, -477), (-671.4, -460), (-675, -445), (-678.4, -430), (-681.9, -415)], 3)}  # alley above the retaining wall at Lauttasaarenmäki
if not HOME:
    REDRAWN = given("REDRAWN") or {}

# Streets drawn on the pavement beside them: how far to move the line, metres, and what share of that at its first and last point.
MOVED = {8598281: (-0.46, -2.45, 0.5, 1), 23079506: (-0.5, -2.15, 1, 0.85), 411777888: (-0.35, -1.6, 1, 0.4)}  # Kaakkurikuja, Viklakuja
if not HOME:
    MOVED = given("MOVED") or {}


WIDTHS = given("WIDTHS") or {}  # metres, of ways that are neither tagged nor what their kind would make them


def round_decks(pts, nodes, name, t):
    """A path mapped across a terrace that was built later goes round it."""
    keep = unary_union([Polygon(f["o"]) for f in cafe.FLOORS + given("FLOORS")] + [Polygon(cafe.OUTLINE)]).buffer(1.5)
    if t.get("highway") is None or len(pts) < 2 or not LineString(pts).intersects(keep):
        return pts, nodes
    keep = next(g for g in getattr(keep, "geoms", [keep]) if g.intersects(LineString(pts)))
    out, ids = [], []
    for k, p in enumerate(pts):
        n = max(1, math.ceil(math.dist(p, pts[k + 1]))) if k + 1 < len(pts) else 1
        for i in range(n):
            q = Point(p) if i == 0 else Point(np.asarray(p) + (np.asarray(pts[k + 1]) - p) * i / n)
            inside = keep.contains(q)
            if i and not inside:
                continue
            if inside:
                q = keep.exterior.interpolate(keep.exterior.project(q))
            out.append((q.x, q.y))
            ids.append(nodes[k] if i == 0 else -name * 10 - 1000 * k - i)
    return np.array(out), ids


def within_known(pts, nodes, name):
    """A way cut off where the survey ends. Closed ones are kept whole if any of them is inside: outlines are cut later."""
    inside = [k for k, p in enumerate(pts) if AREA.contains(Point(p))]
    if len(inside) == len(pts) or not SQUARE.intersects(LineString(pts)):
        return pts, nodes
    if not inside:
        return None, None
    if nodes[0] == nodes[-1]:
        return pts, nodes
    a, b = inside[0], inside[-1]
    out, ids = [tuple(p) for p in pts[a:b + 1]], list(nodes[a:b + 1])
    for at, to, end in ((a, a - 1, 0), (b, b + 1, 1)):
        if 0 <= to < len(pts) and SQUARE.contains(Point(pts[to])):
            cut = LineString([pts[at], pts[to]]).intersection(AREA.buffer(-1))
            if cut.is_empty or cut.length < 0.5:
                continue
            p = max(cut.coords, key=lambda q: math.dist(q, pts[at]))
            out.insert(len(out) * end, tuple(np.round(p, 2)))
            ids.insert(len(ids) * end, -name * 10 - 9 - end)
        elif 0 <= to < len(pts):
            out.insert(len(out) * end, tuple(pts[to]))
            ids.insert(len(ids) * end, nodes[to])
    return (np.array(out), ids) if len(out) > 1 else (None, None)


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
                if e["id"] in WIDTHS:
                    t = {**t, "width": str(WIDTHS[e["id"]])}
                pts, nodes = round_decks(pts, nodes, e["id"], t)
                if KNOWN:
                    pts, nodes = within_known(pts, nodes, e["id"])
                    if pts is None:
                        continue
                self.ways.append({"id": e["id"], "t": t, "pts": pts, "nodes": nodes})
                if e["nodes"][0] == e["nodes"][-1] and nodes[0] == nodes[-1] and len(pts) > 3:
                    g = clean(Polygon(pts))
                    g = g.intersection(AREA) if KNOWN and g.intersects(SQUARE) else g
                    if not g.is_empty:
                        self.areas.append((t, g))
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
                        self.areas.append((t, g if not KNOWN or not g.intersects(SQUARE) else g.intersection(AREA)))
        # What joins a moved street comes along.
        step = {}
        for w in self.ways:
            if w["id"] in MOVED:
                dx, dz, first, last = MOVED[w["id"]]
                for k, n in enumerate(w["nodes"]):
                    share = first if k == 0 else last if k == len(w["nodes"]) - 1 else 1
                    step.setdefault(n, (dx * share, dz * share))
        for w in self.ways:
            for k, n in enumerate(w["nodes"]):
                if n in step and w["t"].get("highway"):
                    w["pts"][k] = np.round(w["pts"][k] + step[n], 2)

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

# What a court is made of where nobody has said.
COURT = {"soccer": LAWN, "padel": LAWN, "basketball": YARD_ASPHALT, "tennis": YARD_ASPHALT, "skateboard": YARD_ASPHALT, "beachvolleyball": SAND, "fitness": RUBBER, "parkour": RUBBER, "panna": RUBBER}


def osm_area_class(t):
    if t.get("natural") in NATURAL:
        return NATURAL[t["natural"]]
    if t.get("landuse") in LANDUSE:
        return LANDUSE[t["landuse"]]
    if t.get("leisure") in ("park", "garden"):
        return LAWN
    if t.get("leisure") == "playground":
        return SAND
    if sports.is_track(t):
        return {"asphalt": YARD_ASPHALT, "gravel": GRAVEL, "fine_gravel": GRAVEL, "compacted": GRAVEL, "dirt": GRAVEL, "ground": GRAVEL, "sand": SAND, "grass": LAWN}.get(t.get("surface"), RUBBER)
    if t.get("leisure") == "pitch":
        return {"grass": LAWN, "asphalt": YARD_ASPHALT, "sand": SAND, "tartan": RUBBER, "artificial_turf": RUBBER}.get(t.get("surface"), COURT.get(yards.kind(t), GRAVEL))
    if t.get("highway") in ("pedestrian", "footway", "service") and t.get("area") == "yes":
        return way_class(t)
    if t.get("amenity") == "parking":
        return ROAD
    return None


# ---- terrain -----------------------------------------------------------------------
MAPPED_WALLS = lauttis.MAPPED_WALLS.union(manor.MAPPED_WALLS).union(bjerges.MAPPED_WALLS).union(church.MAPPED_WALLS).union(sights.TOWER).union(sights.MAPPED_WALLS)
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
NEAR = 0.08  # metres the coarse grid may be off before a cell gets heights every metre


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


def open_ends(dem, osm):
    """The survey takes the ends of a bridge for ground until the water begins. Under those that start on open shore, draw the ground on from both sides of the bridge."""
    for w in osm.ways:
        if w["id"] not in OPEN:
            continue
        line, half = LineString(w["pts"]), OPEN[w["id"]]
        hole, sides = substring(line, 1.0, line.length - 1.0).buffer(half, cap_style="flat"), line.buffer(half + 2.5, cap_style="flat").difference(line.buffer(half + 0.5, cap_style="flat"))
        x0, z0, x1, z1 = (int(math.floor(v)) for v in line.buffer(half + 4).bounds)
        x0, z0, x1, z1 = max(x0, -HALF), max(z0, -HALF), min(x1, HALF - 1), min(z1, HALF - 1)
        gx, gz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
        a = dem[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF]
        inside, known = shapely.contains_xy(hole, gx, gz), shapely.contains_xy(sides, gx, gz)
        zi, xi = np.nonzero(inside)
        zk, xk = np.nonzero(known)
        d = (zi[:, None] - zk) ** 2 + (xi[:, None] - xk) ** 2 + 0.5
        a[inside] = np.minimum(a[inside], (a[known] / d ** 1.5).sum(1) / (1 / d ** 1.5).sum(1))


def made_good(dem):
    """Ground that was dug up when the survey was flown, drawn from the heights round it, and room for the giant's kettle."""
    for ring, known in sights.DUG:
        g = Polygon(ring)
        if known is None:  # something was built there before the survey: the ground on both sides of it goes on beneath
            rim = g.buffer(0.4).exterior
            known = [(q.x, q.y, float(ndimage.map_coordinates(dem, [[q.y + HALF - 0.5], [q.x + HALF - 0.5]], order=1)[0])) for q in (rim.interpolate(d) for d in np.arange(0, rim.length, 1.0))]
        x0, z0, x1, z1 = (int(math.floor(v)) for v in g.bounds)
        gx, gz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        a, k = dem[z0 + HALF:z1 + HALF + 1, x0 + HALF:x1 + HALF + 1], np.array(known)
        far = np.where(shapely.contains_xy(g, gx, gz), shapely.distance(g.exterior, shapely.points(gx, gz)), 0)
        d = (gx[..., None] - k[:, 0]) ** 2 + (gz[..., None] - k[:, 1]) ** 2 + 4.0
        a += ((k[:, 2] / d).sum(-1) / (1 / d).sum(-1) - a) * np.clip(far / 1.5, 0, 1)
    # Open treads need room beneath: up to a third of a metre under those of the flights that stand on posts.
    for s in sights.FLIGHTS if HOME else []:
        (ax, az, ya), (bx, bz, yb), l = s["a"], s["b"], math.dist(s["a"][:2], s["b"][:2])
        ux, uz, r = (bx - ax) / l, (bz - az) / l, s["w"] / 2 + 1.4
        x0, x1, z0, z1 = (int(math.floor(v)) for v in (min(ax, bx) - r, max(ax, bx) + r, min(az, bz) - r, max(az, bz) + r))
        gx, gz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        t, o = (gx - ax) * ux + (gz - az) * uz, np.abs((gz - az) * ux - (gx - ax) * uz)
        top = ya + (yb - ya) * np.clip(t / l, 0, 1) - np.clip(0.04 + t * 0.15, 0.04, 0.34) + np.clip(o - s["w"] / 2 - 0.3, 0, None) * 0.6
        a = dem[z0 + HALF:z1 + HALF + 1, x0 + HALF:x1 + HALF + 1]
        a[:] = np.where((o < r) & (t > -0.5) & (t < l + 1), np.minimum(a, top), a)
    if not sights.KETTLE:
        return
    # The rock is even round the kettle, and lower under the drawn hole.
    x, z = (int(math.floor(v)) + HALF for v in sights.KETTLE)
    a, (gz, gx) = dem[z - 6:z + 7, x - 6:x + 7], np.mgrid[-6:7, -6:7]
    far = np.hypot(gx, gz)
    ring = (far > 3) & (far < 6.5)
    plane = np.linalg.lstsq(np.column_stack([gx[ring], gz[ring], np.ones(ring.sum())]), a[ring], rcond=None)[0]
    a += (plane[0] * gx + plane[1] * gz + plane[2] - a) * np.clip((6 - far) / 2, 0, 1) - 3.6 * (far < 0.5)


def terrain(sea, osm):
    n = 2 * HALF
    dem = np.zeros((n, n), np.float32)
    for p in (CACHE / "dem").glob("*.tif"):
        e, nn = map(int, p.stem.split("_"))
        col, row = e - (E0 - HALF), (N0 + HALF) - (nn + 800)
        dem[row:row + 800, col:col + 800] = tifffile.imread(p)
    if (dem < -50).any():  # the city's survey ends at its border
        k = np.arange(n) - HALF + 0.5
        shore = ndimage.distance_transform_edt(~shapely.contains_xy(sea, *np.meshgrid(k, k)))
        unknown = dem < -50
        inland = ~unknown & (dem > 0.3)
        last = dem[tuple(ndimage.distance_transform_edt(~inland, return_distances=False, return_indices=True))]
        dem = np.where(unknown, np.minimum(ndimage.gaussian_filter(last, 6), 0.3 + 0.16 * shore), dem).astype(np.float32)
        for line, half in given("BANKS") or []:  # roads whose height beyond the survey is known from elsewhere
            path = LineString([p[:2] for p in line])
            x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in path.buffer(half + 12).bounds)
            x0, z0, x1, z1 = max(x0, 0), max(z0, 0), min(x1, n), min(z1, n)
            at = shapely.points(*np.meshgrid(k[x0:x1], k[z0:z1]))
            along = [0, *np.cumsum([math.dist(a[:2], b[:2]) for a, b in zip(line, line[1:])])]
            bank = np.interp(shapely.line_locate_point(path, at), along, [p[2] for p in line]) - np.clip(shapely.distance(path, at) - half, 0, None) / 1.7
            part = dem[z0:z1, x0:x1]
            part[:] = np.where(unknown[z0:z1, x0:x1], np.maximum(part, bank), part)
    flown = dem.copy()  # with the bridges in it
    without_bridges(dem, osm)
    open_ends(dem, osm)
    made_good(dem)
    levels = [(site, *split_level(dem, site)) for site in SITES]
    xs = np.arange(n) - HALF + 0.5
    shapely.prepare(sea)
    gx, gz = np.meshgrid(xs, xs)
    wet = shapely.contains_xy(sea, gx, gz)
    # Carry shore heights out over the sea, so quays stay level right to their edge.
    near = ndimage.distance_transform_edt(wet, return_distances=False, return_indices=True)
    dem = np.maximum(dem[tuple(near)], 0.25)
    raw, survey, dem = dem, ndimage.gaussian_filter(dem, 0.55), ndimage.gaussian_filter(dem, 1.6)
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
    stairs += [{"a": [*a, round(on(*a) + 0.05, 2)], "b": [*b, round(on(*b) + 0.08, 2)], "w": w, "n": n} for a, b, w, n in bjerges.STAIRS + given("STAIRS")]
    if HOME:
        a, b, w = bjerges.TERRACE
        stairs.append({"a": [*a, 24.05], "b": [*b, 24.05], "w": w, "n": 1})
    stairs += church.STAIRS + (sights.FLIGHTS if HOME else [])
    return h, upper, stairs, survey, raw, flown


def cells_of(h, i, j):
    return height_at(h, i.astype(np.float32) - HALF, j.astype(np.float32) - HALF).astype(np.float32)


def tidied(raw, surface, edges):
    """The survey without what is not the shape of the ground: shafts, light wells and trenches, heaps on asphalt from works that were going on, ends of bridge banks."""
    solid = surface >= SOLID
    ring = np.ones((3, 3), bool)
    disc = np.hypot(*np.mgrid[-4:5, -4:5]) < 4.6
    ends = np.zeros(raw.shape, bool)
    for e in edges:
        if e["k"] == "service":
            for x, z in (e["p"][0], e["p"][-1]):
                ends[int(z) + HALF - 3:int(z) + HALF + 4, int(x) + HALF - 3:int(x) + HALF + 4] = True
    hard = np.isin(surface, [ROAD, PATH, COBBLE, PAVER, KERB, YARD_ASPHALT, PAINT])
    street = np.isin(surface, [ROAD, KERB, YARD_ASPHALT, PAINT, PATH, COBBLE])
    out = raw.copy()
    for sign in (1, -1):
        r = sign * out
        # Beside a house the ground goes on as high as it is there.
        r = np.where(solid, ndimage.maximum_filter(np.where(solid, -99, r), 5), r)
        full = ndimage.grey_closing(r, footprint=disc)
        for _ in range(60):  # let it run out wherever there is a way down
            less = np.maximum(r, ndimage.minimum_filter(full, footprint=ring))
            if np.abs(less - full).max() < 0.01:
                break
            full = less
        gap = np.where(solid | (surface == WATER), 0, full - r)
        many, n = ndimage.label(gap > 0.12, ring)
        ids = np.arange(1, n + 1)
        area, deep = ndimage.sum_labels(np.ones_like(gap), many, ids), ndimage.maximum(gap, many, ids)
        share = lambda m: ndimage.sum_labels(m.astype(float), many, ids) / area
        rock = share(ndimage.binary_dilation(surface == ROCK, iterations=2))
        if sign > 0:
            ok = (deep > 0.55) & (area < np.where(share(hard) > 0.5, 90, 45)) & (rock < 0.1) & (ndimage.maximum(ends, many, ids) == 0)
        else:
            ok = (deep > 0.3) & (area < 90) & (share(street) > 0.6) & (rock < 0.1)
        ok &= ndimage.sum_labels(np.isin(surface, [FOREST, MEADOW]).astype(float), many, ids) < 0.5 * area
        out += sign * np.where(np.append(False, ok)[many], gap, 0).astype(out.dtype)
        say("shafts filled" if sign > 0 else "heaps taken off paving", int(ok.sum()), "m2", int(area[ok].sum()))
    return out


# Change of slope within 10 m that a way may have before it is evened out; about what the steepest real crests on the island have.
BEND = {"cycleway": 0.12, "service": 0.2, "track": 0.25, "footway": 0.25, "path": 0.35, "pedestrian": 0.2}


def rideable(H, edges, cuts, keep):
    """Take steps out of the ground along the middle of roads and paths: where a line crosses the edge of a ramp or a wall, it becomes a short slope. Not where `keep` is set."""
    meet = defaultdict(int)
    for e in edges:
        meet[e["a"]] += 1
        meet[e["b"]] += 1
    for e in edges:
        if e["k"] == "steps" or "d" in e or e.get("t"):
            continue
        line = LineString(e["p"])
        n = int(line.length / 0.5)
        if n < 8:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, n + 1)))
        y = ndimage.map_coordinates(H, [p[:, 1] + HALF, p[:, 0] + HALF], order=1, mode="nearest").astype(float)
        steep = np.abs(np.diff(y)) / (line.length / n)
        most = 0.36 if e["k"] in CARS else 0.6  # paths over rock may be steep
        limit = BEND.get(e["k"], 0.09)
        bend = lambda v: np.abs(np.concatenate([np.zeros(10), (lambda g: g[20:] - 2 * g[10:-10] + g[:-20])(ndimage.gaussian_filter1d(v, 2)) / 5, np.zeros(10)])) if n > 24 else np.zeros(n + 1)
        if steep.max() < most and bend(y).max() < limit:
            continue
        calm = y
        # Its ends belong to other ways too, unless nothing else comes there.
        rim = np.minimum(np.where(meet[e["a"]] > 1, np.arange(n + 1), 99), np.where(meet[e["b"]] > 1, n - np.arange(n + 1), 99))
        for sigma in (2, 3, 5, 7, 10):
            near = np.clip(ndimage.gaussian_filter1d(ndimage.maximum_filter1d((steep > most - 0.06).astype(float), 2 * sigma + 1), sigma) * 1.4, 0, 1)
            near = np.append(near, near[-1])
            more = y + (ndimage.gaussian_filter1d(y, 2.0 * sigma, mode="nearest") - y) * near * np.clip(rim / 4, 0, 1)
            if np.abs(more - y).max() > (2 if e["k"] in ("path", "footway", "track") else 2.6):
                break  # a cliff or an embankment that the line is drawn across: the survey is right
            calm = more
            if (np.abs(np.diff(calm)) / (line.length / n)).max() < most:
                break
        # Heaps and hollows a few metres long are not what a street is like.
        base = calm
        for sigma in (5, 8, 12, 16, 22):
            b = bend(calm)
            if b.max() < limit:
                break
            near = np.clip(ndimage.gaussian_filter1d(ndimage.maximum_filter1d((b > limit * 0.8).astype(float), 25), 5) * 1.3, 0, 1)
            more = calm + (ndimage.gaussian_filter1d(calm, float(sigma), mode="nearest") - calm) * near * np.clip(rim / 5, 0, 1)
            if np.abs(more - base).max() > 1.7:
                break
            calm = more
        wide = 2.6 if calm is base else max(2.6, e["w"] / 2 + 1.6)
        moved = np.flatnonzero(np.abs(calm - y) > 0.01)
        if not len(moved):
            continue
        x0, z0 = np.floor(p[moved].min(0) - wide - 1).astype(int) + HALF
        x1, z1 = np.ceil(p[moved].max(0) + wide + 1).astype(int) + HALF
        ii, jj = np.meshgrid(np.arange(max(0, x0), min(2 * HALF, x1) + 1), np.arange(max(0, z0), min(2 * HALF, z1) + 1))
        d = np.hypot(ii[..., None] - HALF - p[:, 0], jj[..., None] - HALF - p[:, 1])
        k = d.argmin(-1)
        w = np.clip((wide - d.min(-1)) / 1.4, 0, 1)
        w[keep[jj, ii]] = 0
        for b, a in zip(*np.nonzero(w)):  # not on the other side of a wall
            u, v = int(ii[b, a]), int(jj[b, a])
            if len(q := cuts.near(u, v)) and cuts.hidden(u, v, p[k[b, a], :1] + HALF, p[k[b, a], 1:] + HALF, q)[0]:
                w[b, a] = 0
        here = H[jj, ii]
        H[jj, ii] = here + (calm[k] - here) * (w * w * (3 - 2 * w) * np.clip(np.abs(calm - y)[k] / 0.05, 0, 1))


def even_kerbs(H, lines, surface, cuts, keep):
    """A kerb is laid to a string: along it the ground goes up and down as evenly as the street, whatever the survey says about the bank behind it."""
    n = 2 * HALF
    get = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest").astype(float)
    todo = []
    for line in lines:
        m = int(line.length / 0.5)
        if m < 12:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, m + 1)))
        d = np.gradient(p, axis=0)
        d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        out = np.column_stack([-d[:, 1], d[:, 0]])
        road = lambda q: np.isin(surface[np.clip((q[:, 1] + HALF).astype(int), 0, n - 1), np.clip((q[:, 0] + HALF).astype(int), 0, n - 1)], [ROAD, PAINT]).mean()
        if road(p + out * 1.2) > road(p - out * 1.2):
            out = -out  # away from the street
        soft = lambda v, sigma: ndimage.gaussian_filter1d(v, sigma, mode="nearest")
        street, here, bank = get(p - out * 1.3), get(p), get(p + out * 1.1)
        y0, y1 = soft(street, 6.0) + soft(here - street, 8.0), soft(bank - here, 6.0) / 1.1
        fall = soft(here - street, 8.0) / 1.3
        w = np.clip(np.minimum(np.arange(m + 1), m - np.arange(m + 1)) / 5, 0, 1) * np.clip((0.3 - ndimage.maximum_filter1d(np.abs(y0 - here), 7)) / 0.1, 0, 1)
        nodes = np.unique((np.round(p + HALF).astype(int)[:, None] + np.stack(np.meshgrid(np.arange(-2, 3), np.arange(-2, 3)), -1).reshape(-1, 2)).reshape(-1, 2), axis=0)
        nodes = nodes[(nodes >= 0).all(1) & (nodes <= n).all(1)]
        off = nodes[:, None] - HALF - p[None]
        k = np.hypot(off[..., 0], off[..., 1]).argmin(1)
        t = (off[np.arange(len(nodes)), k] * out[k]).sum(1)
        far = np.hypot(*off[np.arange(len(nodes)), k].T)
        share = w[k] * np.clip((np.where(t > 0, 2.0, 1.6) - far) / 0.9, 0, 1)
        for (u, v), q, s, o in zip(nodes, k, share, t):
            if s <= 0 or keep[v, u] or len(c := cuts.near(u, v)) and cuts.hidden(u, v, p[q, :1] + HALF, p[q, 1:] + HALF, c)[0]:
                continue
            y = y0[q] + o * (y1[q] if o > 0 else fall[q])
            todo.append((v, u, s * np.clip((0.4 - abs(y - H[v, u])) / 0.15, 0, 1), y))
    before = H.copy()
    # Where two kerbs are near each other, each node takes the mean of what they ask for.
    sums, much = np.zeros_like(H, dtype=float), np.zeros_like(H, dtype=float)
    for v, u, s, y in todo:
        sums[v, u] += s * y
        much[v, u] = much[v, u] + s
    share = np.minimum(much, 1)
    H += np.where(much > 0, (sums / np.maximum(much, 1e-9) - H) * share, 0).astype(H.dtype)
    say("kerbs evened, nodes", len(todo), "by up to m", round(float(np.abs(H - before).max()), 2))


def level_quays(H, raw, paved, wet):
    """Paving that ends at the water ends level: the survey mixes the edge of a quay with the water below it, which leaves it wavy and in places awash."""
    blur = lambda g, s: ndimage.gaussian_filter(g.astype(np.float64), s, truncate=3)
    edge = paved & ~wet & (ndimage.distance_transform_edt(~wet) < 1.6)
    # What the quay really is shows a few metres in, where no water is in the measurement.
    dry = paved & (ndimage.distance_transform_edt(~wet) > 1.6)
    inner = blur(dry * raw, 1.6) / np.maximum(blur(dry, 1.6), 1e-9)
    own = np.where(blur(dry, 1.6) > 0.02, inner, raw)
    level = np.where(edge, blur(edge * own, 9) / np.maximum(blur(edge, 9), 1e-9), 0)
    level = np.maximum(level, 0.75)
    # Slipways, ramps and steps between two levels stay as they are.
    trust = np.where(edge, np.clip(1 - (np.abs(level - own) - 0.45) / 0.3, 0, 1), 0)
    trust = blur(edge * trust, 1.5) / np.maximum(blur(edge, 1.5), 1e-9)
    n = 2 * HALF
    away, (nj, ni) = ndimage.distance_transform_edt(~edge, return_indices=True)
    k = np.arange(n + 1, dtype=np.float32) - 0.5
    grid = np.meshgrid(k, k, indexing="ij")
    at = lambda g: ndimage.map_coordinates(g.astype(np.float32), grid, order=1, mode="nearest")
    bank = np.clip(2.2 - at(ndimage.distance_transform_edt(~(paved | wet))), 0, 1)  # not on the grass beside it
    w = np.clip((6 - at(away)) / 4, 0, 1) * bank * at(trust[nj, ni])
    H += (at(level[nj, ni]) - H) * w * w * (3 - 2 * w)


def ashore(p, land, over):
    """The point itself if it is on land or on one of the things `over` the water; if it lies just off the shore the nearest ground, further out nothing."""
    if land.covers(p) or any(q.covers(p) for q in over):
        return p
    n = shapely.get_point(shapely.shortest_line(p, land), 1)
    d = p.distance(n)
    return Point(n.x + (n.x - p.x) / d * 0.7, n.y + (n.y - p.y) / d * 0.7) if 0 < d < 4 else None


def onwards(line, by):
    """A line carried on straight at both ends."""
    p = shapely.get_coordinates(line)
    out = lambda a, b: a + (a - b) / max(np.linalg.norm(a - b), 1e-6) * by
    return LineString([out(p[0], p[1]), *p, out(p[-1], p[-2])])


def ramps(H, raw, decks, wet):
    """A road climbs to a bridge on a bank that is open on three sides, which evening out takes for a heap. Where the survey has it as high as the deck begins, put it back: level across, and falling away beside the road."""
    n = 2 * HALF
    for d in decks:
        path = np.array([p[:3] for p in d["profile"]], float)
        half = d["body"].area / max(1.0, d["axis"].length - 10) / 2
        for e, inner in ((path[0], path[1]), (path[-1], path[-2])):
            u = (e[:2] - inner[:2]) / max(np.linalg.norm(e[:2] - inner[:2]), 1e-6)
            v = np.array([-u[1], u[0]])
            if np.abs(e[:2]).max() > HALF - 24:
                continue
            look = lambda g, off, s, t: ndimage.map_coordinates(g, [e[1] + u[1] * s + v[1] * t + HALF - off, e[0] + u[0] * s + v[0] * t + HALF - off], order=1, mode="nearest")
            s, t = np.meshgrid(np.arange(-3, 16.1, 0.5), np.linspace(-0.4, 0.4, 5) * 2 * half * 0.6, indexing="ij")
            was, now = np.median(look(raw, 0.5, s, t), 1), np.median(look(H, 0, s, t), 1)
            if abs(np.interp(0, s[:, 0], was) - e[2]) > 0.35 or np.interp(1, s[:, 0], was - now) < 0.25:
                continue
            was = ndimage.gaussian_filter1d(was, 1.5, mode="nearest")
            x0, z0 = (int(math.floor(q)) - 22 for q in e[:2])
            xs, zs = np.meshgrid(np.arange(x0, x0 + 45), np.arange(z0, z0 + 45))
            out, off = (xs - e[0]) * u[0] + (zs - e[1]) * u[1], np.abs((xs - e[0]) * v[0] + (zs - e[1]) * v[1])
            part = H[z0 + HALF:z0 + HALF + 45, x0 + HALF:x0 + HALF + 45]
            bank = np.interp(out, s[:, 0], was) - np.clip(off - half - 0.5, 0, None) / 1.7
            w = np.clip((16 - out) / 5, 0, 1) * np.clip((out + 3.4) / 1.0, 0, 1) * ~wet[z0 + HALF:z0 + HALF + 45, x0 + HALF:x0 + HALF + 45]
            part += np.clip(bank - part, 0, None) * w
            say("ramp to a bridge put back", e[:2].round(), "m higher", round(float(np.interp(1, s[:, 0], was - now)), 2))


def abutments(H, decks, wet):
    """The survey lets the road fall away a metre or two before a bridge begins: carry it on level up to the deck, and a little way below it."""
    look = lambda x, z: ndimage.map_coordinates(H, [np.asarray(z) + HALF, np.asarray(x) + HALF], order=1, mode="nearest")
    for d in decks:
        path = np.array([p[:3] for p in d["profile"]], float)
        for e, inner in ((path[0], path[1]), (path[-1], path[-2])):
            u = (e[:2] - inner[:2]) / max(np.linalg.norm(e[:2] - inner[:2]), 1e-6)
            v = np.array([-u[1], u[0]])
            near = d["outline"].intersection(Point(*e[:2]).buffer(16))
            ts, ends = np.arange(-15, 15.1, 0.5), []
            for t in ts:
                hit = shapely.get_coordinates(near.intersection(LineString([e[:2] + v * t - u * 6, e[:2] + v * t + u * 10])))
                ends.append(((hit - e[:2]) @ u).max() if len(hit) else np.nan)
            ends = np.array(ends)
            ok = np.isfinite(ends) & (np.abs(ends) < 6)
            if ok.sum() < 3:
                continue
            ts, ends = ts[ok], ends[ok]
            at = lambda more: look(e[0] + v[0] * ts + u[0] * (ends + more), e[1] + v[1] * ts + u[1] * (ends + more))
            y0, slope = at(2.0), np.clip((at(5.0) - at(2.0)) / 3, -0.1, 0.1)
            y0, slope = (ndimage.gaussian_filter1d(q, 1.2, mode="nearest") for q in (y0, slope))
            if abs(np.median(y0) - e[2]) > 1.5:
                continue
            x0, z0 = (int(math.floor(q)) - 20 for q in e[:2])
            xs, zs = np.meshgrid(np.arange(x0, x0 + 41), np.arange(z0, z0 + 41))
            s_, t_ = (xs - e[0]) * u[0] + (zs - e[1]) * u[1], (xs - e[0]) * v[0] + (zs - e[1]) * v[1]
            out = s_ - np.interp(t_, ts, ends)
            w = np.clip((2.4 - out) / 1.0, 0, 1) * np.clip((out + 2.4) / 1.0, 0, 1) * ((t_ > ts[0] - 0.6) & (t_ < ts[-1] + 0.6))
            part = H[z0 + HALF:z0 + HALF + 41, x0 + HALF:x0 + HALF + 41]
            if part.shape != w.shape:
                continue
            want = np.interp(t_, ts, y0) + np.interp(t_, ts, slope) * (out - 2.0)
            part += (want - part) * w * ~wet[z0 + HALF:z0 + HALF + 41, x0 + HALF:x0 + HALF + 41]


def fine_heights(raw, survey, h, paved, built, by_hand, bores, wet, edges, surface, mapped, decks, sea, sandy, stone=lambda p: False, kerbs=()):
    """The ground as the 1 m survey has it, as a 4 m grid and, wherever that misses the shape by more than NEAR, the differences from it every metre.

    Paving is evened out along itself only (`paved`), so that it stays smooth to ride and the bank or wall beside it stays steep right up to its edge.
    `built` marks quays, houses and paving, where the shore is a wall. Round what is modelled by hand (`by_hand`, 0 to 1) the coarse grid `h` stays as it was.
    `mapped` are walls on the map: they are moved to where the survey has them.
    Returns the 4 m grid, the cells that have differences, those in cm, what the underpasses need, the cells cut by walls (see walls.py) the walls on the map as moved, and the ground every metre.
    """
    n = 2 * HALF
    tidy = tidied(raw, surface, edges)
    raw, survey = tidy, survey + ndimage.gaussian_filter(tidy - raw, 0.55)
    # Retaining walls: near what is built, but not where the ground is made by hand, nor through bare rock.
    may = (by_hand == 0) & ~ndimage.binary_dilation(wet, iterations=2) & ~ndimage.binary_dilation(surface == ROCK, iterations=2)
    may &= ndimage.binary_dilation((built & ~wet) & (surface != GRAVEL), iterations=4)
    off_limits = union([b.cut.buffer(4) for b in bores] + [church.AREA.buffer(7), bjerges.PLOT.buffer(1), sights.TOWER] + [Polygon(p) for p in given("NO_CUTS")])
    for g in polys(off_limits):
        x0, z0, x1, z1 = (int(math.floor(v)) for v in g.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        may[z0 + HALF:z1 + 1 + HALF, x0 + HALF:x1 + 1 + HALF] &= ~shapely.contains_xy(g, px, pz)
    free = lambda p: may[tuple(np.clip(np.floor(walls.along(p)[0]).astype(int) + HALF, 0, n - 1).T[::-1])].mean() > 0.8
    mapped = [walls.fitted(p, raw, HALF) if len(p) > 1 and free(p) else np.asarray(p, float) for p in mapped]
    lines, known = walls.seams(raw, mapped, may, surface >= SOLID, HALF)
    # Ways that cross a wall go through it, and none is walled in along its middle.
    ways = [LineString(e["p"]) for e in edges if not e.get("t")]
    wide = [e["w"] for e in edges if not e.get("t")]
    tree, open_, count, raw, shifted = STRtree(ways), [], 0, raw.copy(), 0
    # The survey and the drawn streets are up to a few metres apart: a wall that would stand on the carriageway steps back to its edge, and what was behind it there is street.
    street = np.isin(surface, [ROAD, PAINT, COBBLE])
    deep = ndimage.distance_transform_edt(street) - ndimage.distance_transform_edt(~street) + np.where(street, -0.5, 0.5)
    dz, dx = np.gradient(ndimage.gaussian_filter(deep, 1))
    for at, p in enumerate(lines[known:], known):
        q = walls.along(p, 1.0)[0]
        push = walls.sample(deep, *q.T, HALF) + 0.4
        if not 0.5 < push.max() < 4.5:
            continue
        way = np.column_stack([walls.sample(dx, *q.T, HALF), walls.sample(dz, *q.T, HALF)])
        push = ndimage.maximum_filter1d(np.clip(push, 0, None), 3)
        new = q - way / np.maximum(np.linalg.norm(way, axis=1), 1e-6)[:, None] * push[:, None]
        between = union([Polygon(np.vstack([q, new[::-1]])).buffer(0)]).buffer(0.8)
        x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in between.buffer(3).bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5 - HALF, np.arange(z0, z1 + 1) + 0.5 - HALF)
        here, lane = shapely.contains_xy(between, px, pz), street[z0:z1 + 1, x0:x1 + 1]
        if not (lane & here).any() or not (lane & ~here).any():
            continue
        part, near = raw[z0:z1 + 1, x0:x1 + 1], ndimage.distance_transform_edt(~(lane & ~here), return_distances=False, return_indices=True)
        part[lane & here] = part[tuple(near)][lane & here]
        lines[at], shifted = shapely.get_coordinates(LineString(new).simplify(0.2)), shifted + 1
    say("walls moved out of the lane", shifted)
    for at, p in enumerate(lines):
        line = LineString(p)
        hit = [q.buffer(wide[k] / 2 + 0.6) if ways[k].crosses(line) else q.buffer(0.8) for k in tree.query(line, predicate="dwithin", distance=0.8) for q in [ways[k].intersection(line.buffer(3)) if ways[k].crosses(line) else ways[k]]]
        rest = [shapely.get_coordinates(q) for q in lines_of(line.difference(union(hit)) if hit else line) if q.length > 2]
        count += len(rest) if at < known else 0
        open_ += rest
    cut = walls.Cuts(open_, HALF, count)
    say("walls m", round(sum(LineString(p).length for p in open_)), "of them mapped", round(sum(LineString(p).length for p in open_[:count])), "square metres cut", len(cut.cells))
    i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1))
    k = np.arange(n + 1, dtype=np.float32) - 0.5
    grid = np.meshgrid(k, k, indexing="ij")
    at = lambda g: ndimage.map_coordinates(g.astype(np.float32), grid, order=1, mode="nearest")
    dist = ndimage.distance_transform_edt
    # Walls and crags stay as sharp as they were measured; only the grain of level ground is smoothed.
    real = at(survey + (raw - survey) * np.clip((np.abs(raw - survey) - 0.1) / 0.15, 0, 1))
    before = cells_of(h, i, j)
    # The survey's own square metres at the edge of paving often lie on the bank beside it: steep ones count for little.
    gz, gx = np.gradient(ndimage.gaussian_filter(raw, 0.8))
    w = (paved / (1 + (np.hypot(gx, gz) / 0.3) ** 4) + paved * 1e-6).astype(np.float64)
    even = at(ndimage.gaussian_filter(w * raw, 1.6, truncate=5) / np.maximum(ndimage.gaussian_filter(w, 1.6, truncate=5), 1e-30))
    # Two pavings at different heights that meet, or one drawn out over a wall: there the step counts. At a quay it is only the way down to the sea.
    gap = np.abs(even - real)
    step = np.maximum(np.clip((gap - 0.12) / 0.2, 0, 1) * np.clip(at(dist(paved)) - 1.2, 0, 1), np.clip((gap - 0.4) / 0.4, 0, 1)) * np.clip(at(dist(~wet)) / 2 - 1, 0, 1)
    even += (real - even) * step
    t = np.clip((at(dist(~paved)) - 0.6) / 1.0, 0, 1)
    H = even * (1 - t) + real * t
    # Where nothing is built, the land comes down to the water and goes on under it, as steep as it is but no steeper than rock. Quays keep their walls.
    inland = at(ndimage.gaussian_filter((dist(~wet) - dist(wet)).astype(np.float32), 0.8))
    free = np.clip((at(dist(~(built & ~wet))) - 0.9) / 1.6, 0, 1)
    slope = np.where(inland > 0, np.minimum(H, 1.3 * inland), np.maximum(-0.9, 0.18 * inland))
    H = np.where(inland > -6, H + (slope - H) * free * free * (3 - 2 * free), before)
    beach_slope(H, sea, sandy, free)
    # The ground just under the boards of a terrace, level, so that the grass left open round the trunks lies flush with them.
    for f in cafe.FLOORS + given("FLOORS"):
        if f.get("up"):
            continue
        inner = Polygon(f["o"]).buffer(-0.9)
        x0, z0, x1, z1 = (int(math.floor(v)) for v in inner.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 2), np.arange(z0, z1 + 2))
        part = H[z0 + HALF:z1 + 2 + HALF, x0 + HALF:x1 + 2 + HALF]
        part[shapely.contains_xy(inner, px, pz)] = f["y"] - 0.05
    cut.shape(raw, H)
    # Where the map stops across a road there is no quay to level.
    level_quays(H, raw, paved & shapely.contains_xy(AREA.buffer(-9), *np.meshgrid(np.arange(-HALF, HALF) + 0.5, np.arange(-HALF, HALF) + 0.5)) if KNOWN else paved, wet)
    H += (before - H) * at(by_hand)
    keep = np.zeros((n + 1, n + 1), bool)
    for x0, z0, x1, z1 in [s.EDGE.buffer(25).union(s.UPPER).bounds for s in SITES] + [b.cut.buffer(8).bounds for b in bores]:
        keep[int(z0) + HALF:int(z1) + HALF + 1, int(x0) + HALF:int(x1) + HALF + 1] = True
    rideable(H, edges, cut, keep)
    even_kerbs(H, kerbs, surface, cut, keep)
    ramps(H, raw, decks, wet)
    abutments(H, decks, wet)
    brook.shape(H, HALF)
    brook.deck = brook.bridge(H, HALF)
    church.shape(real, before, H, i, j, HALF)
    # The banks at an underpass are steep; there the survey counts right up to the walls.
    cuts = []
    for b in bores:
        x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in b.cut.bounds)
        s, u = b.local(i[z0:z1 + 1, x0:x1 + 1] - HALF, j[z0:z1 + 1, x0:x1 + 1] - HALF)
        near = np.clip(np.minimum(np.minimum(s + 7, b.len + 7 - s), b.w / 2 + 4 - np.abs(u)) / 2, 0, 1)
        H[z0:z1 + 1, x0:x1 + 1] += (real - H)[z0:z1 + 1, x0:x1 + 1] * near
        cuts.append(underpass.carve(b, H, HALF))
    ends = cut.meet(raw, H)
    h = H[::GRID, ::GRID].copy()
    diff = H - cells_of(h, i, j)
    # A cell is fine if any of its 25 nodes is off. Nodes on the border of one that is not lie on the coarse grid, or a crack would open.
    off = ndimage.maximum_filter(np.abs(diff), size=GRID + 1, origin=-(GRID // 2))[:n:GRID, :n:GRID] > NEAR
    off &= ndimage.minimum_filter(wet, size=9)[::GRID, ::GRID] == 0
    off &= ~ndimage.minimum_filter(built & ~paved & ~wet, size=GRID + 2, origin=-(GRID // 2 - 1))[::GRID, ::GRID]  # nobody sees the ground right under a house
    for a, b in cut.cells:  # with all the cells that share its corners
        off[(b - 1) // GRID:(b + 1) // GRID + 1, (a - 1) // GRID:(a + 1) // GRID + 1] = True
    shut = np.zeros((n + 1, n + 1), bool)
    shut[:n, :n] = np.kron(~off, np.ones((GRID, GRID), bool))
    shut[:, 1:] |= shut[:, :-1].copy()
    shut[1:] |= shut[:-1].copy()
    cm = np.round(np.where(shut, 0, diff) * 100).astype(np.int16)
    # A cell that touches any difference carries the nodes at its north-west corner; the others belong to its neighbours.
    has = ndimage.maximum_filter(np.abs(cm), size=(GRID + 1, GRID + 1), origin=(-(GRID // 2), -(GRID // 2)))[:n:GRID, :n:GRID] > 0
    # The game looks up what covers an underpass by the same nodes, also where the floor below is even.
    for *_, over in cuts:
        jj, ii = np.divmod(np.array(list(over)), n + 1)
        has[jj // GRID, ii // GRID] = True
    for a, b in cut.cells:
        has[b // GRID, a // GRID] = True
    cells = np.flatnonzero(has).astype(np.uint32)
    blocks = cm[:n, :n].reshape(n // GRID, GRID, n // GRID, GRID).transpose(0, 2, 1, 3)[has]
    # Heights of the corners as the other side has them count from the coarse grid too.
    corner = np.array([[[a + cx, b + cz] for cx, cz in walls.CORNER] for a, b, *_ in ends]).reshape(-1, 4, 2)
    far = np.round((np.array([e[5] for e in ends]).reshape(-1, 4) - cells_of(h, corner[..., 0], corner[..., 1])) * 100).astype("<i2")
    # Walls round gardens are of natural stone: the highest bit of the second number says so.
    laid = [int(stone(np.array([walls.spot(*c[:3]) for c in chain]) - HALF)) for chain in cut.chains for _ in chain]
    edge = np.array([[round((e[2] % 4) * 8000) % 32000 + 32768 * e[4], round((e[3] % 4) * 8000) % 32000 + 32768 * s] for e, s in zip(ends, laid, strict=True)]).reshape(-1, 2).astype("<u2")
    packed = struct.pack("<I", len(ends)) + np.array([b * (n + 1) + a for a, b, *_ in ends], "<u4").tobytes() + edge.tobytes() + far.tobytes()
    # Their tops, where it is a drop, to stop people.
    drops = []
    for chain, known_ in zip(cut.chains, cut.mapped):
        tall = [max(abs(float(H[b + cz, a + cx]) - v) for (cx, cz), v in zip(walls.CORNER, e[5])) > 0.5 for (a, b, *_), e in zip(chain, ends[:len(chain)])]
        ends = ends[len(chain):]
        if not known_:
            for s, t in walls.runs(np.array(tall), 1, 1):
                p = [walls.spot(*chain[s][:3])] + [walls.spot(c[0], c[1], c[3]) for c in chain[s:t]]
                drops.append(np.round(shapely.get_coordinates(LineString(p).simplify(0.05)) - HALF, 2).tolist())
    return h, cells, blocks, cuts, packed, drops, mapped, H


def beach_slope(H, sea, sandy, free):
    """Waves lay sand at a gentle slope that goes on under the water: about 1 in 12, a little steeper higher up. The survey and the drawing of the shore are not from the same day, so between them stood a step.

    Taken from the shoreline itself, not from square metres: on so gentle a slope an error of 4 cm moves the edge of the water by half a metre."""
    rim = sea.boundary.intersection(AREA.buffer(-1)).intersection(sandy.buffer(12))
    if rim.is_empty:
        return
    done = 0
    for g in polys(rim.buffer(17)):
        x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in g.bounds)
        x0, z0, x1, z1 = max(x0, 0), max(z0, 0), min(x1 + 2, H.shape[1]), min(z1 + 2, H.shape[0])
        px, pz = np.meshgrid(np.arange(x0, x1) - HALF, np.arange(z0, z1) - HALF)
        shapely.prepare(g)
        inside = shapely.contains_xy(g, px, pz)
        px, pz = px[inside], pz[inside]
        at = shapely.points(px, pz)
        # Only the shore and the sand round here are asked, in short pieces: the whole island's would take minutes.
        near = shapely.segmentize(rim.intersection(g), 20)
        lines = shapely.get_parts(near)
        d = STRtree(lines).query_nearest(at, return_distance=True, all_matches=False)[1]
        d *= np.where(shapely.contains_xy(shapely.clip_by_rect(sea, *g.buffer(30).bounds), px, pz), -1, 1)
        beach = polys(clean(shapely.clip_by_rect(sandy, *g.buffer(30).bounds)))
        off = STRtree(beach).query_nearest(at, return_distance=True, all_matches=False)[1]
        part = H[z0:z1, x0:x1]
        old = part[inside]
        up = 0.02 + 0.080 * d + 0.0032 * d * d
        face = np.where(d > 0, np.clip(old, 0.02 + 0.045 * d, up), np.maximum(-0.9, 0.02 + 0.080 * d))
        # Only where the shore here is sand; it fades into the banks at both ends.
        w = np.clip(1 - off / np.where(d > 0, 2.5, 9), 0, 1) * np.clip((16 - np.abs(d)) / 4, 0, 1) * free[z0:z1, x0:x1][inside]
        part[inside] = old + (face - old) * w * w * (3 - 2 * w)
        done += int((w > 0.5).sum())
    say("beach m2", done)
    assert done < 3 * sandy.area + 2000, "beach laid where there is no sand"


def height_at(h, x, z):
    """Same triangles as the mesh: each cell is split along its (0,0)-(1,1) diagonal."""
    u, v = np.clip((np.asarray(x) + HALF) / GRID, 0, h.shape[1] - 1.001), np.clip((np.asarray(z) + HALF) / GRID, 0, h.shape[0] - 1.001)
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(fu > fv, a + fu * (b - a) + fv * (d - b), a + fv * (c - a) + fu * (d - c))


# ---- bridges -----------------------------------------------------------------------
# Decks whose heights are given: metres along the way from its southern end and above the sea, by the id of the way. A bridge on two maps must have the same on both.
# Laukkaluodonpolku: surveyed on the first and last 8 m, where it climbs at 1 in 10, and an even arch between them. Photos agree: some 5.5 m over the piers.
GIVEN = {5231639: [(-5, 2.9), (-1, 3.3), (3, 3.71), (7, 4.11), (11, 4.49), (15, 4.81), (19, 5.09), (23, 5.33), (27, 5.5), (31, 5.64), (35, 5.74), (39, 5.78), (43, 5.78), (47, 5.74), (51, 5.65),
                   (55, 5.52), (59, 5.35), (63, 5.14), (67, 4.89), (71, 4.59), (75, 4.26), (79, 3.88), (83, 3.49), (87, 3.1), (89.2, 2.89)],
         # To Mustasaari: two floating piers with a gangway to each shore and one between them, from the city's photo.
         413866876: [(-5, 1.02), (0.5, 1.02), (13.3, 0.62), (48.7, 0.62), (59.5, 1.12), (65, 1.14)],
         # The little bridge of Kärkitie: the street is as high on both sides, but its shores were measured half in the water.
         125483771: [(-5, 1.95), (20, 1.95)]}
OPEN = {5231639: 5.0}  # bridges that start on open shore, by the id of the way: metres from the middle to where the ground is known
SHORTEST = given("SHORTEST") or 7  # metres a bridge must span to be one
FAR_GAP = 120.0  # metres without a survey across which the slope at the ends says nothing any more


def deck_profile(flown, full, axis, wide, ends):
    """Heights along a deck, every metre. The survey has bridges over land and the ends of those over water, up to the shore, but not what is above the sea.
    Between two known stretches the deck goes on as steeply as it left the first and comes down as it reaches the second."""
    n = max(8, int(round(axis.length)))
    s = np.linspace(0, axis.length, n + 1)
    at = np.array([(p.x, p.y) for p in (axis.interpolate(d) for d in s)])
    v = np.gradient(at, axis=0)
    v /= np.linalg.norm(v, axis=1)[:, None]
    # The middle of the deck: its edges are half railing, half water.
    inner = full.buffer(-min(1.2, wide * 0.28))
    offs = np.arange(-wide, wide + 0.1, 0.5)
    pts = at[:, None] + np.stack([-v[:, 1], v[:, 0]], 1)[:, None] * offs[None, :, None]
    x, z = pts[..., 0], pts[..., 1]
    ok = shapely.contains_xy(inner, x, z) & (np.abs(x) < HALF - 1) & (np.abs(z) < HALF - 1)
    y = ndimage.map_coordinates(flown, [z + HALF - 0.5, x + HALF - 0.5], order=1, mode="nearest")
    y = np.where(ok & (y > -50), y, np.nan)
    known = np.isfinite(y).any(1)
    y = np.array([np.nanmedian(r) if k else np.nan for r, k in zip(y, known)])
    near = lambda v, q: next((float(e) for e in v[:3] if np.isfinite(e) and abs(e - q) < 2.5), q)
    first, last = near(y, ends[0]), near(y[::-1], ends[1])
    line = first + (last - first) * s / axis.length
    on = known & (np.nan_to_num(y, nan=-99.0) > line - 0.3)
    on &= ndimage.binary_erosion(on, iterations=1, border_value=1)  # the last metre before a gap is half sea
    on[[0, -1]], y[0], y[-1] = True, first, last
    out, parts = np.where(on, y, 0.0), np.flatnonzero(on)
    for a, b in zip(parts, parts[1:]):
        if b - a < 2:
            continue
        gap, chord = s[b] - s[a], (y[b] - y[a]) / (s[b] - s[a])
        guess = 4 * min(1.6, axis.length * 0.006) / axis.length
        bend = []
        for e, way in ((a, -1), (b, 1)):
            run = [e]
            while len(run) < 8 and 0 <= run[-1] + way <= n and on[run[-1] + way]:
                run.append(run[-1] + way)
            steep = np.polyfit(s[run], y[run], 1)[0] if len(run) > 3 and gap < FAR_GAP else None
            # Counted upwards into the gap. A deck never sags.
            bend.append(guess if steep is None else float(np.clip((steep - chord) * -way, 0, 0.12)))
        t = (s[a:b + 1] - s[a]) / gap
        out[a:b + 1] = y[a] + (y[b] - y[a]) * t + gap * (bend[0] * t * (1 - t) ** 2 + bend[1] * t ** 2 * (1 - t))
    # What was measured is smoothed, the ends stay.
    even = ndimage.gaussian_filter1d(out, 1.0, mode="nearest")
    fade = np.clip(np.minimum(s, axis.length - s) / 3, 0, 1)
    return s, out + (even - out) * fade


def bridges(osm, h, flown):
    ways = [w for w in osm.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH
            and w["t"]["highway"] != "steps" and w["id"] not in given("SHUT") and LineString(w["pts"]).length > SHORTEST]
    outlines = [g for t, g in osm.areas if t.get("man_made") == "bridge"]
    parts = [LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 0.4, cap_style="flat") for w in ways]
    out = []
    for body in polys(union(outlines + parts).buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre")):
        # Riders cut the inside of a bend a little, so the deck fills it.
        body = polys(body.buffer(1.2, join_style="mitre").buffer(-1.2))[0]
        mine = [w for w, p in zip(ways, parts) if body.intersection(p).area > 0.6 * p.area]
        if not mine or not AREA.contains(body.centroid):
            continue
        merged = linemerge([LineString(w["pts"]) for w in mine]) if len(mine) > 1 else LineString(mine[0]["pts"])
        axis = max(getattr(merged, "geoms", [merged]), key=lambda g: g.length)
        if axis.length < SHORTEST:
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
        s = np.unique(np.concatenate([np.linspace(0, axis.length, 2 * max(2, int(axis.length / 6)) + 1), [axis.project(Point(p)) for p in c],
                                      [1.5, 3, 5, axis.length - 1.5, axis.length - 3, axis.length - 5]]))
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
        joint = next((GIVEN[w["id"]] for w in mine if w["id"] in GIVEN), None)
        if joint:
            known = np.array(joint)
            y = np.interp((s if c[0][1] > c[-1][1] else axis.length - s) - reach, known[:, 0], known[:, 1]) + 0.03
        else:
            y = np.interp(s, *deck_profile(flown, full, axis, wide, ends)) + 0.03
        out.append({"outline": full, "axis": axis, "profile": [(round(p.x, 2), round(p.y, 2), round(float(yy), 2)) for p, yy in zip(pts, y)],
                    "ways": mine, "body": body})
    return out


def deck_way(w):
    """The line of a way on a bridge, drawn on past the ends of the deck."""
    c = np.array(w["pts"], float)
    return LineString(np.vstack([c[0] + (c[0] - c[1]) / np.linalg.norm(c[0] - c[1]) * 6, c, c[-1] + (c[-1] - c[-2]) / np.linalg.norm(c[-1] - c[-2]) * 6]))


def open_shore(osm):
    """What lies under the ends of bridges that start on open shore: stones, not the path that the city's drawing leads on beneath them."""
    return [(GRAVEL, substring(line, 1.2, line.length - 1.2).buffer(3.2, cap_style="flat")) for w in osm.ways if w["id"] in OPEN for line in [LineString(w["pts"])]]


def landings(decks):
    """The ground where the ends of a deck rest on it wears the deck's own surfaces: whatever comes through is then alike, and no kerb or strip of setts stands up in the lanes."""
    out = []
    for d in decks:
        rest = d["outline"].buffer(-0.1).difference(d["body"])
        ways = sorted(d["ways"], key=lambda w: w["t"]["highway"] in CARS)
        if any(w["id"] in GIVEN and way_class(w["t"]) == WOOD for w in ways):  # known to have its boards on the bridge only
            out.append((PATH, rest))
            continue
        out.append((WOOD if all(way_class(w["t"]) == WOOD for w in ways) else PATH, rest))
        out += [(int(way_class(w["t"])), deck_way(w).buffer(way_width(w["t"]) / 2 + 0.1, cap_style="flat").intersection(rest)) for w in ways]
    return [(c, p) for c, g in out for p in polys(g) if p.area > 0.3]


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


def no_scraps(layers, off):
    """Crumbs of carriageway that hang on to no street, as where a drive was drawn and then covered: they would lie a kerb below the ground around them.
    The larger ones become asphalt level with the pavement, the others whatever lies beneath."""
    geoms = [g for _, g in layers]
    tree, seen = STRtree(geoms), []
    last = next((i for i, (c, _) in enumerate(layers) if c == KERB), len(layers))
    for i, (c, g) in enumerate(layers[:last]):
        if c == ROAD:
            over = [geoms[k] for k in tree.query(g, predicate="intersects") if i < k < last and layers[k][0] != ROAD]
            seen.append((g.difference(union(over)) if over else g).buffer(0.02))
    scraps = [p for p in polys(union(seen)) if p.area < 40 and not p.intersects(off)]
    new = []
    for p in scraps:
        under = [k for k in sorted(tree.query(p.representative_point(), predicate="intersects")) if k < last and layers[k][0] != ROAD]
        new.append((YARD_ASPHALT if p.area > 1.5 and not p.buffer(-0.35).is_empty else layers[under[-1]][0] if under else YARD, p))
    say("scraps of road", len(scraps), "of them asphalt", sum(c == YARD_ASPHALT for c, _ in new))
    return layers[:last] + new + layers[last:]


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
                if lanes == 2 and hi - lo > 13:
                    continue  # measured on into a drive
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


def eaves(p, over):
    """Edge of a pitched roof over outline p, or None where the smallest rectangle round it does. Shallow recesses stay under a straight edge; deep ones and skewed ends are followed."""
    p = Polygon(np.round(np.array(p.exterior.coords), 2))
    rect = p.minimum_rotated_rectangle
    c = np.array(rect.exterior.coords)
    corners, sides, keep = [Point(q) for q in c[:4]], [LineString(c[i:i + 2]) for i in range(4)], [p]
    for gap in polys(rect.difference(p).buffer(-0.02).buffer(0.02, join_style="mitre")):  # without the hairlines that join them
        deep = min((max(side.distance(Point(v)) for v in gap.exterior.coords) for side in sides if side.distance(gap) < 0.05), default=9)
        if deep < (0.5 if any(q.distance(gap) < 0.05 for q in corners) else 1.5):
            keep.append(gap)
    whole = unary_union([q.buffer(0.03, join_style="mitre") for q in keep]).buffer(-0.03, join_style="mitre")
    whole = max(polys(whole), key=lambda q: q.area)
    if whole.area > 0.985 * rect.area:
        return None
    line = Polygon(whole.exterior).buffer(over, join_style="mitre", mitre_limit=2.5).simplify(0.08)
    return [[round(float(v), 2) for v in xy] for xy in np.array(line.exterior.coords)[:-1]]


def building_list(osm, land):
    named = [(t, g) for t, g in osm.areas if t.get("building") not in (None, "no")]
    tree = STRtree([g for _, g in named])
    parts = [(t, g) for t, g in osm.areas if t.get("building:part") not in (None, "no") and "roof" != t.get("building:part")]
    part_tree = STRtree([g for _, g in parts])
    pages = facades.survey()
    used, out, more, covered = set(), [], [], []
    pitches = [g for t, g in osm.areas if t.get("leisure") == "pitch" and g.area > 300]
    tent = lambda g: any(g.intersection(q).area > 0.85 * max(g.area, q.area) for q in pitches)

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
            if use == "shed" and p.area > 500 and kind == "Varastorakennus":
                use = "work"  # warehouses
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
                    "h": round(up, 1), "f": max(1, round(up / per)), "u": use, "r": "flat", "y": year, "m": wall, "g": len(covered),
                    **({"c": pt.get("building:colour") or colour} if pt.get("building:colour") or colour else {}),
                    **({"lo": round(low, 1)} if low else {}), **({"n": t["name"]} if t.get("name") else {}),
                })
            if pieces:
                continue
            edge = eaves(p, 0.2 if use == "shed" else 0.45) if roof != "flat" else None
            out.append({
                "p": [[round(float(v), 2) for v in xy] for xy in np.array(p.exterior.coords)[:-1]],
                **({"i": [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in p.interiors]} if p.interiors else {}),
                "h": round(height, 1), "f": floors, "u": use, "r": roof, "y": year, **({"e": edge} if edge else {}),
                "m": wall, **({"c": colour} if colour else {}),
                **({"k": [cover, cover_colour]} if cover else {}), **({"b": [fence, fence_colour]} if fence else {}),
                **({"n": t["name"]} if t.get("name") else {}),
            })

    for reg, g in load("Rakennukset_alue_rekisteritiedot"):
        if "Räystäs" in (reg.get("tyyppi") or ""):
            continue
        # A hall that lies exactly on an outdoor pitch is a tent put up for the winter; it is summer in the game.
        if reg.get("tyyppi") == "Halli" and tent(g):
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
        if i not in used and len(seen.query(g, predicate="intersects")) == 0 and t.get("building") != "construction" and t.get("seasonal") != "winter" and t.get("building") != "air-supported" and not tent(g):
            add(g, {}, t)
    # Lauttis is modelled by hand on one outline.
    out, more = ([b for b in part if b.get("n") != "Lauttis" and not (HOME and Point(b["p"][0]).buffer(0.5).within(Polygon(lauttis.PYLON).buffer(1)))] for part in (out, more))
    if HOME:
        out.append({"p": lauttis.MALL, "h": 27, "f": 8, "u": "work", "r": "flat", "y": 2016, "m": "brick", "n": "Lauttis"})
        out.append({"p": lauttis.PYLON, "h": 8, "f": 1, "u": "shed", "r": "flat", "y": 2016, "m": "metal", "n": "Lauttis sign"})
    out = [b for b in out if not any(Polygon(b["p"]).convex_hull.contains(Point(p)) for p in sights.PITS)]
    more = [b for b in more if not any(Polygon(b["p"]).convex_hull.contains(Point(p)) for p in sights.PITS)]
    out, more = ([b for b in part if not (HOME and Polygon(b["p"]).contains(Point(cafe.WING)))] for part in (out, more))
    for b in out:
        if any(Polygon(b["p"]).contains(Point(p)) for p in manor.SHAFTS):
            b["n"] = "Länsimetron pystykuilu"
        if HOME and Polygon(b["p"]).contains(Point(bjerges.INSIDE)):
            b["n"] = bjerges.NAME
    for b in out + more:
        for name, x, z in sights.NAMES:
            if Polygon(b["p"]).contains(Point(x, z)):
                b["n"] = name
        for x, z, facts in given("FACTS"):
            if Polygon(b["p"]).contains(Point(x, z)):
                b.update(facts)
        if b.get("n") in given("OUTLINES"):
            b.update(given("OUTLINES")[b["n"]])
        if HOME and b.get("n") == cafe.NAME:
            b["p"], b["r"] = [list(p) for p in cafe.OUTLINE], "flat"
        if HOME and b.get("n") == sights.TOWER_NAME:
            b["p"] = [[round(x, 2), round(z, 2)] for x, z in sights.FEET.exterior.coords[:-1]]
    return out + more, union([g.difference(sights.TOWER) for g in covered] + [lauttis.MALL_AREA, sights.FEET])


# ---- plants -----------------------------------------------------------------------
def plants(classes, buildings, hard, surface, h):
    """Trees and bushes as x, z, kind, height and radius of the crown."""
    posts = [g for layer in ("YLRE_Katuosat_piste", "YLRE_Viherosat_piste") for p, g in load(layer) if p["alatyyppi"] in ("Valaisimet", "Kiintopenkki", "Jäteastiat", "Pysäkkikatos")]
    trees = woods.grow(load("Puurekisteri_piste"), surface, h, GRID, hard, buildings, posts, lambda *a: print("  woods:", *a))
    apples = STRtree([g for p, g in load("Puurekisteri_piste") if (p.get("suku") or "").capitalize() == "Malus"])
    trees = [[x, z, "apple", min(t, 5.6), min(t, 5.6) * rng.uniform(0.36, 0.46)] if k == "leaf" and len(apples.query(Point(x, z), predicate="dwithin", distance=0.1)) else [x, z, k, t, r] for x, z, k, t, r in trees]
    # Planted beds, on a jittered grid.
    keep_off, known, gap = STRtree(polys(hard) + polys(buildings.buffer(1.8))), STRtree([Point(t[0], t[1]) for t in trees]), 2.2
    for p in polys(classes.get(PLANTS, Polygon())):
        if p.area < gap * gap * 0.6:
            continue
        x0, z0, x1, z1 = p.bounds
        gx, gz = np.meshgrid(np.arange(x0, x1, gap), np.arange(z0, z1, gap))
        pts = np.column_stack([gx.ravel(), gz.ravel()]) + rng.uniform(0, gap, (gx.size, 2)) * 0.9
        g = shapely.points(pts[shapely.contains_xy(p, pts)])
        if len(g):
            bad = np.zeros(len(g), bool)
            bad[np.unique(keep_off.query(g, predicate="dwithin", distance=1.2)[0])] = True
            bad[np.unique(known.query(g, predicate="dwithin", distance=gap * 0.7)[0])] = True
            trees += [[q.x, q.y, "bush", rng.uniform(0.7, 1.5), 0] for q in g[~bad]]
    return [[round(float(x), 1), round(float(z), 1), k, round(float(t), 1)] + ([round(float(r), 1)] if r and k != "bush" else []) for x, z, k, t, r in trees]


def behind_kerb(tree, surface, lines, room=None):
    """The register has a few trees standing in the lanes: each moves to the nearest free ground beside the road, or is left out if there is none."""
    def over(x, z, r, classes):
        return any(surface[int(z + j + HALF), int(x + i + HALF)] in classes for i in (-r, 0, r) for j in (-r, 0, r))
    x, z = tree[:2]
    if tree[2] in ("bush", "log") or max(abs(x), abs(z)) > HALF - 8 or not (over(x, z, 0, (ROAD, PAINT)) or room is not None and shapely.contains_xy(room, x, z)):
        return tree
    shut = {ROAD, PAINT, KERB, RUBBER, WATER} | set(range(SOLID, 256))
    for r in np.arange(0.5, 5.1, 0.25):
        for a in np.arange(24) * math.pi / 12:
            u, v = x + math.cos(a) * r, z + math.sin(a) * r
            if not over(u, v, 0.6, shut) and not (room is not None and shapely.contains_xy(room, u, v)) and not len(lines.query(Point(u, v), predicate="dwithin", distance=1.4)):
                return [round(float(u), 1), round(float(v), 1), *tree[2:]]
    return None


# ---- the shore ----------------------------------------------------------------------
def shore_gaps(land, sea, areas, wide=9):
    """The areas of the map end a few metres short of the shoreline, or were drawn after an older one: what is left between takes the kind of ground beside it, or it lies there as bare earth."""
    left, out = land.intersection(sea.buffer(wide)).difference(union([g for _, g in areas])), []
    grown = {c: union([g for k, g in areas if k == c]).intersection(sea.buffer(wide + 3)) for c in (SAND, ROCK, REED, FOREST, MEADOW, LAWN)}
    for _ in range(wide + 2):
        for c in grown:
            new = grown[c].buffer(1.02, quad_segs=2).intersection(left)
            if new.area > 0.01:
                out += [(c, p) for p in polys(new.buffer(0.01))]
                left, grown[c] = left.difference(new), union([grown[c], new])
    say("shore gaps filled m2", round(sum(p.area for _, p in out)), "left", round(left.area))
    return out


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
def off_walls(e, buildings, tree, room=1.75):
    """Someone who keeps to the right on a drive needs room there: where the way runs closer than that to a house, it swings out. Its ends stay."""
    line = LineString(e["p"])
    near = [buildings[i] for i in tree.query(line, predicate="dwithin", distance=room)]
    if not near or line.length < 5:
        return False
    walls_ = union(near).buffer(room, quad_segs=3)
    s = [0.0, *sorted({round(line.project(Point(q)), 2) for q in e["p"][1:-1]} | {round(float(v), 2) for v in np.arange(2, line.length - 1.5, 2) if walls_.dwithin(line.interpolate(v), 2.5)}), line.length]
    out, moved = [], False
    for k, v in enumerate(s):
        p = line.interpolate(v)
        if 0 < k < len(s) - 1 and walls_.contains(p):
            q = walls_.boundary.interpolate(walls_.boundary.project(p))
            if q.distance(p) < 1.8:
                p, moved = q, True
        out.append([round(p.x, 2), round(p.y, 2)])
    if moved:  # swings out and back softly
        for _ in range(3):
            q = np.array(out)
            for k in range(1, len(out) - 1):
                p = Point((q[k - 1] + 2 * q[k] + q[k + 1]) / 4)
                out[k] = [p.x, p.y] if not walls_.contains(p) else out[k]
        e["p"] = shapely.get_coordinates(LineString(out).simplify(0.08)).round(2).tolist()
    return moved


def riding_room(edges, more=0.0):
    """What a rider sweeps who keeps to the right on each way, and those who come the other way: nothing solid may stand there."""
    return union([LineString(e["p"]).buffer(min(e["w"] * 0.28, 2) + 0.55 + more, cap_style="flat") for e in edges if "d" not in e and not e.get("t")])


def out_of_road(barriers, asphalt, room, fixed):
    """Fences, hedges and walls are drawn by eye: one that lies along a street in its asphalt moves out beside it as a whole, and what still reaches into a street, a drive or a path is cut off."""
    shut, out, count = union([asphalt.buffer(0.3), room]), [], [0, 0]
    shapely.prepare(shut)
    for b in barriers:
        line = LineString(b["p"])
        if b["k"] == "gate" or not shut.intersects(line):
            out.append(b)
            continue
        if any(b is f for f in fixed):  # set by hand: only an opening for those who ride through
            out += [{**b, "p": np.round(shapely.get_coordinates(q), 2).tolist()} for q in lines_of(line.difference(room)) if q.length > 0.3]
            continue
        if line.intersection(shut).length > 0.5 * line.length and line.length > 4:
            d = np.array(line.coords[-1]) - np.array(line.coords[0])
            n = np.array([-d[1], d[0]]) / (np.linalg.norm(d) or 1)
            tries = [affinity.translate(line, *(n * o * k)) for o in np.arange(0.25, 4.1, 0.25) for k in (1, -1)]
            free = next((q for q in tries if q.intersection(shut).length < 0.12 * line.length), None)
            if free is not None:
                line, count[0] = free, count[0] + 1
        pieces = [q for q in lines_of(line.difference(shut)) if q.length > min(3.0, 0.6 * line.length)]  # no stubs
        count[1] += 1
        out += [{**b, "p": np.round(shapely.get_coordinates(q), 2).tolist()} for q in pieces]
    say("barriers moved out of the road", count[0], "cut", count[1] - count[0])
    return out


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

    ways = [w for w in osm.ways if rideable(w["t"]) and w["id"] not in given("SHUT") and (w["t"].get("tunnel") in (None, "no") or w["id"] in below) and w["t"].get("indoor") != "yes"]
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
                              **({"o": 1} if t.get("oneway") == "yes" and t["highway"] != "cycleway" else {}), **({"x": 1} if driving.closed(t) else {})})
                start = k
    # Ways through a courtyard door or a parking hall: the buildings are solid here, so leave those out.
    shut = STRtree(buildings)
    def inside(e):
        line = LineString(e["p"])
        return "d" not in e and "t" not in e and sum(line.intersection(buildings[i]).length for i in shut.query(line, predicate="intersects")) > 1.5
    before = len(edges)
    edges = [e for e in edges if not inside(e)]
    print("  left out, inside buildings:", before - len(edges))
    # A way that grazes a corner of a house goes round it, so that the rider does not pass through the wall.
    moved = 0
    for e in edges:
        if "d" in e or "t" in e:
            continue
        for k in range(1, len(e["p"]) - 1):
            p = Point(e["p"][k])
            for i in shut.query(p, predicate="dwithin", distance=1.0):
                wall = buildings[i].exterior.buffer(1.0).union(buildings[i]).exterior if buildings[i].geom_type == "Polygon" else None
                if wall is None or p.distance(wall) > 2.2:
                    continue
                p = wall.interpolate(wall.project(p))
                moved += 1
            e["p"][k] = type(e["p"][k])((round(p.x, 2), round(p.y, 2))) if isinstance(e["p"][k], (list, tuple)) else np.array([p.x, p.y])
    print("  points moved off walls:", moved)
    if not HOME:
        print("  ways moved off walls:", sum(off_walls(e, buildings, shut) for e in edges if "d" not in e and "t" not in e))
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
    mats = sports.lay(osm.areas, say)
    sea = union([g for _, g in load("Merialue_kantakartasta")]).intersection(AREA)
    sea = sea.union(union([LineString(p).buffer(half, cap_style="flat") for p, half in given("STRAITS") or []])).intersection(AREA)
    if KNOWN:  # beyond the survey, and just inside its border, where the city's sea ends a little early
        things = json.loads((CACHE / "far" / "osm.json").read_text())["elements"]
        dry = far.dry_land(things, lambda g: Osm.xy([(p["lon"], p["lat"]) for p in g]), SQUARE.buffer(3000))
        sea = sea.union(AREA.difference(Polygon(SURVEYED).buffer(-4)).difference(dry).buffer(0.05)).intersection(AREA)
        sea = AREA.difference(union([p for p in polys(AREA.difference(sea)) if p.area > 12]))
    # Sand meets the sea in one long curve.
    beach = union([g for t, g in osm.areas if osm_area_class(t) == SAND] + [clean(g) for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue") if ylre_class(p) == SAND])
    # A beach is drawn a few metres short of the water: the sand goes on to it. Lauttasaari's beaches were fitted one by one.
    strips = [] if HOME else [g.buffer(9, join_style="mitre").intersection(sea.buffer(9)).difference(sea).buffer(0.05) for t, g in osm.areas if t.get("natural") == "beach" and g.distance(sea) < 9]
    beach = union([beach] + strips) if strips else beach
    drawn_sea, sea = sea, curves.soft_shore(sea, beach).intersection(AREA)
    land = AREA.difference(sea)
    sea = sea.union(SQUARE.difference(AREA))
    new_sand = polys(union([g for g in polys(land.intersection(drawn_sea).intersection(beach.buffer(25))) if g.area > 0.2]).buffer(0.4).intersection(land))  # areas only: where nothing moved the two share a line, which is no sand
    say("soft shore: land won m2", round(land.difference(AREA.difference(drawn_sea)).area), "lost", round(sea.intersection(AREA).difference(drawn_sea).area))
    h, upper, stairs, survey, raw, flown = terrain(sea, osm)
    bores = underpass.bores(osm, survey)
    say("terrain", h.shape, round(float(h.max()), 1), "m; land km2", round(land.area / 1e6, 2))

    decks = bridges(osm, h, flown)
    say("bridges", len(decks))
    deck_all = union([d["outline"] for d in decks])

    # Surfaces, low to high priority.
    low, green, street_green, hard, base_cars, rough_cars = [], [], [], [], [], []
    for t, g in osm.areas:
        c = osm_area_class(t)
        if c is not None and t.get("natural") not in ("coastline", "water"):
            low.append((c, g))
    low.sort(key=lambda e: (e[0] in HARD, -e[1].area))
    low += [(SAND, p) for p in new_sand] + [(SAND, p) for g in strips for p in polys(g)]
    low += given("BASE")  # where the map calls a garden an asphalt yard, or says nothing
    courts_ = union([g for t, g in osm.areas if (t.get("leisure") == "pitch" or sports.is_track(t)) and osm_area_class(t) != GRAVEL])
    carriageway, bays, register = [], [], load("YLRE_Katu_ja_viherosat_kaikki_alue")
    # Cycle lanes painted on the carriageway are part of it: no kerb runs between them and the cars.
    asphalt = union([g for p, g in register if p["paatyyppi"] == "Ajorata" and p["alatyyppi"] != "Koroke"])
    painted = [clean(g) for p, g in register if p["alatyyppi"] == "Pyöräilyalue/kaista" and p.get("materiaali") != "Noppakivi" and clean(g).boundary.intersection(asphalt.buffer(0.15)).length > 0.15 * g.length]
    cycle_lanes = union(painted)
    for p, g in register:
        c = ROAD if p["alatyyppi"] == "Pyöräilyalue/kaista" and any(q.equals(clean(g)) for q in painted) else ylre_class(p)
        if c is None:
            continue
        g = clean(g)
        if not HOME and p["alatyyppi"] == "Tonttiliittymä" and g.buffer(-0.6).is_empty:
            continue  # the mouth of a drive so shallow that it is only a bulge in the kerb
        if c in (GRAVEL, SAND, LAWN, MEADOW):
            g = clean(g.difference(courts_))  # the city calls pitches gravel, or whatever lies round them; the map knows turf from asphalt
        if c == GRAVEL and p["alatyyppi"] == "Puistokäytävät" and p.get("yllapidon_taso_selite") == "Maisemaniitty":
            # Old stone-dust tracks across a meadow: grass has taken their sides back.
            green.append((MEADOW, g))
            g = clean(g.buffer(-1.05).buffer(0.1))
        if p["paatyyppi"] == "Ajorata" and p["alatyyppi"] != "Koroke" or c == ROAD:
            carriageway.append(g)
        if p["alatyyppi"] == "Pysäköintialue" or p["paatyyppi"] == "Ajorata" and p["alatyyppi"] != "Koroke" and c == COBBLE:
            bays.append(g)  # and the paved ring inside a roundabout, for long vehicles only
        (hard if c in HARD else street_green if p.get("aluetieto") == "Katu" else green).append((c, g))
    hard.sort(key=lambda e: e[0] == ROAD)
    paved = union([g for _, g in hard])
    near_paved = paved.buffer(2.5)
    solid = union([g for t, g in osm.areas if t.get("building") not in (None, "no")])
    still = {n for w in osm.ways if w["t"].get("bridge") not in (None, "no") or w["t"].get("tunnel") not in (None, "no") for n in w["nodes"]}
    drawn = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"]["highway"] != "steps" and w["t"].get("area") != "yes"]
    service = STRtree([LineString(w["pts"]) for w in drawn if w["t"]["highway"] == "service"])
    shapely.prepare(solid)
    curves.round_ways(drawn, lambda w: 10 if w["t"]["highway"] in CARS else 5, still, solid)
    ways, drive_ways = [], []
    for w in sorted(osm.ways, key=lambda w: w["t"].get("highway") in CARS):
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or (t.get("area") == "yes" and t["highway"] != "service") or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or t.get("indoor") == "yes" or t["highway"] == "steps" and way_class(t) == WOOD:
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
                if t["highway"] in CARS:
                    (base_cars if c == ROAD else rough_cars).append(g)
                    drive_ways += [g] * (t["highway"] == "service")
    # Where strips meet, corners are rounded: wide ones for cars, small ones for people.
    apart = union([solid, deck_all.buffer(3)] + [b.cut.buffer(3) for b in bores])  # ways at different heights do not meet
    # The measured outlines are a few straight lines too. What a bend gives up goes to its neighbour.
    def beside(pieces, others):
        near = STRtree([g for _, g in others])
        return [(others[int(near.nearest(p.representative_point()))][0], p.buffer(0.01)) for p in pieces]
    cars_only = union(carriageway)
    # Where a way of the map goes on from a measured area nothing is rounded off, or crumbs of grass and paving are left lying across it.
    onto = union([apart, union([g for _, g in ways]).intersection(paved)])
    # The mouths of drives stand out from the pavement on purpose.
    mouths_ = None if HOME else union([clean(g).buffer(-0.05) for p, g in register if p["alatyyppi"] == "Tonttiliittymä"])
    with ProcessPoolExecutor(2) as pool:
        (wider, narrower), (more, less) = pool.map(curves.ease_outline, (cars_only, paved), (12, 6), (onto, onto), (not HOME, not HOME), (None, mouths_))
    crumbs = beside(narrower, [e for e in hard if e[0] != ROAD] + ([] if HOME else street_green + green))
    if not HOME:  # with nothing beside it, it is part of the garden there
        known = STRtree([g for c, g in hard + street_green + green if c != ROAD])
        crumbs = [(c if len(known.query(p, predicate="dwithin", distance=0.3)) else YARD, p) for c, p in crumbs]
    hard += beside(more, hard) + [(ROAD, p) for p in wider]
    bends = beside(less, street_green + green)
    carriageway = [cars_only.union(union(wider)).difference(union(narrower))]
    say("eased outlines", len(wider), len(narrower), len(more), len(less))
    measured = union([g for c, g in hard])
    cars, all_ways = union(carriageway + base_cars), union([g for _, g in ways] + [measured])
    with ProcessPoolExecutor(2) as pool:
        turns = [pool.submit(curves.corners, *job) for job in ((cars, 4.0, apart), (all_ways, 1.6, apart))]
        fresh, small = ([p for p in polys(union(t.result()).difference(measured)) if p.area > least] for t, least in zip(turns, (0.08, 0.12)))
    slits = curves.slits(all_ways, apart)
    # What bends gave up is paved again where the corner of a drive needs it.
    turned = union(fresh + base_cars)
    shapely.prepare(turned)
    crumbs, bends = ([(c, q) for c, p in part for q in ([p] if not turned.intersects(p) else polys(p.difference(turned))) if not q.buffer(-0.04).is_empty] for part in (crumbs, bends))
    hard += crumbs
    # Bare rock: the drawn areas say roughly where, the shape of the ground says exactly.
    drawn = union([g for c, g in low + green if c == ROCK and g.area > 60]).intersection(land)
    k = np.arange(2 * HALF) - HALF + 0.5
    px, pz = np.meshgrid(k, k)
    shapely.prepare(drawn)
    field = outcrops.bareness(survey, shapely.contains_xy(drawn, px, pz), shapely.contains_xy(land, px, pz))
    wild = union([drawn] + [g for c, g in low + green if c in (FOREST, MEADOW)])
    tended = union([g for c, g in green if c not in (FOREST, MEADOW, ROCK)] + [g for c, g in low if c in HARD | {SAND, LAWN, PLANTS} and g.area < 40000] + [solid.buffer(1.5)] + [s.EDGE.buffer(12) for s in SITES])
    bare = union(outcrops.outlines(field, -HALF + 0.5, -HALF + 0.5)).intersection(drawn.buffer(18)).intersection(wild).difference(tended)
    # Banks of blasted stone have the shape of bare rock in the survey, but are heaps: no smooth backs there, only stones upon stones.
    rubble = union([Polygon(p) for p in given("RUBBLE")])
    bare = bare.union(union([Polygon(p) for p in given("ROCKS")]).intersection(land)).difference(rubble.buffer(1)).difference(union([Polygon(p) for p in given("MADE")]))
    # The slope below the end of Lauttasaari bridge is set with stone down to the water; the strip of rock drawn along its foot is part of it.
    pitched = box(836, -523, 858, -509).intersection(land) if HOME else Polygon()
    bare = bare.difference(pitched)
    keep = [(ROCK, g.difference(pitched)) for c, g in low + green if c == ROCK and g.area <= 60] + [(PAVER, p) for p in polys(pitched.difference(measured))]
    low, green = ([(FOREST if c == ROCK else c, g) for c, g in layer] for layer in (low, green))
    green += keep + [(ROCK, p) for p in polys(bare) if p.area > 1.5]
    say("bare rock m2", round(drawn.area), "->", round(bare.area))
    say("rounded corners", len(fresh), len(small))
    kinds = STRtree([g for _, g in ways])
    ways = [(ways[int(kinds.nearest(p.representative_point()))][0], p) for p in small + slits] + ways + [(ROAD, p) for p in fresh]
    base_cars += fresh
    road = union(carriageway + base_cars)
    drivable = carriageway[0].union(union(base_cars + rough_cars).difference(measured))
    # A thin granite kerb where the measured carriageway ends.
    # Hairline gaps between measured pieces are closed first, or a kerb would run along them down the road.
    # A bridge carries the road on, so none runs across its ends or lies under them. Roads below it keep theirs.
    ends = union([d["outline"].difference(d["body"]) for d in decks])
    onward = [deck_way(w).buffer(way_width(w["t"]) / 2, cap_style="flat").intersection(ends.buffer(1.5)) for d in decks for w in d["ways"] if w["t"]["highway"] in CARS]
    # It follows the rounded corners where streets meet, but not those of drives.
    side = STRtree(drive_ways)
    round_corners = [p for p in fresh if p.dwithin(cars_only, 0.05) and not len(side.query(p, predicate="dwithin", distance=0.05))]
    kerb = union(carriageway + onward + round_corners).buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre")
    # Patches of carriageway behind the pavement are the mouths of drives: nobody lays a kerb across those.
    kerb = union([p for p in polys(kerb) if p.area > 150 or p.area > 60 and not len(service.query(p, predicate="intersects"))])
    mouths = [(int(way_class(b.ways[0]["t"])), b.rect(s0, s1, b.w / 2)) for b in bores for s0, s1 in ((-3.2, 0), (b.len, b.len + 3.2))]
    # Ways that merely touch it do not shave it thinner: the line is opened only where one goes well over it.
    crossing = union([g for _, g in ways + mouths]).buffer(0.2, join_style="mitre").buffer(-0.2, join_style="mitre")
    # Nor does any run between the measured carriageway and asphalt that goes on beside it, as where two roads part.
    inside = union([kerb, *base_cars, *rough_cars]).buffer(0.05, join_style="mitre").buffer(-0.24, join_style="mitre")
    kerb = kerb.boundary.difference(kerb.boundary.intersection(crossing.buffer(-0.17).union(inside)).buffer(0.2))
    kerb_lines = shapely.line_merge(kerb.difference(deck_all.intersection(ends.buffer(5))))
    kerb = kerb_lines.buffer(0.13, cap_style="flat")
    # Where drives cross it, crumbs of kerb would be left lying on the asphalt.
    kerb = union([p for p in polys(kerb) if p.area > 0.8]).difference(union([Polygon(p) for p in given("KERBLESS")] + [g for c, g in sights.GROUND if c in HARD and not HOME]))
    say("surfaces", len(low), len(green), len(hard), "osm ways", len(ways))

    bldg, footprints = building_list(osm, land)
    say("buildings", len(bldg))
    solid_all = solid
    solid = [clean(Polygon(b["p"], b.get("i", []))) for b in bldg if b.get("lo", 0) < 2.5]
    nodes, edges = graph(osm, decks, sea, solid, bores)
    say("road graph", len(nodes), len(edges))
    # Houses in gardens: what their roofs are, and which way the street lies. Without the photo nothing of this is known, and all stays as the register has it.
    image, homes = None if HOME else plots.photo(), plots.Villas(bldg)
    door_paths = []
    if image is not None:
        say("roofs by the photo: tiled", *plots.roofs(bldg, eaves, image, homes), "flat instead of pitched")
        say("houses that know their street", plots.fronts(bldg, [LineString(e["p"]) for e in edges if e["k"] in driving.STREETS or e["k"] == "service"], homes))
        say("groups of houses alike", plots.alike(bldg))
        on_plots, unkerbed = plots.drives([(p, clean(g)) for p, g in register], edges, homes)
        kerb = union([p for p in polys(kerb.difference(on_plots)) if p.area > 0.3])
        fences_ = [(kind, LineString(w["pts"])) for w in osm.ways if (kind := {"retaining_wall": "wall", "fence": "fence", "hedge": "hedge", "wall": "wall"}.get(w["t"].get("barrier")))] + [(b["k"], LineString(b["p"])) for b in given("BARRIERS")]
        own_plots = [Polygon(p) for p in given("OWN_PLOTS")]
        calm = ndimage.gaussian_filter(raw, 0.8)
        door_paths, told = plots.front_paths([b for b in bldg if not any(p.intersects(Polygon(b["p"])) for p in own_plots)], union([all_ways, *fresh]), solid, sea, fences_,
                                             lambda x, z: ndimage.map_coordinates(calm, [np.asarray(z) + HALF - 0.5, np.asarray(x) + HALF - 0.5], order=1, mode="nearest"), (PAVER, GRAVEL, YARD_ASPHALT))
        say("paths to front doors", told)
    on_ground = union([w for w in [road]]).difference(deck_all)
    paint = markings(osm, on_ground, deck_all)
    # Beside a cycle lane a line, broken where cars have to use the lane to pass each other.
    for g in painted:
        for q in shapely.get_parts(g.boundary.intersection(asphalt.buffer(0.15)).simplify(0.1)):
            narrow = asphalt.intersection(q.interpolate(0.5, normalized=True).buffer(4)).area < 26
            paint += [substring(q, s, min(s + 1, q.length)).buffer(0.05, cap_style="flat") for s in np.arange(0.5, q.length, 2)] if narrow else [q.buffer(0.05, cap_style="flat")] if q.length > 2 else []
    if not HOME:
        setts = union([g for c, g in hard if c == COBBLE]).buffer(0.3)  # that line is on asphalt or slabs, never on the strip of setts beside them
        paint += [q for g in plots.halves(osm) for q in polys(g.difference(road).difference(setts)) if q.area > 0.4]
    say("markings", len(paint))
    if not HOME:
        low = shore_gaps(land, sea, low + green) + low
    sandy = union([g for c, g in low + green if c == SAND])
    stony, strand = stony_shore(sea, wild, union([all_ways.buffer(3.5), solid_all.buffer(4), sandy.buffer(4), bare.buffer(0.5), deck_all.buffer(3)]))
    strand = union([strand.intersection(wild), rubble.intersection(land)]).difference(union([all_ways.buffer(1), bare]))
    for g in polys(rubble.intersection(land)):
        for q in np.arange(0.5, 12, 0.6):
            for ring in shapely.get_parts(sea.buffer(q).boundary.intersection(g)):
                if ring.geom_type == "LineString" and ring.length > 4:
                    stony.append([(round(p.x, 1), round(p.y, 1)) for p in (ring.interpolate(d) for d in np.arange(0, ring.length, 2.0))])
    if not HOME:  # beds drawn side by side do not quite meet
        green, street_green = ([(c, g.buffer(0.06, join_style="mitre") if c in (LAWN, MEADOW, PLANTS, FOREST) else g) for c, g in part] for part in (green, street_green))
    say("stony shore m", round(sum(LineString(q).length for q in stony)), "m2", round(strand.intersection(land).area))
    layers = [(YARD, AREA)] + low + green + street_green + [(c, g) for c, g, *_ in door_paths] + [(GRAVEL, p) for p in polys(strand)] + [(PAVER, g) for g in lauttis.PAVED] + ways + hard + bends + [(PAVER, g) for g in lauttis.SQUARE] + [(GRAVEL, manor.GARDEN), (PAVER, manor.SLABS)] + bjerges.GROUND + church.GROUND + (sights.GROUND if HOME else [(c, g.buffer(0.06, join_style="mitre") if c == LAWN else g) for c, g in sights.GROUND]) + cafe.GROUND + brook.GROUND + mouths + landings(decks) + open_shore(osm) + [(KERB, g) for g in polys(kerb)] + [(PAINT, p) for p in paint]
    if not HOME:
        layers = no_scraps(layers, deck_all.buffer(3))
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

    # A line painted on a pavement is no carriageway: wheels would dip by the height of a kerb there.
    pz, px = np.nonzero(surface == PAINT)
    carriageway = union([road, deck_all]).buffer(0.3)
    shapely.prepare(carriageway)
    off = ~shapely.contains_xy(carriageway, px - HALF + 0.5, pz - HALF + 0.5)
    surface[pz[off], px[off]] = PATH

    # Whole-map class polygons, for scattering plants.
    classes = {c: MultiPolygon([p for t in tiles if c in t[3] for p in polys(t[3][c])]) for c in PLANTED}
    hard_all = union([g for c, g in hard] + [g for _, g in ways] + [deck_all] + [g for _, g, *_ in door_paths])
    trees = plants(classes, footprints, hard_all, surface, h)
    # The register and the road lines disagree by a metre here and there: nobody rides through a trunk.
    lines = STRtree([LineString(e["p"]) for e in edges])
    trees_room = None if HOME else riding_room(edges, 0.35)
    if trees_room is not None:
        shapely.prepare(trees_room)
    trees = [u for t in trees for u in [behind_kerb(t, surface, lines, trees_room)] if u]
    trees = [t for t in trees if t[2] in ("bush", "log") or not len(lines.query(Point(t[0], t[1]), predicate="dwithin", distance=1.1))]
    if door_paths:
        laid = STRtree([g for _, g, *_ in door_paths])
        trees = [t for t in trees if not len(laid.query(Point(t[0], t[1]), predicate="dwithin", distance=0.6 if t[2] == "bush" else max(0.4, t[3] / 2) if t[2] == "log" else 0.45))]
    if HOME:
        trees = [t for t in trees if all(math.hypot(t[0] - x, t[1] - z) > 2 for x, z in lauttis.PLANTERS)]
        trees += [[x, z, "pine", 2.6] for x, z in lauttis.PLANTERS]
        trees += [[*t] for t in manor.TREES if all(u[2] == "bush" or math.hypot(u[0] - t[0], u[1] - t[1]) > 3 for u in trees)]
        trees = [t for t in trees if not bjerges.PLOT.contains(Point(t[0], t[1]))] + [[*t] for t in bjerges.TREES]
    trees = [t for t in trees if all(math.hypot(t[0] - x, t[1] - z) > r + (0 if t[2] == "bush" else 0.6) for x, z, r in sights.CLEAR + church.CLEAR)] + [[*t] for t in sights.TREES]
    trees = [[q.x, q.y, *t[2:]] if q.x != t[0] else t for t in trees if (q := ashore(Point(t[0], t[1]), land, []))]
    shaped = union([b.rect(-underpass.REACH, b.len + underpass.REACH, b.w / 2 + 1.2) for b in bores])
    trees = [t for t in trees if not shaped.contains(Point(t[0], t[1]))]
    if HOME:
        trees = [t for t in trees if brook.LINE.distance(Point(t[0], t[1])) > 1.7 and brook.DECK.distance(Point(t[0], t[1])) > 1.6] + [[*t] for t in brook.TREES]
        trees = [t for t in trees if cafe.DECK.distance(Point(t[0], t[1])) > 0.6 and not Polygon(cafe.OUTLINE).buffer(0.6).contains(Point(t[0], t[1]))] + [[*t] for t in cafe.TREES]
    say("trees and bushes", len(trees))

    centres = np.arange(2 * HALF) - HALF + 0.5
    shapely.prepare(strand)
    paved_ = np.isin(surface, list(HARD)) & ~((surface == GRAVEL) & shapely.contains_xy(strand, *np.meshgrid(centres, centres)))
    built = paved_ | (surface >= SOLID)
    # The two levels at Lauttis and the manor, and what lies below bridges, keep to the calm coarse grid they were drawn for.
    by_hand = np.zeros((2 * HALF, 2 * HALF), np.float32)
    for g, fade in [(s.EDGE.buffer(16).union(s.UPPER), 8) for s in SITES] + [(deck_all.buffer(2), 3)]:
        for p in polys(g):
            x0, z0, x1, z1 = (int(math.floor(v)) for v in p.buffer(fade).intersection(AREA).bounds)
            part = by_hand[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF]
            px, pz = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(z0, z1) + 0.5)
            shapely.prepare(p)
            t = np.clip(1 - shapely.distance(p, shapely.points(px, pz)) / fade, 0, 1)
            np.maximum(part, t * t * (3 - 2 * t), out=part)
            built[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF] |= t >= 1
    drawn_walls = [w for w in osm.ways if w["t"].get("barrier") in ("wall", "retaining_wall") and np.all(np.abs(w["pts"]) < HALF - 6) and not LineString(w["pts"]).within(MAPPED_WALLS)]
    h, cells, blocks, cuts, cut_cells, drops, moved, fine = fine_heights(raw, survey, h, paved_, built, by_hand, bores, surface == WATER, edges, surface, [w["pts"] for w in drawn_walls], decks, sea, sandy, (lambda p: homes.stuff(p) is not None) if image is not None else lambda p: False, [] if HOME else lines_of(kerb_lines))
    for w, p in zip(drawn_walls, moved):
        w["pts"] = p
    faces = STRtree([LineString(p) for p in [*drops, *moved] if len(p) > 1])
    trees = [t for t in trees if not len(faces.query(Point(t[0], t[1]), predicate="dwithin", distance=0.5 if t[2] == "bush" else 0.8))]
    say("cells with fine heights", len(cells))
    under = []
    for b, (ya, yb, top, over) in zip(bores, cuts):
        strips = b.strips([(int(way_class(w["t"])), way_width(w["t"])) for w in b.ways])
        under.append({"a": [*np.round(b.at(0), 2), round(ya, 2)], "b": [*np.round(b.at(b.len), 2), round(yb, 2)], "w": b.w, "c": round(top, 2), "s": strips, "h": sorted(over.items())})

    heights = np.round((h + 5) * 500).astype(np.uint16)  # 2 mm steps from -5 m

    deck_out = []
    for d in decks:
        # A footbridge of planks is planks from edge to edge.
        base = WOOD if all(way_class(w["t"]) == WOOD for w in d["ways"]) else PATH
        inside = [(base, d["outline"])]
        # Main roads: one carriageway with a line along each side, and a kerb between it and the paths.
        main = [w for w in d["ways"] if w["t"]["highway"] == "secondary"]
        lined, carriageway = [], []
        if main:
            whole = union([onwards(deck_way(w), 3).buffer(way_width(w["t"]) / 2, cap_style="flat") for w in main]).buffer(1.2, join_style="mitre").buffer(-1.05, join_style="mitre")
            carriageway = [(KERB, whole.buffer(0.3, join_style="mitre")), (ROAD, whole)]
            # Along the sides only: a line across the end would tell everyone to stop.
            lined = [(PAINT, side.buffer(0.06, cap_style="flat")) for w in main for o in (-1, 1) for side in shapely.get_parts(deck_way(w).parallel_offset(way_width(w["t"]) / 2 - 0.12, "left" if o < 0 else "right"))]
        for w in sorted(d["ways"], key=lambda w: (w["t"]["highway"] in CARS)):
            if w["t"]["highway"] in CARS:
                inside += carriageway  # over the paths, under the lanes
                carriageway = []
            ext = deck_way(w)
            # On past the end of the deck, which cuts it: no path or kerb is left lying across the road there.
            inside.append((way_class(w["t"]), onwards(ext, 3).buffer(way_width(w["t"]) / 2, cap_style="flat")))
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

    lamps, hung, benches, bins, shelters = [], [], [], [], []
    for layer in ("YLRE_Katuosat_piste", "YLRE_Viherosat_piste"):
        for p, g in load(layer):
            target = {"Valaisimet": lamps, "Kiintopenkki": benches, "Jäteastiat": bins, "Pysäkkikatos": shelters}.get(p["alatyyppi"])
            if target is lamps and "riippuva" in (p.get("materiaali") or ""):
                target = hung  # on a wire over the street, without a post of its own
            if target is not None and AREA.contains(g):
                target.append(g)
    # Several bins round one bench in the register: one is enough.
    bins = [p for k, p in enumerate(bins) if all(p.distance(q) > 6 for q in bins[:k])]
    have = STRtree(lamps + hung)
    lamps += [p for t, p in osm.nodes if t.get("highway") == "street_lamp" and AREA.contains(p) and not len(have.query(p, predicate="dwithin", distance=5))]
    lamps += [Point(p) for p in given("LAMPS")]
    lamps = [q for p in lamps if not any(math.dist(p.coords[0][:2], l) < 1.5 for l in given("NO_LAMPS")) and (q := ashore(p, land, [deck_all, *piers]))]
    road_tree = STRtree([LineString(e["p"]) for e in edges])
    lines = [LineString(e["p"]) for e in edges]

    streets = [LineString(e["p"]) for e in edges if e["k"] in driving.STREETS and "d" not in e and not e.get("t")]
    street_tree = STRtree(streets)

    def facing(p, tree=road_tree, lines=lines):
        """Direction from p to the nearest road or path, so lamps and benches face it; shelters look at streets only."""
        q = lines[tree.nearest(p)]
        n = q.interpolate(q.project(p))
        return [round(p.x, 1), round(p.y, 1), round(math.atan2(n.x - p.x, n.y - p.y), 2)]

    def gates(line):
        """Openings where a road or path crosses a fence or wall, also at a point where one stretch of road ends and the next begins."""
        found = [edges[k] for k in road_tree.query(line, predicate="crosses" if HOME else "intersects") if not edges[k].get("t")]
        return union([p.buffer(e["w"] / 2 + 0.35) for e in found for p in shapely.get_parts(line.intersection(LineString(e["p"])))])

    # Bridges have railings of their own.
    for e in edges:
        if HOME and "d" not in e and LineString(e["p"]).length < 6 and brook.DECK.buffer(0.6).contains(LineString(e["p"]).interpolate(0.5, normalized=True)):
            e["d"] = len(deck_out)
    if HOME:
        deck_out.append(brook.deck)
    on_decks = union([d["body"].buffer(0.5) for d in decks] + [d["outline"].buffer(-0.5) for d in decks])
    barriers = [{"k": "hedge", "p": [list(p) for p in line], "h": h} for line, h in manor.HEDGES] + [{"k": "rail", "p": [list(p) for p in church.RAIL]}] * HOME + given("BARRIERS")
    for w in osm.ways:
        kind = w["t"].get("barrier")
        kind = {"retaining_wall": "wall", "guard_rail": "rail", "handrail": "rail"}.get(kind, kind)
        if kind in ("fence", "hedge", "wall", "rail") and w["id"] not in brook.FENCES | sights.OWN_FENCES and np.all(np.abs(w["pts"]) < HALF) and not LineString(w["pts"]).within(MAPPED_WALLS):
            for piece in lines_of(LineString(w["pts"]).difference(shaped).difference(on_decks).difference(gates(LineString(w["pts"])))):
                barriers.append({"k": kind, "p": np.round(np.array(piece.coords), 2).tolist(), **({"h": num(w["t"]["height"])} if num(w["t"].get("height")) else {})})

    if not HOME:
        barriers = out_of_road(barriers, on_ground, riding_room(edges), given("BARRIERS"))
    if image is not None:
        for b in barriers:
            if b["k"] == "wall" and "m" not in b and (m := homes.stuff(b["p"])):
                b.update({"m": m, "h": b.get("h") or round(0.7 + 0.8 * plots.chance(*b["p"][0], 2), 2)})
        register = [(p, clean(g)) for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue")]
        more, told, holes = plots.frontage(register, homes, [LineString(b["p"]) for b in barriers] + [LineString(p) for p in drops], [(LineString(e["p"]), e["w"]) for e in edges if not e.get("t")] + [(line, w) for *_, line, w in door_paths],
                                    union([footprints.buffer(0.8), sea.buffer(3), deck_all.buffer(6)]), image, union([Polygon(p) for p in given("OWN_PLOTS")]), len(barriers))
        barriers = [q for b in barriers for q in ([b] if not any(h.intersects(LineString(b["p"])) for h in holes) else [{**b, "p": np.round(shapely.get_coordinates(p), 2).tolist()} for p in lines_of(LineString(b["p"]).difference(union(holes))) if p.length > 0.4])]
        more = out_of_road(more, on_ground, riding_room(edges), [])
        barriers += more
        # Hedges and fences are open where a path to a front door goes through.
        gaps = union([line.buffer(w / 2 + 0.15, cap_style="flat") for *_, line, w in door_paths])
        shapely.prepare(gaps)
        barriers = [q for b in barriers for q in ([b] if b["k"] not in ("hedge", "fence") or not gaps.intersects(LineString(b["p"])) else
                                                  [{**b, "p": np.round(shapely.get_coordinates(p), 2).tolist()} for p in lines_of(LineString(b["p"]).difference(gaps)) if p.length > 0.8])]
        say("villa fronts m", told, "gates", sum(b["k"] == "gate" for b in more))
        grown = STRtree([LineString(b["p"]) for b in barriers if b["k"] != "gate"])
        trees = [t for t in trees if not len(grown.query(Point(t[0], t[1]), predicate="dwithin", distance=max(0.9, t[3] / 2) if t[2] == "log" else 0.9 if t[2] == "bush" else 0.4))]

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
    parked = car_parks.parked(aisles, edges, degree, surface, HALF, trees, [(p.x, p.y) for p in lamps + bins + benches + shelters] + [c[:2] for c in sights.CLEAR], [LineString(b["p"]) for b in barriers], [b["p"] + b["p"][:1] for b in bldg], solid + list(getattr(cycle_lanes, "geoms", [cycle_lanes])) + [Point(x, z).buffer(r + 0.3) for x, z, r, *_ in stacks], lambda x, z: float(height_at(h, x, z)))
    # None stands across a wall or on a bank.
    level = lambda c: (lambda y: max(y) - min(y) < 0.9)([float(fine[int(round(z)) + HALF, int(round(x)) + HALF]) for x, z in car_parks.box(*c[:3])])
    parked = [c for c in parked if level(c) and not len(faces.query(Polygon(car_parks.box(*c[:3])), predicate="intersects"))]
    courts = yards.collect(osm.areas)
    flights = steps.collect(osm.ways, way_width, AREA.buffer(-3).difference(sea), [s.EDGE.buffer(3).union(s.UPPER) for s in SITES] + [church.AREA.buffer(3), bjerges.PLOT.buffer(1), sights.TOWER, deck_all] + [Polygon(p) for p in given("OWN_PLOTS")], [Polygon(b["p"]) for b in bldg], stairs, say)
    parked = yards.off_cars(parked, courts)
    say("parked cars", len(parked))
    driving.lay(edges, drivable, union([cycle_lanes] + bays), [Polygon(car_parks.box(x, z, a, 0.2)) for x, z, a, _ in parked] + [Point(t[0], t[1]).buffer(0.35) for t in trees if t[2] != "bush"] + [LineString(b["p"]).buffer(0.2) for b in barriers if b["k"] != "gate"], say)

    places = [{"n": t["name"], "x": round(p.x, 1), "z": round(p.y, 1), "k": t.get("place") or t.get("natural") or t.get("railway") or t.get("highway") or t.get("shop") or t.get("amenity") or ""}
              for t, p in osm.nodes if t.get("name") and AREA.contains(p) and (t.get("place") or t.get("natural") or t.get("railway") in ("station", "tram_stop"))]

    shore = [ring_ for p in polys(land) for ring_ in [p.exterior, *p.interiors]]
    shore = [np.round(np.array(r.simplify(0.04 if sandy.dwithin(r, 1) else 0.15).coords), 2).tolist() for r in shore if r.length > 8]
    world = {
        "area": ID, "half": HALF, "grid": GRID, "tile": TILE, "tiles": rows, "origin": [E0, N0],
        "buildings": bldg, "bridges": deck_out, "nodes": nodes, "edges": edges, "trees": trees,
        "piers": [ring(p) for p in piers], "lamps": [facing(p) for p in lamps], "benches": [facing(p) for p in benches],
        "bins": [[round(p.x, 1), round(p.y, 1)] for p in bins], "shelters": [facing(p, street_tree, streets) for p in shelters], "hung": [facing(p, street_tree, streets)[:2] for p in hung],
        "cars": parked, "barriers": barriers, "yards": courts, **mats, "steps": flights, "stacks": stacks, "places": places, "shore": shore, "stony": stony, **({"brook": brook.COURSE} if HOME else {}),
        "upper": {"o": [s.UPPER.exterior.coords[:-1] for s in SITES], "h": sorted(upper.items())}, "stairs": stairs, "floors": cafe.FLOORS + given("FLOORS"), "under": under, "far": far.build(say), "block": lauttis.BLOCK + manor.BLOCK + bjerges.BLOCK + church.BLOCK + given("BLOCK"), "drops": drops, **({"flush": given("KERBLESS") + unkerbed} if image is not None else {}),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ground.bin.gz.new").write_bytes(gzip.compress(struct.pack("<II", *heights.shape) + heights.tobytes() + b"\0" * (-heights.nbytes % 4) + surface.tobytes() + struct.pack("<I", len(cells)) + cells.tobytes() + blocks.astype("<i2").tobytes() + cut_cells + bytes(blob), 9))
    (OUT / "world.json.gz.new").write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False, default=float).encode(), 9))
    for name in ("ground.bin.gz", "world.json.gz"):  # both change at once, for a game that is running
        (OUT / f"{name}.new").replace(OUT / name)
    for p in sorted(OUT.glob("*.gz")):
        say(p.name, p.stat().st_size // 1024, "kB")


if __name__ == "__main__":
    main()
