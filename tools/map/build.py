"""Turn the cached open data into the game's map files in public/map.

    uv run tools/map/build.py

ground.bin.gz  terrain heights and a 1 m surface grid, plus what is seen of the ground from afar.
tiles/         for each tile a flat (x, z) triangle mesh per surface class, fetched when the player comes near.
               The mesh is cut along the terrain grid, so the game can drape it exactly (see tiles.py).
world.json.gz  buildings, bridges, roads, trees, furniture, names.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "contourpy", "shapely>=2.1", "pyproj", "tifffile", "imagecodecs", "pillow"]
# ///
import gzip
import json
import logging
import math
import resource
import struct
import sys
import time
import traceback
import itertools
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module

import numpy as np
import shapely
import tifffile
from pyproj import Transformer
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely import STRtree, affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import linemerge, polygonize, substring, unary_union

import curves
import cars as car_parks
import tiles as tiles_
import facades
import entries
import far
import bays as bays_
import guards
import tidy
import kerbside
import kinds
import lanes as driving
import lights
import outcrops
import passages
import plots
import ponds
import racks as bike_racks
import rails
import roofs as open_roofs
import signals
import sports
import steps
import stops as platforms
import national
import underpass
import wings
import walls
import woods
import yards
from area import CACHE, E0, GRID, HALF, HERE, HOME, ID, KNOWN, N0, OUT, SURVEYED, TILE
from hand import SITES, bjerges, brook, cafe, church, given, lauttis, manor, sights
from nearby import Near, clean, clipped, polys

# Surface classes; the same numbers are used in src/world/surfaces.ts.
YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, KERB, YARD_ASPHALT, REED, WOOD, PAINT, RUBBER = range(18)
HARD = {ROAD, PATH, COBBLE, PAVER, GRAVEL, KERB, YARD_ASPHALT, WOOD, PAINT, RUBBER}
WATER, SOLID = 255, 128  # surface grid: open water; flag for building footprints
PLANTED = (FOREST, YARD, MEADOW, PLANTS)  # surfaces that get trees or bushes
SQUARE = box(-HALF, -HALF, HALF, HALF)
AREA = Polygon(KNOWN) if KNOWN else SQUARE  # what is drawn in full
rng = np.random.default_rng(7)

to_gk = Transformer.from_crs(4326, 3879, always_xy=True)
logging.getLogger("tifffile").setLevel(logging.ERROR)  # it complains of a value for "no data" that nothing here uses
SOURCES = [import_module(s) for s in HERE.sources]  # other cities' data, in the form of Helsinki's


def load(name):
    out = []
    for f in json.loads((CACHE / f"{name}.json").read_text())["features"]:
        if f["geometry"]:
            g = shapely.transform(shape(f["geometry"]), lambda c: np.column_stack([c[:, 0] - E0, N0 - c[:, 1]]))
            out.append((f["properties"], g))
    for s in SOURCES:
        out += s.features(name)
    return out


def lines_of(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "LineString" and p.length > 0.3]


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
MOVED = {8598281: (-0.46, -2.45, 0.5, 1), 23079506: (-0.5, -2.15, 1, 0.85), 411777888: (-0.35, -1.6, 1, 0.4), 30126067: (-0.85, 0.15, 0.5, 0.6)}  # Kaakkurikuja, Viklakuja, the drive to the manor
if not HOME:
    MOVED = given("MOVED") or {}


WIDTHS = {30126067: 4.6} if HOME else given("WIDTHS") or {}  # metres, of ways that are neither tagged nor what their kind would make them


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
        things = json.loads((CACHE / "osm.json").read_text())["elements"]
        kinds.settle([(e["id"], e["tags"]) for e in things if e["type"] != "node" and "tags" in e])
        for e in things:
            t = e.get("tags", {})
            if e["type"] == "node":
                self.nodes.append((t, Point(self.xy([(e["lon"], e["lat"])])[0])))
            elif e["type"] == "way" and len(e.get("geometry", [])) > 1:
                pts = self.xy([(p["lon"], p["lat"]) for p in e["geometry"]])
                nodes = e["nodes"]
                if t.get("oneway") == "-1":  # one-way against its own line
                    pts, nodes, t = pts[::-1], nodes[::-1], {**t, "oneway": "yes"}
                if keep := (given("ENDED") or {}).get(e["id"]):  # it ends sooner than mapped
                    pts, nodes = pts[:keep], nodes[:keep]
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
        # A way mapped as a tunnel that lies wholly below mapped bridges is an open passage: the bridges are its roof.
        if not HOME:
            over = union([LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 1.5, cap_style="flat") for w in self.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH])
            for w in self.ways:
                if w["t"].get("tunnel") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH and LineString(w["pts"]).difference(over).length < 0.1 * LineString(w["pts"]).length:
                    w["t"] = {k: v for k, v in w["t"].items() if k != "tunnel"}
        # Ways through houses are open where the house gets an opening (`passages.cut`); the others the road graph leaves out, as the house stands in their way.
        ways_below = {i for q in given("PASSAGES") for i in q["ways"]}
        for w in self.ways:
            if passages.tagged(w["t"]) or w["id"] in ways_below:
                w["t"], w["through"] = {k: v for k, v in w["t"].items() if k != "tunnel"}, w["t"]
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
    if kind == "secondary_link" and t.get("was") == "primary_link":
        return (lanes or 1) * 3.5 + 1.5
    if underpass.FOUND and kind in ("tertiary", "residential", "unclassified") and t.get("oneway") == "yes" and lanes == 1:
        return 4.5  # one of two carriageways, or a slip road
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
    if sub == "Erotusalue" and "betonikivi" in m:
        return COBBLE  # the narrow strip along a kerb is laid with small concrete setts; large slabs would lie askew in it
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
        if yards.kind(t) == "padel":  # the game lays the court itself, on a slab with grass right up to it (padel.ts)
            return LAWN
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


def passes(line, span):
    """Whether a way really goes below a bridge: it reaches well under the deck, or runs along under its edge. A path that climbs beside the bridge to its end only brushes the edge."""
    return line.intersects(span.buffer(-min(2.2, span.area / span.length))) or line.intersection(span).length > 5


def deck_rests(osm):
    """The ground just beyond each end of a bridge, as wide as the way."""
    return union([LineString([a, a + (a - b) / max(np.linalg.norm(a - b), 1e-6) * 4]).buffer(way_width(w["t"]) / 2 + 0.6, cap_style="square") for w in osm.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH
                   for q in [np.array(w["pts"], float)] for a, b in ((q[0], q[1]), (q[-1], q[-2])) if not any(tuple(a) in (tuple(o["pts"][0]), tuple(o["pts"][-1])) for o in osm.ways if o is not w and o["t"].get("bridge") not in (None, "no"))])


def without_bridges(dem, osm):
    """The survey has some small bridges in it. Where a road goes under one, give the ground the road's own height."""
    spans = [(set(w["nodes"]), LineString(w["pts"]).buffer((max(3, way_width(w["t"])) if w["t"].get("highway") in ROAD_WIDTH else 10) / 2 + 1.5, cap_style="flat")) for w in osm.ways if w["t"].get("bridge") not in (None, "no") and (w["t"].get("highway") or w["t"].get("railway"))]
    tree, taken, low = STRtree([g for _, g in spans]), [], []
    for w in osm.ways:
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or t.get("bridge") not in (None, "no") or t.get("tunnel") not in (None, "no"):
            continue
        line, half = LineString(w["pts"]), way_width(t) / 2 + (9 if t["highway"] in CARS - {"service"} else 3.5)
        for i in tree.query(line, predicate="intersects"):
            nodes, span = spans[i]
            if nodes & set(w["nodes"]) or line.intersection(span).length < 1 or not HOME and not passes(line, span):
                continue
            low.append(line.intersection(span.buffer(SKIRT)).buffer(way_width(t) / 2 + 1, cap_style="flat"))
            # The survey slopes from the deck to the ground some metres out on either side.
            taken.append(line.intersection(span.buffer(SKIRT)).buffer(half, cap_style="flat").intersection(span.buffer(SKIRT)))
    # Underpasses with walls of their own are cut later, from the survey as it is.
    own = underpass.own()
    own = union([LineString(w["pts"]).buffer(14) for w in osm.ways if w["id"] in own])
    filled = []
    # Where paths climb beside a bridge to its end, the way below lies within reach of the ground that carries it: leave that ground out, except on the way below itself.
    rests = Polygon() if HOME else deck_rests(osm).buffer(2.5).difference(union(low))
    for g in polys(union(taken).buffer(5).buffer(-5).difference(rests)):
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
        under = []
        for hz, hx in zip(*(np.array_split(q, len(q) // 500 + 1) for q in np.nonzero(hole))):  # 500 squares at a time: below a long bridge the whole table would not fit in memory
            d = (hx[:, None] - xx) ** 2 + (hz[:, None] - zz) ** 2 + 1.0
            under.append((a[known] / d ** 1.5).sum(1) / (1 / d ** 1.5).sum(1))
        under = np.concatenate(under)
        if np.percentile(a[hole] - under, 80) > 0.8:
            over = a[hole] - under
            a[hole] -= np.where(over > 0.3, over, 0)
            filled.append((round(g.centroid.x), round(g.centroid.y), round(float(np.median(dem[z0 + HALF:z1 + HALF, x0 + HALF:x1 + HALF][hole])), 1)))
    say("bridges taken out of the ground", filled)
    if not HOME:
        say("roads levelled beneath bridges", *beneath(dem, osm, spans, own))


def beneath(dem, osm, spans, own):
    """What the survey still has of a deck, its piers and its banks lies over the road below as a hump. Along each road that passes under, carry its level from one side to the other."""
    tree, count, most = STRtree([g.buffer(4) for _, g in spans]), 0, 0.0
    # Where a deck comes to rest, and the way beyond it: that ground carries the bridge, however near the road below is.
    rests = deck_rests(osm)
    shapely.prepare(rests)
    look = lambda g: ndimage.map_coordinates(dem, [g[:, 1] + HALF - 0.5, g[:, 0] + HALF - 0.5], order=1, mode="nearest")
    for w in osm.ways:
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or t.get("bridge") not in (None, "no") or t.get("tunnel") not in (None, "no"):
            continue
        line = LineString(w["pts"])
        over = [tree.geometries[i] for i in tree.query(line, predicate="intersects") if not spans[i][0] & set(w["nodes"]) and passes(line, spans[i][1])]
        if not over or line.intersects(own):
            continue
        for part in lines_of(line.intersection(union(over))):
            s0, s1 = sorted(line.project(Point(q)) for q in (part.coords[0], part.coords[-1]))
            ends = []
            for near, away in ((s0, -1), (s1, 1)):
                s = near + away * np.arange(1, 9)
                s = s[(s >= 0) & (s <= line.length)]
                q = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
                ends.append(float(np.median(look(q))) if len(q) > 2 and np.abs(q).max() < HALF - 1 else None)
            if ends == [None, None] or s1 - s0 < 1:
                continue
            y0, y1 = (v if v is not None else next(u for u in ends if u is not None) for v in ends)
            half = way_width(t) / 2 + (1.5 if t["highway"] in CARS else 0.8)
            x0, z0, x1, z1 = (int(math.floor(v)) for v in part.buffer(half + 6).bounds)
            x0, z0, x1, z1 = max(-HALF, x0), max(-HALF, z0), min(HALF - 1, x1), min(HALF - 1, z1)
            if x0 >= x1 or z0 >= z1:
                continue
            cells = shapely.points(*np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5))
            along, off = shapely.line_locate_point(line, cells), shapely.distance(part, cells)
            level = np.interp(along, [s0, s1], [y0, y1]) + np.clip(off - half, 0, None) * 0.8
            here = dem[z0 + HALF:z1 + HALF + 1, x0 + HALF:x1 + HALF + 1]
            high = (off < half + 6) & (here > level + 0.25) & ~(shapely.intersects(rests, cells) & (off > half))
            if (high & (off < half)).sum() > 3:
                count, most = count + 1, max(most, float((here - level)[high & (off < half)].max()))
                here[high] = level[high]
    return count, "by up to m", round(most, 1)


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
        if np.abs(g.bounds).max() > HALF - 3:  # a smaller square, for a rehearsal
            continue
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
    for s in given("FLIGHTS"):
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


def put(whole, row, col, part, size):
    """Lay a tile into the whole, as far as it lies inside."""
    r, c = max(0, row), max(0, col)
    here = whole[r:max(r, row + size[0]), c:max(c, col + size[1])]
    here[:] = part if np.ndim(part) == 0 else part[r - row:r - row + here.shape[0], c - col:c - col + here.shape[1]]


def flown_heights(osm):
    """The survey as it was flown, with the bridges in it."""
    n = 2 * HALF
    dem = np.zeros((n, n), np.float32)
    for p in (CACHE / "dem").glob("*.tif"):
        e, nn = map(int, p.stem.split("_"))
        col, row = e - (E0 - HALF), (N0 + HALF) - (nn + 800)
        a = tifffile.imread(p)
        if row <= -800 or col <= -800 or row >= n or col >= n:
            continue  # a tile of a larger square, asked for earlier
        put(dem, row, col, np.float32(-99), (800, 800))
        if a.shape != (800, 800):  # the survey ends inside this tile: the file says where its north-west corner is
            with tifffile.TiffFile(p) as f:
                _, _, _, e, _, _, _, top = f.pages[0].tags["ModelTransformationTag"].value[:8]
            col, row = round(e - (E0 - HALF)), round((N0 + HALF) - top)
        put(dem, row, col, a, a.shape)
    if not HOME:  # at the city's border and on new land the survey says exactly 0 where it knows nothing
        nation = national.ground()
        dem[(dem == 0) & (np.nan_to_num(nation) > 0.3)] = -99
        if underpass.FOUND and not (spans := spans_of(osm)).is_empty:
            # The city's survey has bridges in it, the national one has none. A deck drawn some metres beside itself leaves a strip of it standing across the way below.
            k = np.meshgrid(np.arange(n) - HALF + 0.5, np.arange(n) - HALF + 0.5)
            high = (dem > -50) & (dem - np.nan_to_num(nation, nan=1e3) > 1.5) & shapely.contains_xy(spans.buffer(8), *k)
            on = high & shapely.contains_xy(spans, *k)
            dem[high & ~on] = nation[high & ~on]
            BELOW[:] = [(on, nation[on])]  # the deck itself stays until its height has been read
            say("strips of bridges beside their deck taken out of the ground, m2", int((high & ~on).sum()))
        if underpass.FOUND:
            pits_of_works(osm, dem, nation)
    ways = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"].get("tunnel") in (None, "no") and w["t"]["highway"] != "steps"]
    for s in SOURCES:
        dem = s.heights(dem, spans_of(osm), say, [(w["pts"], way_width(w["t"])) for w in ways if w["t"].get("bridge") in (None, "no")],
                        [g for t, g in osm.areas if t.get("building") not in (None, "no")] + UPSTAIRS,
                        [union([LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + more, cap_style="flat") for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"].get("tunnel") not in (None, "no")]
                               + [g.buffer(3) for t, g in osm.areas if t.get("man_made") == "tunnel" and more > 3]).difference(
                            union([LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 1.5, cap_style="flat") for w in osm.ways if w["id"] in given("BENEATH")])) for more in (10, 1)],
                        [w["pts"] for w in osm.ways if w["t"].get("barrier") == "retaining_wall"] if underpass.FOUND else (), underpass.FOUND)
    return dem


def pits_of_works(osm, dem, nation, least=1.5):
    """Pits and heaps of building works that only the city's survey has. A way that runs evenly in the national model, but over an edge in the city's, tells that the ground has been made good since: there the national model
    counts. Without such a way nobody can tell a pit from a new cutting, and the survey stays. Changes `dem` in place."""
    apart = np.where(dem > -50, np.abs(dem - np.nan_to_num(nation, nan=1e3)), 0)
    label, n = ndimage.label(ndimage.binary_opening((apart > least) & (apart < 50), iterations=2))
    if not n:
        return
    # At bridges and at the mouths of tunnels an edge is real; over a tunnel it is the pit in which that was built.
    half = lambda w: (way_width(w["t"]) if "highway" in w["t"] else 6) / 2 + 8
    built = union([LineString(w["pts"]).buffer(half(w)) if w["t"].get("bridge") not in (None, "no") else union([Point(w["pts"][i]).buffer(half(w) + 6) for i in (0, -1)]) for w in osm.ways
                   if len(w["pts"]) > 1 and any(w["t"].get(k) not in (None, "no") for k in ("bridge", "tunnel"))])
    shapely.prepare(built)
    look = lambda g, p: ndimage.map_coordinates(g, [p[:, 1] + HALF - 0.5, p[:, 0] + HALF - 0.5], order=1, mode="nearest")
    wide, votes, k3 = ndimage.grey_dilation(label, size=(5, 5)), defaultdict(int), np.nan_to_num(nation, nan=-99)
    for w in osm.ways:
        if w["t"].get("highway") not in ROAD_WIDTH or w["t"]["highway"] == "steps" or any(w["t"].get(k) not in (None, "no") for k in ("bridge", "tunnel")) or w["t"].get("indoor") == "yes":
            continue
        l = LineString(w["pts"])
        p = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length, 1.0)))
        p = p[(np.abs(p) < HALF - 2).all(1)]
        if len(p) < 6:
            continue
        i = wide[(p[:, 1] + HALF).astype(int), (p[:, 0] + HALF).astype(int)]
        if not i.any():
            continue
        rise = lambda g: np.abs((v := look(g, p))[np.minimum(np.arange(len(p)) + 2, len(p) - 1)] - v)
        for q in np.unique(i[(i > 0) & (rise(dem) > 1.2) & (rise(k3) < 0.5) & ~shapely.contains_xy(built, p[:, 0], p[:, 1])]):
            votes[int(q)] += 1
    gone = np.isin(label, [q for q in votes])
    if not gone.any():
        return
    size = np.bincount(label.ravel())
    share = np.clip((6 - ndimage.distance_transform_edt(~gone)) / 4, 0, 1) * np.isfinite(nation) * (dem > -50)
    dem += (np.nan_to_num(nation) - dem) * share
    say("pits and heaps of works in the city's survey, the national model instead", len(votes), "m2", int(gone.sum()),
        [(int(c[1]) - HALF, int(c[0]) - HALF, int(size[q])) for q, c in zip(votes, ndimage.center_of_mass(gone, label, list(votes)))][:20])


BELOW = []  # where the city's own survey has a deck, and the national model's ground beneath it


def level_joints(osm, flown, wide=8.0, least=0.3):
    """No road dips and climbs again within 16 m just where a bridge begins: there the coarse model has the bank below the bridge, and the end of the deck would follow it down. Only the survey with bridges in it is changed, upwards."""
    out, count = flown.copy(), 0
    look = lambda p: ndimage.map_coordinates(flown, [p[:, 1] + HALF - 0.5, p[:, 0] + HALF - 0.5], order=1, mode="nearest")
    for w in osm.ways:
        t = w["t"]
        if t.get("bridge") in (None, "no") or t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or (line := LineString(w["pts"])).length < 6:
            continue
        for l in (line, line.reverse()):
            s = np.arange(-min(14.0, l.length), 16.1, 0.5)  # from the deck, across its end, straight on along the road
            end, back = (np.array(l.interpolate(l.length - d).coords[0]) for d in (0, min(3, l.length)))
            u = (end - back) / max(np.linalg.norm(end - back), 1e-6)
            p = np.array([l.interpolate(l.length + v).coords[0] if v <= 0 else end + u * v for v in s])
            if np.abs(p).max() > HALF - 2:
                continue
            for o in np.arange(-way_width(t) / 2 - 1, way_width(t) / 2 + 1.1, 0.5):
                q = p + np.array([-u[1], u[0]]) * o
                y = look(q)
                full = ndimage.grey_closing(y, size=int(2 * wide) * 2 + 1, mode="nearest")
                # Nobody knows a long deck between its ends. Then the road tells, from where it is off the bank, 8 m out: it goes on as steeply as it comes.
                off = s >= 8
                steep = float(np.clip(np.polyfit(s[off], full[off], 1)[0], -0.1, 0.1))
                full = np.where((s > -4) & ~off, np.maximum(full, np.median(full[off]) + steep * (s - 12)), full)
                for (x, z), a, b in zip(q, y, full):
                    if b - a > least:
                        k = int(math.floor(z)) + HALF, int(math.floor(x)) + HALF
                        count += out[k] < b
                        out[k] = max(out[k], b)
    say("dips where bridges begin levelled", count)
    return out


def spans_of(osm):
    """Roughly where bridges are, a little too wide."""
    return union([LineString(w["pts"]).buffer(max(3, way_width(w["t"])) / 2 + 3, cap_style="flat") for w in osm.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH])


def terrain(sea, osm, dem):
    n = 2 * HALF
    if (dem < -50).any():  # the city's survey ends at its border
        k = np.arange(n) - HALF + 0.5
        shore = ndimage.distance_transform_edt(~shapely.contains_xy(sea, *np.meshgrid(k, k)))
        unknown = dem < -50
        inland = ~unknown & (dem > 0.3)
        last = dem[tuple(ndimage.distance_transform_edt(~inland, return_distances=False, return_indices=True))]
        nation = national.ground()
        guess = np.minimum(ndimage.gaussian_filter(last, 6), 0.3 + 0.16 * shore)  # where even the national model has nothing, or only water
        dem = np.where(unknown, np.where(np.isfinite(nation) & (nation > 0.3), nation, guess), dem).astype(np.float32)
    flown = dem.copy()  # with the bridges in it
    for s in SOURCES:
        flown = level_joints(osm, s.with_decks(flown, spans_of(osm), say, underpass.FOUND))
    for on, ground in BELOW:
        dem[on] = ground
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
    stairs += church.STAIRS + given("FLIGHTS")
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
BEND = {"tram": 0.05, "cycleway": 0.12, "service": 0.2, "track": 0.25, "footway": 0.25, "path": 0.35, "pedestrian": 0.2}


def up_on_deck(p, y, decks):
    """Heights `y` along a way as somebody riding it has them: its last metres often lie on the end of a bridge already, and the ground there is far below. Returns them and which points those are."""
    on, y = np.zeros(len(p), bool), y.copy()
    for d in decks:
        nodes = np.array([w["pts"][k] for w in d["ways"] for k in (0, -1)], float)
        for a, side in ((p[0], 1), (p[-1], -1)):
            if np.hypot(*(nodes - a).T).min() > 0.5:
                continue
            here = shapely.contains_xy(d["outline"].buffer(0.8), *p.T)[::side]
            many = len(p) if here.all() else int(np.argmin(here))
            if many:
                run = slice(0, many) if side == 1 else slice(len(p) - many, None)
                axis = np.array([q[:3] for q in d["profile"]], float)
                top = axis[cKDTree(axis[:, :2]).query(p[run])[1], 2]
                if (top - y[run]).max() > 1.2:  # less is the bank that carries the end of the bridge
                    y[run], on[run] = top, True
    return y, on


def rideable(H, edges, cuts, keep, decks=()):
    """Take steps out of the ground along the middle of roads and paths: where a line crosses the edge of a ramp or a wall, it becomes a short slope. Not where `keep` is set."""
    meet = defaultdict(int)
    for e in edges:
        meet[e["a"]] += 1
        meet[e["b"]] += 1
    rails_ = [e for e in edges if e["k"] == "tram"]
    for e in edges:
        if e["k"] == "steps" or "d" in e or e.get("t"):
            continue
        line = LineString(e["p"])
        n = int(line.length / 0.5)
        if n < 8:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, n + 1)))
        y, on = up_on_deck(p, ndimage.map_coordinates(H, [p[:, 1] + HALF, p[:, 0] + HALF], order=1, mode="nearest").astype(float), decks)
        steep = np.abs(np.diff(y)) / (line.length / n)
        most = 0.07 if e["k"] == "tram" else 0.36 if e["k"] == "service" else 0.2 if e["k"] in CARS else 0.6  # paths over rock may be steep; a street climbs one in five at most
        # Nor may it lie across a step or a steep bank: then one half of it would be higher than the other.
        lean = np.zeros(n + 1)
        if e["k"] in CARS or e["k"] == "cycleway":
            u = np.gradient(p, axis=0)
            u /= np.maximum(np.linalg.norm(u, axis=1), 1e-6)[:, None]
            half = max(0.7, e["w"] / 2 - 0.5)
            sides = [ndimage.map_coordinates(H, [p[:, 1] + s * u[:, 0] * half + HALF, p[:, 0] - s * u[:, 1] * half + HALF], order=1, mode="nearest") - y for s in (-1, 1)]
            over = np.where(on, 0, np.maximum(*np.abs(sides)))
            lean = np.clip(ndimage.gaussian_filter1d(ndimage.maximum_filter1d(((over > max(0.3, 0.16 * half)) & (over < 2.5)).astype(float), 9), 2) * 1.3, 0, 1)
        limit = BEND.get(e["k"], 0.09)
        bend = lambda v: np.abs(np.concatenate([np.zeros(10), (lambda g: g[20:] - 2 * g[10:-10] + g[:-20])(ndimage.gaussian_filter1d(v, 2)) / 5, np.zeros(10)])) if n > 24 else np.zeros(n + 1)
        if e["k"] != "tram" and steep.max() < most and bend(y).max() < limit and not lean.any():
            continue
        calm = y
        # Its ends belong to other ways too, unless nothing else comes there.
        rim = np.minimum(np.where(meet[e["a"]] > 1, np.arange(n + 1), 99), np.where(meet[e["b"]] > 1, n - np.arange(n + 1), 99))
        for sigma in (2, 3, 5, 7, 10):
            near = np.clip(ndimage.gaussian_filter1d(ndimage.maximum_filter1d((steep > most * 0.85).astype(float), 2 * sigma + 1), sigma) * 1.4, 0, 1)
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
        if e["k"] == "tram":  # rails.ts evens its rails the same way: the ground has to follow them
            # Where a line is newer than the survey its cuttings are missing: no tram climbs more than some 6 in 100.
            for sigma in (14.0, 24.0, 36.0, 54.0, 80.0):
                more = ndimage.gaussian_filter1d(y, sigma, mode="nearest")
                if sigma > 14 and np.abs(more - y).max() > 3.5:
                    break
                calm = more
                if (np.abs(np.diff(calm)) / (line.length / n)).max() < 0.065:
                    break
        wide = 4.4 if e["k"] == "tram" else 2.6 if calm is base else max(2.6, e["w"] / 2 + 1.6)
        if lean.any():
            wide = max(wide, e["w"] / 2 + 1.2)
        moved = np.flatnonzero((np.abs(calm - y) > 0.01) | (lean > 0))
        if not len(moved):
            continue
        x0, z0 = np.floor(p[moved].min(0) - wide - 1).astype(int) + HALF
        x1, z1 = np.ceil(p[moved].max(0) + wide + 1).astype(int) + HALF
        ii, jj = np.meshgrid(np.arange(max(0, x0), min(2 * HALF, x1) + 1), np.arange(max(0, z0), min(2 * HALF, z1) + 1))
        # Never as a table of all squares by all points: a tram track is kilometres long, and that took 60 GB.
        d, k = cKDTree(p).query(np.stack([ii - HALF, jj - HALF], -1), distance_upper_bound=wide)
        k[k == len(p)] = 0
        w = np.clip((wide - d) / (2.6 if e["k"] == "tram" else 1.4), 0, 1)
        w[keep[jj, ii] | on[k]] = 0
        if e["k"] == "tram" and (beside := [q for q in rails_ if q is not e]):  # two tracks lie three metres apart, each at a height of its own
            pts_ = np.concatenate([shapely.get_coordinates(shapely.segmentize(LineString(q["p"]), 0.5)) for q in beside])
            w *= np.clip(cKDTree(pts_).query(np.stack([ii - HALF, jj - HALF], -1), distance_upper_bound=12)[0] - np.minimum(d, 99) + 0.5, 0, 1)
        for b, a in zip(*np.nonzero(w)):  # not on the other side of a wall
            u, v = int(ii[b, a]), int(jj[b, a])
            if len(q := cuts.near(u, v)) and cuts.hidden(u, v, p[k[b, a], :1] + HALF, p[k[b, a], 1:] + HALF, q)[0]:
                w[b, a] = 0
        here = H[jj, ii]
        H[jj, ii] = here + (calm[k] - here) * (w * w * (3 - 2 * w) * np.maximum(np.clip(np.abs(calm - y) / 0.05, 0, 1), lean)[k])


def even_joints(H, edges, cuts, keep, decks=()):
    """`rideable` leaves the ends of a way alone, since they belong to others too, and very short ways altogether. So a step can be left right where two ways meet: take it out along both."""
    ends = defaultdict(list)
    for i, e in enumerate(edges):
        if e["k"] not in ("steps", "tram") and "d" not in e and not e.get("t"):
            ends[e["a"]].append((i, 1))
            ends[e["b"]].append((i, -1))

    def away(i, side, far=9.0):
        """From the joint along a way, over the next ones if it is short."""
        out, seen = [], set()
        while far > 0.5 and i not in seen:
            seen.add(i)
            p = np.asarray(edges[i]["p"], float)[::side]
            line = LineString(p)
            out += [q for q in shapely.get_coordinates(substring(line, 0, min(far, line.length))) if not out or np.hypot(*(q - out[-1])) > 0.01]
            far -= line.length
            on = [q for q in ends[edges[i]["b" if side == 1 else "a"]] if q[0] != i]
            if far <= 0.5 or len(on) != 1:
                break
            i, side = on[0]
        return np.array(out)

    done = 0
    for near in ends.values():
        if len(near) < 2:
            continue
        arms = [(edges[i]["k"], edges[i]["w"], away(i, side)) for i, side in near]
        for m, (k0, w0, a) in enumerate(arms):
            for k1, w1, b in arms[m + 1:]:
                if len(a) < 2 or len(b) < 2 or np.dot(a[1] - a[0], b[1] - b[0]) > 0:
                    continue  # nobody turns that sharply at speed
                line = LineString(np.vstack([a[::-1], b[1:]]))
                n = int(line.length / 0.5)
                if n < 8:
                    continue
                p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, n + 1)))
                y, on = up_on_deck(p, ndimage.map_coordinates(H, [p[:, 1] + HALF, p[:, 0] + HALF], order=1, mode="nearest").astype(float), decks)
                most = 0.36 if {k0, k1} <= (CARS | {"cycleway", "service"}) else 0.6  # a path that leaves a road down a bank may be steep; evened, the road's own edge would sink
                steep = np.abs(np.diff(y)) / (line.length / n)
                if steep.max() < most:
                    continue
                rim = np.minimum(np.arange(n + 1), n - np.arange(n + 1))
                calm = y
                for sigma in (2, 3, 5, 7):
                    more = y + (ndimage.gaussian_filter1d(y, 2.0 * sigma, mode="nearest") - y) * np.clip(rim / 5, 0, 1)
                    if np.abs(more - y).max() > 1.6:
                        break
                    calm = more
                    if (np.abs(np.diff(calm)) / (line.length / n)).max() < most:
                        break
                if calm is y:
                    continue
                wide = max(w0, w1) / 2 + 1.2
                (x0, z0), (x1, z1) = np.floor(p.min(0) - wide).astype(int) + HALF, np.ceil(p.max(0) + wide).astype(int) + HALF
                ii, jj = np.meshgrid(np.arange(max(0, x0), min(2 * HALF, x1) + 1), np.arange(max(0, z0), min(2 * HALF, z1) + 1))
                d, k = cKDTree(p).query(np.stack([ii - HALF, jj - HALF], -1))
                w = np.clip((wide - d) / 1.4, 0, 1)
                w[keep[jj, ii] | on[k]] = 0
                for r, c in zip(*np.nonzero(w)):  # not on the other side of a wall
                    u, v = int(ii[r, c]), int(jj[r, c])
                    if len(q := cuts.near(u, v)) and cuts.hidden(u, v, p[k[r, c], :1] + HALF, p[k[r, c], 1:] + HALF, q)[0]:
                        w[r, c] = 0
                H[jj, ii] += (calm - y)[k] * (w * w * (3 - 2 * w))
                done += 1
    say("steps where ways meet taken out", done)


def wavy(H, lines):
    """Metres of kerb where the height turns up and down three times or more within some 8 m, by over 2 cm."""
    total = 0
    for line in lines:
        m = int(line.length / 0.5)
        if m < 4:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, m + 1))) + HALF
        y = ndimage.map_coordinates(H, [p[:, 1], p[:, 0]], order=1, mode="nearest").astype(float)
        off = y - ndimage.gaussian_filter1d(y, 3.0, mode="nearest")
        at = np.flatnonzero(np.abs(off) > 0.012)
        turns = np.zeros(m + 1)
        turns[at[1:][np.sign(off[at[1:]]) != np.sign(off[at[:-1]])]] = 1
        total += ((ndimage.uniform_filter1d(turns, 17, mode="constant") * 17 > 2.5) & (ndimage.maximum_filter1d(np.abs(off), 17) > 0.02)).sum() * 0.5
    return total


def even_kerbs(H, lines, surface, cuts, keep):
    """A kerb is laid to a string: along it the ground goes up and down as evenly as the street, whatever the survey says about the bank behind it.

    Where a bank begins right at the kerb, a square metre that the line crosses is half street and half bank, more of the one here and of the other there: the kerb's
    height comes from the street's side then, and the bank rises behind a level shoulder, wide enough that no such square has a part of it."""
    n = 2 * HALF
    get = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest").astype(float)
    OTHERS = [ROAD, PAINT, PATH, COBBLE, PAVER, YARD_ASPHALT, GRAVEL, RUBBER]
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
        # Rock may lean over the edge as drawn: then the street, too, is asked further in.
        inner = get(p - out * 2.6)
        third = get(p - out * 3.9)
        flat = inner + np.clip(inner - third, -0.08, 0.08)
        sheer = ndimage.maximum_filter1d(np.abs(inner - third), 9) < 0.4  # it is plain how high the street is: whatever rises beside it may be cut back
        street = np.where(np.abs(street - flat) > 0.12, flat, street)
        plain = street + np.clip(street - inner, -0.08, 0.08)
        steep = np.clip((ndimage.maximum_filter1d(np.abs(here - plain), 9) - 0.05) / 0.03, 0, 1)
        here = here + (plain - here) * steep
        y0, y1 = soft(street, 6.0) + soft(here - street, 8.0), soft(bank - here, 6.0) / 1.1
        steep = np.maximum(steep, np.clip((np.abs(y1) - 0.12) / 0.06, 0, 1))
        y1 += (np.clip(y1, -0.05, 0.05) - y1) * steep
        fall = soft(here - street, 8.0) / 1.3
        w = np.clip((np.minimum(np.arange(m + 1), m - np.arange(m + 1)) + 1) / 4, 0, 1) * np.clip((0.3 - ndimage.maximum_filter1d(np.abs(y0 - here), 7)) / 0.1, 0, 1)
        nodes = np.unique((np.round(p + HALF).astype(int)[:, None] + np.stack(np.meshgrid(np.arange(-3, 4), np.arange(-3, 4)), -1).reshape(-1, 2)).reshape(-1, 2), axis=0)
        nodes = nodes[(nodes >= 0).all(1) & (nodes <= n).all(1)]
        far, k = cKDTree(p).query(nodes - HALF)
        t = ((nodes - HALF - p[k]) * out[k]).sum(1)
        share = w[k] * np.clip((np.where(t > 0, 2.0 + 0.5 * steep[k], 1.6) - far) / 0.9, 0, 1)
        for (u, v), q, s, o in zip(nodes, k, share, t):
            if s <= 0 or keep[v, u] or len(c := cuts.near(u, v)) and cuts.hidden(u, v, p[q, :1] + HALF, p[q, 1:] + HALF, c)[0]:
                continue
            y = y0[q] + o * (y1[q] if o > 0 else fall[q])
            # Other paving behind the kerb keeps its height.
            other = o > 1 and np.isin(surface[max(0, v - 1):v + 1, max(0, u - 1):u + 1], OTHERS).any()
            room = 0.4 + (0 if other else 6.0 if sheer[q] and y < H[v, u] else 1.6) * steep[q]
            todo.append((v, u, s * np.clip((room - abs(y - H[v, u])) / 0.15, 0, 1), y))
    before = H.copy()
    # Where two kerbs are near each other, each node takes the mean of what they ask for.
    sums, much = np.zeros_like(H, dtype=float), np.zeros_like(H, dtype=float)
    for v, u, s, y in todo:
        sums[v, u] += s * y
        much[v, u] = much[v, u] + s
    share = np.minimum(much, 1)
    H += np.where(much > 0, (sums / np.maximum(much, 1e-9) - H) * share, 0).astype(H.dtype)
    say("kerbs evened, nodes", len(todo), "by up to m", round(float(np.abs(H - before).max()), 2))
    say("kerbs that go up and down, m", round(wavy(before, lines)), "now", round(wavy(H, lines)))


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


def ramps(H, raw, decks, wet, surface):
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
            # The survey may begin to be as high as the deck a metre or two beyond its end.
            first = next((i for i in np.flatnonzero((s[:, 0] >= 0) & (s[:, 0] <= 2.5)) if abs(was[i] - e[2]) <= 0.35), None)
            if first is None or max(was[first] - now[first], np.interp(1, s[:, 0], was - now)) < 0.25:
                continue
            was[:first] = np.maximum(was[:first], was[first])
            was = ndimage.gaussian_filter1d(was, 1.5, mode="nearest")
            x0, z0 = (int(math.floor(q)) - 22 for q in e[:2])
            xs, zs = np.meshgrid(np.arange(x0, x0 + 45), np.arange(z0, z0 + 45))
            out, off = (xs - e[0]) * u[0] + (zs - e[1]) * u[1], np.abs((xs - e[0]) * v[0] + (zs - e[1]) * v[1])
            part = H[z0 + HALF:z0 + HALF + 45, x0 + HALF:x0 + HALF + 45]
            bank = np.interp(out, s[:, 0], was) - np.hypot(np.clip(off - half - 0.5, 0, None) / 1.7, np.clip(-out - 2.4, 0, None) / 1.1)  # and falling away under the deck, or a jagged face stands there
            # The bank stops short of a carriageway far below it: there stands a wall.
            box = (slice(z0 + HALF, z0 + HALF + 45), slice(x0 + HALF, x0 + HALF + 45))
            below = ndimage.binary_dilation(((surface[box] == ROAD) & (off > half + 0.5) | np.isin(surface[box], list(HARD - {GRAVEL})) & (out < -2.4)) & (raw[box] < bank - np.where(off > half + 3, 0.25, 1.5)))
            if below.any():
                far_, (bj, bi) = ndimage.distance_transform_edt(~below, return_indices=True)
                bank = np.minimum(bank, np.minimum(raw[box], bank)[bj, bi] + 1.3 * far_)
            w = np.clip((16 - out) / 5, 0, 1) * np.clip((out + 14) / 1.0, 0, 1) * ~wet[z0 + HALF:z0 + HALF + 45, x0 + HALF:x0 + HALF + 45]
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
            # A deck may be 30 m broad and lie aslant: its far corner then needs the bank as much as the middle of its end.
            broad, slant = (min(45, math.ceil(max(abs((np.array(q) - e[:2]) @ v) for q in d["outline"].exterior.coords)) + 1), 14) if underpass.FOUND else (15, 6)
            near = d["outline"].intersection(Point(*e[:2]).buffer(max(16, math.hypot(broad, slant)) if underpass.FOUND else 16))
            ts, ends = np.arange(-broad, broad + 0.1, 0.5), []
            for t in ts:
                hit = shapely.get_coordinates(near.intersection(LineString([e[:2] + v * t - u * slant, e[:2] + v * t + u * (slant + 4)])))
                ends.append(((hit - e[:2]) @ u).max() if len(hit) else np.nan)
            ends = np.array(ends)
            ok = np.isfinite(ends) & (np.abs(ends) < slant)
            if ok.sum() < 3:
                continue
            ts, ends = ts[ok], ends[ok]
            at = lambda more: look(e[0] + v[0] * ts + u[0] * (ends + more), e[1] + v[1] * ts + u[1] * (ends + more))
            y0, slope = at(2.0), np.clip((at(5.0) - at(2.0)) / 3, -0.1, 0.1)
            y0, slope = (ndimage.gaussian_filter1d(q, 1.2, mode="nearest") for q in (y0, slope))
            if abs(np.median(y0) - e[2]) > 1.5:
                continue
            wide = 20 if broad == 15 else broad + slant + 4
            x0, z0 = (int(math.floor(q)) - wide for q in e[:2])
            if underpass.FOUND and not (-HALF <= min(x0, z0) and max(x0, z0) + 2 * wide <= HALF):
                wide = max(3, int(min(HALF - np.abs(e[:2]).max() - 1, wide)))  # near the rim of the sheet only what lies on it
                x0, z0 = (int(math.floor(q)) - wide for q in e[:2])
            n = 2 * wide + 1
            xs, zs = np.meshgrid(np.arange(x0, x0 + n), np.arange(z0, z0 + n))
            s_, t_ = (xs - e[0]) * u[0] + (zs - e[1]) * u[1], (xs - e[0]) * v[0] + (zs - e[1]) * v[1]
            out = s_ - np.interp(t_, ts, ends)
            w = np.clip((2.4 - out) / 1.0, 0, 1) * np.clip((out + 2.4) / 1.0, 0, 1) * ((t_ > ts[0] - 0.6) & (t_ < ts[-1] + 0.6))
            part = H[z0 + HALF:z0 + HALF + n, x0 + HALF:x0 + HALF + n]
            if part.shape != w.shape:
                continue
            want = np.interp(t_, ts, y0) + np.interp(t_, ts, slope) * (out - 2.0)
            part += (want - part) * w * ~wet[z0 + HALF:z0 + HALF + n, x0 + HALF:x0 + HALF + n]


def footings(raw, surface, by_hand, edges, mapped):
    """The survey takes the floor of a house for ground, and that floor reaches a metre or two past the wall in the register: a heap against the facade, which would be taken for a retaining wall. Give the strip by the wall the height of the ground further out."""
    n, house = 2 * HALF, (surface >= SOLID) & (surface < WATER)
    away, (nj, ni) = ndimage.distance_transform_edt(~house, return_indices=True)
    j, i = np.mgrid[0:n, 0:n]
    strip = (away > 0) & (away <= 2.6)
    dj, di = (j - nj)[strip] / away[strip], (i - ni)[strip] / away[strip]
    at = lambda d: (np.clip(np.round(nj[strip] + dj * d), 0, n - 1).astype(int), np.clip(np.round(ni[strip] + di * d), 0, n - 1).astype(int))
    near, far = at(3.6), at(5.2)
    # Out there the ground has to be open and nearly level, or this is a bank that goes on.
    # Where bare rock comes up to the wall, what looks like a heap is the rock the house stands on.
    rock = ndimage.binary_dilation(surface == ROCK, iterations=3)[strip]
    open_ = ~house[near] & ~house[far] & (away[near] > 3) & (np.abs(raw[near] - raw[far]) < 0.45) & ~rock
    over = np.zeros((n, n), np.float32)
    over[strip] = np.where(open_, np.clip(raw[strip] - raw[near] - 0.12, 0, 6), 0)
    kept = by_hand > 0
    for g in [LineString(e["p"]).buffer(e["w"] / 2 + 0.6) for e in edges if e["k"] == "steps" or not e.get("t") and e["k"] != "path"] + [LineString(p).buffer(2) for p in mapped if len(p) > 1]:
        x0, z0, x1, z1 = (int(math.floor(v)) + HALF for v in g.bounds)
        x0, z0, x1, z1 = max(0, x0), max(0, z0), min(n - 1, x1), min(n - 1, z1)
        if x0 <= x1 and z0 <= z1 and (over[z0:z1 + 1, x0:x1 + 1] > 0.5).any():
            px, pz = np.meshgrid(np.arange(x0, x1 + 1) - HALF + 0.5, np.arange(z0, z1 + 1) - HALF + 0.5)
            kept[z0:z1 + 1, x0:x1 + 1] |= shapely.contains_xy(g, px, pz)
    # Where a wall or a bank runs up to the house there is a real step: whatever else is evened out below keeps 5 m away from it.
    real = ndimage.binary_dilation((away > 2.9) & ((ndimage.maximum_filter(raw, 3) - ndimage.minimum_filter(raw, 3)) > 0.7) & (ndimage.maximum_filter(house, 3) == 0), iterations=5)
    # A drive that ends at the house does not climb to its floor either.
    for p in [e["p"][k] for e in edges if e["k"] != "steps" for k in (0, -1)]:
        a, b = int(math.floor(p[1])) + HALF, int(math.floor(p[0])) + HALF
        if 6 < a < n - 6 and 6 < b < n - 6 and away[a, b] <= 1.5 and not real[a, b]:
            kept[a - 4:a + 5, b - 4:b + 5] &= by_hand[a - 4:a + 5, b - 4:b + 5] > 0
    over[kept] = 0
    heap = ndimage.binary_dilation(over > 0.7, iterations=2) & (over > 0)
    marks, many = ndimage.label(heap, np.ones((3, 3)))
    size = np.bincount(marks.ravel())
    heap &= (size[marks] >= 5) | (size[marks] >= 3) & ~real
    out = raw - np.where(heap, over, 0)
    # Under the wall itself too, or the ground would still climb to the floor there.
    inside, (hj, hi) = ndimage.distance_transform_edt(~heap, return_indices=True)
    under = house & (inside <= 2.9)
    out[under] = np.minimum(raw[under], out[hj[under], hi[under]])
    # And where the floor ends just at the wall: a step there would get a retaining wall in front of the facade. Not where the house itself holds up a bank or stands on rock.
    depth, (oj, oi) = ndimage.distance_transform_edt(house, return_indices=True)
    level = np.zeros((n, n), bool)
    level[strip] = open_ & (np.abs(out[strip] - out[near]) < 0.45)
    floor = house & (depth <= 2.9) & level[oj, oi] & (by_hand <= 0) & ~real & (out - out[oj, oi] > 0.7)
    out[floor] = out[oj, oi][floor]
    say("floors taken for ground beside a wall, m2", int(floor.sum()))
    say("heaps against houses taken away", int((ndimage.maximum(heap, marks, range(1, many + 1)) > 0).sum()) if many else 0, "m2", int(heap.sum()))
    return out


def level_mouth(b, H, paved, cuts, edges):
    """The paving on both sides of a ramp lies level with the way, up to the wall. The survey has the bank or the foot of the wall there, a metre off: slabs climbed up in heaps. Other ways and stairs keep their slope. Returns how many square metres moved."""
    FAR, WIDE = 16, 7
    x0, z0, x1, z1 = (int(math.floor(v)) for v in b.rect(-FAR, b.len + FAR, b.w / 2 + WIDE).bounds)
    ii, jj = np.meshgrid(np.arange(x0, x1 + 2), np.arange(z0, z1 + 2))
    s, t = b.local(ii, jj)
    out, side = np.maximum(-s, s - b.len), np.abs(t) - b.w / 2
    all_paved = ndimage.minimum_filter(np.pad(paved, ((0, 1), (0, 1))), size=2, origin=0)[jj + HALF, ii + HALF]
    zone = (out > -0.5) & (out < FAR) & (side > 0) & (side < WIDE) & all_paved
    mine = b.rect(-FAR, b.len + FAR, b.w / 2)
    for e in edges:
        g = LineString(e["p"])
        if g.intersects(mine) and e["k"] != "steps" and g.intersection(mine).length > 0.5 * min(g.length, FAR) or not g.intersects(mine.buffer(WIDE + 3)):
            continue
        zone &= ~shapely.contains_xy(g.buffer(e["w"] / 2 + 1), ii, jj)
    foot = np.sign(t) * (b.w / 2 - 0.4)  # the edge of the way, straight across
    fx, fz = b.a[0] + b.d[0] * s + b.n[0] * foot, b.a[1] + b.d[1] * s + b.n[1] * foot
    over = H[jj + HALF, ii + HALF] - ndimage.map_coordinates(H, [fz + HALF, fx + HALF], order=1, mode="nearest") - 0.05 * np.maximum(side, 0)
    zone &= (over > 0.1) & (over < 2.2)
    for k, m in zip(*np.nonzero(zone)):  # not what lies beyond a wall
        u, v = int(ii[k, m]) + HALF, int(jj[k, m]) + HALF
        if len(q := cuts.near(u, v)) and cuts.hidden(u, v, fx[k, m:m + 1] + HALF, fz[k, m:m + 1] + HALF, q)[0]:
            zone[k, m] = False
    # Each side of each mouth by itself, and only where less paving is steep afterwards: elsewhere the bank is real, and a cliff would stand where it was.
    def steep(y):
        dz, dx = np.gradient(y)
        return (np.hypot(dx, dz) > 0.5) & all_paved & (out > -1.5) & (out < FAR + 1.5) & (side < WIDE + 2)
    done = 0
    for end in (s < 0, s > b.len):
        for hand in (t < 0, t > 0):
            here = H[jj + HALF, ii + HALF]
            new = here - np.where(zone & end & hand, over * np.clip((FAR - out) / 4, 0, 1), 0)
            if (steep(new) & hand).sum() < (steep(here) & hand).sum():
                H[jj + HALF, ii + HALF] = new
                done += int((zone & end & hand).sum())
    return done


def wall_feet(raw, survey, cut, paved, keep, off):
    """Takes away the heaps that lie on paving along the foot of a wall. A square metre the wall goes through is part top, part foot, and the survey gives it something in between; so does the next one.
    Paving is asked for its height 3 to 5 m out, and may rise from there towards the wall by no more than 6 cm a metre. Only where the survey rises more and more towards the wall:
    level ledges and ramps along it stay. `keep` are square metres not to be touched, `off` outlines round stairs. Changes both grids in place."""
    n = raw.shape[0]
    at = lambda x, z: walls.sample(raw, np.asarray(x), np.asarray(z), HALF)
    cell = lambda x, z: (np.clip(np.floor(z).astype(int) + HALF, 0, n - 1), np.clip(np.floor(x).astype(int) + HALF, 0, n - 1))
    most, many = np.full(raw.shape, np.inf), np.zeros(raw.shape, np.int16)
    cap = np.zeros(raw.shape)
    walled = np.zeros(raw.shape, bool)
    for i, j in cut.cells:
        walled[j, i] = True
    shut = shapely.STRtree(off) if off else None
    out = np.arange(0.3, 5.0, 0.35)
    for chain in cut.chains:
        p = np.array([walls.spot(*c[:3]) for c in chain] + [walls.spot(chain[-1][0], chain[-1][1], chain[-1][3])]) - HALF
        a, b = p[:-1], p[1:]
        l = np.linalg.norm(b - a, axis=1)
        a, b, l = a[l > 0.15], b[l > 0.15], l[l > 0.15]
        if not len(a):
            continue
        m, u = (a + b) / 2, (b - a) / l[:, None]
        # The way out from the wall, evened out along it.
        nrm = ndimage.uniform_filter1d(np.column_stack([-u[:, 1], u[:, 0]]), 5, axis=0, mode="nearest")
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-6)[:, None]
        for side in (1, -1):
            x, z = m[:, :1] + nrm[:, :1] * side * out, m[:, 1:] + nrm[:, 1:] * side * out
            y, back = at(x.ravel(), z.ravel()).reshape(x.shape), at(m[:, 0] - nrm[:, 0] * side * 2, m[:, 1] - nrm[:, 1] * side * 2)
            far = (out > 3.1)
            c = cell(x, z)
            firm = paved[c] & ~keep[c]
            base = np.median(y[:, far], axis=1)
            lean = np.clip((y[:, out > 4.2].mean(1) - y[:, (out > 3.1) & (out < 4.2)].mean(1)) / 0.9, -0.08, 0.08)
            near, mid = y[:, (out > 0.5) & (out < 1.1)].mean(1), y[:, (out > 1.5) & (out < 2.1)].mean(1)
            # Another wall or a building beyond would give the height of something else.
            clear = ~walled[c][:, out > 1.5].any(1) & firm[:, out > 0.9].all(1) & (np.ptp(y[:, far], axis=1) < 0.35)
            heap = clear & (back - base > 0.5) & (near - mid > 0.12) & (near - mid > 1.5 * (mid - base) - 0.05) & (near - base > 0.15)
            if shut is not None:
                heap &= np.array([not len(shut.query(Point(q), predicate="dwithin", distance=1.5)) for q in m])
            for k in np.flatnonzero(heap):
                jj, ii = c[0][k], c[1][k]
                w = (out < 3.1) & ((ii + 0.5 - HALF - m[k, 0]) * nrm[k, 0] * side + (jj + 0.5 - HALF - m[k, 1]) * nrm[k, 1] * side > 0)
                top = base[k] + (3.6 - out[w]) * np.clip(-lean[k], -0.06, 0.06) + 0.02
                np.add.at(cap, (jj[w], ii[w]), top)
                np.add.at(many, (jj[w], ii[w]), 1)
    hit = (many > 0) & paved & ~keep
    cap = np.where(hit, cap / np.maximum(many, 1), np.inf)
    less = np.where(hit, np.clip(raw - cap, 0, None), 0)
    say("heaps at the foot of walls, m2", int((less > 0.05).sum()), "highest", round(float(less.max()), 2), [[int(v) - HALF for v in np.unravel_index(k, less.shape)[::-1]] for k in np.argsort(less.ravel())[::-1][:200:25]])
    raw -= less
    survey -= less


def held_up(raw, survey):
    """Retaining walls that an area's module gives by hand, where neither the map nor the survey has the wall: `WALLS`, a list of lines of (x, z, height above, height below), the higher ground on the left as one goes along.
    The ground on both sides gets its height right up to the line, 1.2 m wide, and runs into the survey over 1.3 m more. Changes both in place and returns the lines."""
    for line in given("WALLS"):
        q = np.asarray(line, float)
        w = LineString(q[:, :2])
        x0, z0, x1, z1 = (int(math.floor(v)) for v in w.buffer(3).bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        at = shapely.points(px, pz)
        far, s = shapely.distance(w, at), shapely.line_locate_point(w, at)
        d = shapely.get_coordinates(shapely.line_interpolate_point(w, np.minimum(s + 0.2, w.length)).ravel()) - shapely.get_coordinates(shapely.line_interpolate_point(w, np.maximum(s - 0.2, 0)).ravel())
        o = np.column_stack([px.ravel(), pz.ravel()]) - shapely.get_coordinates(shapely.line_interpolate_point(w, s).ravel())
        left = (d[:, 0] * o[:, 1] - d[:, 1] * o[:, 0]).reshape(px.shape) < 0  # z runs downwards on the map
        k = shapely.line_locate_point(w, shapely.points(q[:, :2]))
        y = np.where(left, np.interp(s, k, q[:, 2]), np.interp(s, k, q[:, 3]))
        t = np.clip((2.5 - far) / 1.3, 0, 1) * ((s > 0) & (s < w.length))
        box = (slice(z0 + HALF, z1 + HALF + 1), slice(x0 + HALF, x1 + HALF + 1))
        raw[box] += (y - raw[box]) * t
        survey[box] += (y - survey[box]) * t
    return [np.asarray(line, float)[:, :2] for line in given("WALLS")]


def fine_heights(raw, survey, h, paved, built, by_hand, bores, wet, edges, surface, mapped, decks, sea, sandy, stone=lambda p: False, kerbs=(), lakes=(), mouths=None):
    """The ground as the 1 m survey has it, as a 4 m grid and, wherever that misses the shape by more than NEAR, the differences from it every metre.

    Paving is evened out along itself only (`paved`), so that it stays smooth to ride and the bank or wall beside it stays steep right up to its edge.
    `built` marks quays, houses and paving, where the shore is a wall. Round what is modelled by hand (`by_hand`, 0 to 1) the coarse grid `h` stays as it was.
    `mapped` are walls on the map: they are moved to where the survey has them.
    Returns the 4 m grid, the cells that have differences, those in cm, what the underpasses need, the cells cut by walls (see walls.py) the walls on the map as moved, and the ground every metre.
    """
    n = 2 * HALF
    tidy = tidied(raw, surface, edges)
    level = footings(tidy, surface, by_hand, edges, mapped)
    for p in polys(union([church.AREA.buffer(7), bjerges.PLOT.buffer(2), sights.TOWER.buffer(2)])) if HOME else []:  # laid by hand, against the walls too
        x0, z0, x1, z1 = (int(math.floor(v)) for v in p.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        box = (slice(z0 + HALF, z1 + HALF + 1), slice(x0 + HALF, x1 + HALF + 1))
        level[box] = np.where(shapely.contains_xy(p, px, pz), tidy[box], level[box])
    tidy = level
    if not HOME:
        for ring in given("KEPT"):  # small places made by hand that look like a heap
            p = Polygon(ring)
            x0, z0, x1, z1 = (int(math.floor(v)) for v in p.bounds)
            px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
            box = (slice(z0 + HALF, z1 + HALF + 1), slice(x0 + HALF, x1 + HALF + 1))
            tidy[box] = np.where(shapely.contains_xy(p, px, pz), raw[box], tidy[box])
    raw, survey = tidy, survey + ndimage.gaussian_filter(tidy - raw, 0.55)
    held = held_up(raw, survey)
    # Retaining walls: near what is built, but not where the ground is made by hand, nor through bare rock.
    may = (by_hand == 0) & ~ndimage.binary_dilation(wet, iterations=2) & ~ndimage.binary_dilation(surface == ROCK, iterations=2)
    may &= ndimage.binary_dilation((built & ~wet) & (surface != GRAVEL), iterations=4)
    off_limits = union([b.cut.buffer(4) for b in bores] + [church.AREA.buffer(7), bjerges.PLOT.buffer(1), sights.TOWER] + [Polygon(p) for p in given("NO_CUTS")] + ([mouths] if mouths is not None else []))
    for g in polys(off_limits):
        x0, z0, x1, z1 = (min(HALF - 1, max(-HALF, int(math.floor(v)))) for v in g.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        may[z0 + HALF:z1 + 1 + HALF, x0 + HALF:x1 + 1 + HALF] &= ~shapely.contains_xy(g, px, pz)
    free = lambda p: may[tuple(np.clip(np.floor(walls.along(p)[0]).astype(int) + HALF, 0, n - 1).T[::-1])].mean() > 0.8
    mapped = [walls.fitted(p, raw, HALF) if len(p) > 1 and free(p) else np.asarray(p, float) for p in mapped]
    lines, known = walls.seams(raw, mapped, may, surface >= SOLID, HALF)
    if held:  # the lines set by hand instead of what was found there; they come first, so that no other takes their cells
        ours = union([LineString(p).buffer(1.5, cap_style="flat") for p in held])
        kept_ = [[q for q in lines_of(LineString(p).difference(ours)) if q.length > 1] if LineString(p).intersects(ours) else [LineString(p)] for p in lines]
        known, lines = sum(map(len, kept_[:known])), [shapely.get_coordinates(q) for part in kept_ for q in part]
    # Ways that cross a wall go through it, and none is walled in along its middle.
    ways = [LineString(e["p"]) for e in edges if not e.get("t")]
    wide = [e["w"] for e in edges if not e.get("t")]
    # How far from its middle a way is cleared of walls that run along it: to its edge, but for stairs and trails, which often have one close by.
    clear_to = [0.8 if HOME or e["k"] in ("steps", "path") else max(0.8, e["w"] / 2 - 0.2) for e in edges if not e.get("t")]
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
        x0, z0, x1, z1 = (min(n - 1, max(0, int(math.floor(v)) + HALF)) for v in between.buffer(3).bounds)  # not past the edge of the map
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
        hit = [q.buffer(wide[k] / 2 + 0.6) if ways[k].crosses(line) else q.buffer(clear_to[k]) for k in tree.query(line, predicate="dwithin", distance=max(clear_to, default=0.8)) if ways[k].distance(line) < clear_to[k] for q in [ways[k].intersection(line.buffer(3)) if ways[k].crosses(line) else ways[k]]]
        rest = [shapely.get_coordinates(q) for q in lines_of(line.difference(union(hit)) if hit else line) if q.length > 2]
        count += len(rest) if at < known else 0
        open_ += rest
    # Those set by hand stand beside their way on purpose: nothing opens them.
    cut = walls.Cuts(open_[:count] + held + open_[count:], HALF, count)
    say("walls m", round(sum(LineString(p).length for p in open_)), "of them mapped", round(sum(LineString(p).length for p in open_[:count])), "square metres cut", len(cut.cells))
    survey = survey.copy()
    wall_feet(raw, survey, cut, paved, (by_hand > 0) | wet, [LineString(e["p"]).buffer(e["w"] / 2) for e in edges if e["k"] == "steps"] + [LineString(f[:2]).buffer(f[2] / 2) for f in given("STAIRS") or []]
              + [LineString([f["a"][:2], f["b"][:2]]).buffer(f["w"] / 2, cap_style="square") for f in given("FLIGHTS")])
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
    # The line where the map stops is no shore.
    shore = wet & shapely.contains_xy(AREA, *np.meshgrid(np.arange(-HALF, HALF) + 0.5, np.arange(-HALF, HALF) + 0.5)) if KNOWN else wet
    inland = at(ndimage.gaussian_filter((dist(~shore) - dist(shore)).astype(np.float32), 0.8))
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
    for ring in given("KEPT"):  # a way at the foot of the wall would pull its edge down
        x0, z0, x1, z1 = (int(math.floor(v)) for v in Polygon(ring).bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 2), np.arange(z0, z1 + 2))
        keep[z0 + HALF:z1 + HALF + 2, x0 + HALF:x1 + HALF + 2] |= shapely.contains_xy(Polygon(ring), px, pz)
    rideable(H, edges, cut, keep, decks)
    even_joints(H, edges, cut, keep, decks)
    even_kerbs(H, kerbs, surface, cut, keep)
    ramps(H, raw, decks, wet, surface)
    abutments(H, decks, wet)
    ponds.shape(H, lakes, HALF, ndimage.maximum_filter(np.pad(paved, ((0, 1), (0, 1))), size=2, origin=0))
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
    if bores:
        say("paving brought down to the way in front of underpasses, m2", [level_mouth(b, H, paved, cut, edges) for b in bores])
    ends = cut.meet(raw, H)
    h = H[::GRID, ::GRID].copy()
    diff = H - cells_of(h, i, j)
    # A cell is fine if any of its 25 nodes is off. Nodes on the border of one that is not lie on the coarse grid, or a crack would open.
    off = ndimage.maximum_filter(np.abs(diff), size=GRID + 1, origin=-(GRID // 2))[:n:GRID, :n:GRID] > NEAR
    # Rails do not follow small humps as wheels do: beside a track even a hand's breadth shows as a floating rail.
    beds = [shapely.get_coordinates(shapely.segmentize(LineString(e["p"]), 1.0)) for e in edges if e["k"] == "tram"]
    if beds:
        q = np.floor(np.concatenate(beds)).astype(int) + HALF
        q = q[((q >= 0) & (q < 2 * HALF)).all(1)]
        along = np.zeros((n, n), bool)
        along[q[:, 1], q[:, 0]] = True
        along = ndimage.binary_dilation(along, iterations=2)
        blocks_ = lambda a: a[:n, :n].reshape(n // GRID, GRID, n // GRID, GRID).any((1, 3))
        off |= blocks_(along) & (ndimage.maximum_filter(np.abs(diff), size=GRID + 1, origin=-(GRID // 2))[:n:GRID, :n:GRID] > 0.012)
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
         125483771: [(-5, 1.95), (20, 1.95)], **(given("DECKS") or {})}  # DECKS: those on one map only, in the area's own module
OPEN = {5231639: 5.0, **(given("OPEN") or {})}  # bridges that start on open shore, by the id of the way: metres from the middle to where the ground is known
SHORTEST = given("SHORTEST") or 7  # metres a bridge must span to be one
FAR_GAP = 120.0  # metres without a survey across which the slope at the ends says nothing any more


def storeys_up(osm):
    """Ways one storey up or more, in a house or on its deck, that nobody has called bridges. The city's heights tell: well above the ground of the model. Out in the open, across a street, one is a bridge;
    any other leads through a house or over a roof and is no way to ride: laid on the ground it would run through walls, and the heights measured on it would raise a hill over the street below."""
    if not underpass.FOUND:
        return
    def least(v):
        try:
            return min(float(q) for q in str(v or 0).split(";"))
        except ValueError:
            return 0
    plain = lambda w: all(w["t"].get(k) in (None, "no") for k in ("bridge", "tunnel"))
    up = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and plain(w) and len(w["pts"]) > 1 and max(least(w["t"].get("layer")), least(w["t"].get("level"))) >= 1]
    source = next((q for q in SOURCES if hasattr(q, "surveyed")), None)
    p = source.surveyed() if up and source else np.zeros((0, 5))
    p = p[(np.abs(p[:, :2]) < HALF - 2).all(1)]
    over = p[:, 2] - source._look(national.ground(), p[:, 0], p[:, 1]) if len(p) else np.zeros(0)
    tree, roads = STRtree(shapely.points(p[:, :2])), [w for w in osm.ways if w["t"].get("highway") in CARS and w["t"].get("bridge") in (None, "no")]
    streets, told = STRtree([LineString(w["pts"]) for w in roads]), [0, 0]
    for w in up:
        line = LineString(w["pts"])
        k = tree.query(line, predicate="dwithin", distance=2) if len(p) else []
        high = len(k) > 2 and np.nanmedian(over[k]) > 2.5
        if w["t"].get("indoor") != "yes" and high and w["nodes"][0] != w["nodes"][-1] and any(not set(w["nodes"]) & set(roads[i]["nodes"]) for i in streets.query(line, predicate="crosses")):
            w["t"].update(bridge="yes", layer=w["t"].get("layer") or "1")
            told[0] += 1
        elif high or w["t"].get("indoor") == "yes" or least(w["t"].get("level")) >= 2 and least(w["t"].get("layer")) >= 2:
            UPSTAIRS.append(line.buffer(way_width(w["t"]) / 2 + 6))
            w["t"]["highway"] = "corridor"  # a kind that nothing is made of
            told[1] += 1
    for w in osm.ways:  # a street through a house has a floor over it, often far wider than the way that is mapped there
        if "building_passage" in (w["t"].get("tunnel"), w.get("through", {}).get("tunnel")) and w["t"].get("highway") in CARS and len(w["pts"]) > 1:
            UPSTAIRS.append(LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 14, cap_style="flat"))
    say("ways above the ground storey: bridges", told[0], "in houses or on their roofs", told[1])


UPSTAIRS = []  # about those ways: what was measured there, well above the model, is no ground


def named_bridges(osm):
    """A way called a bridge that crosses a carriageway without meeting it is one, though nobody has said so on the map: the street below would climb over its deck."""
    if not underpass.FOUND:
        return
    plain = lambda w: all(w["t"].get(k) in (None, "no") for k in ("bridge", "tunnel"))
    roads = [w for w in osm.ways if (w["t"].get("highway") in CARS or w["t"].get("highway") in ("motorway", "trunk")) and plain(w)]
    tree, told = STRtree([LineString(w["pts"]) for w in roads]), []
    called = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"].get("name", "").endswith("silta") and plain(w) and LineString(w["pts"]).length < 200]
    drawn = union([g for t, g in osm.areas if t.get("man_made") == "bridge"])
    for _ in range(3):  # and so is a piece of that name between two bridges or on the outline of one; one that follows on a single bridge is the bank up to it
        ends = {n for w in osm.ways if w["t"].get("highway") and w["t"].get("bridge") not in (None, "no") for n in (w["nodes"][0], w["nodes"][-1])}
        for w in called:
            if plain(w) and ({w["nodes"][0], w["nodes"][-1]} <= ends or LineString(w["pts"]).intersection(drawn).length > 0.6 * LineString(w["pts"]).length or any(not set(w["nodes"]) & set(roads[i]["nodes"]) for i in tree.query(LineString(w["pts"]), predicate="crosses"))):
                w["t"].update(bridge="yes", layer="1")
                told.append([w["t"]["name"], *np.round(np.mean(w["pts"], axis=0)).astype(int).tolist()])
    say("bridges by their name", told)


def deck_profile(flown, full, axis, wide, ends, goes_on=(False, False)):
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
    if underpass.FOUND and (np.abs(np.diff(out)) / np.diff(s)).max() > 0.3:
        # A step in a deck: its end was read from the street beneath, where it leads into a house or on to another deck, or one point of the survey fell through. It climbs no more than one in ten towards what is high.
        # Where the way goes on over open ground (`goes_on`) the end stays on that, and the deck comes down to it.
        firm = ndimage.median_filter(out, 5, mode="nearest")
        out = np.maximum(np.minimum(out, firm), (firm[None] - 0.1 * np.abs(s[:, None] - s[None])).max(1))
        for on_, e, far in ((goes_on[0], first, s), (goes_on[1], last, axis.length - s)):
            if on_:
                out = np.minimum(out, e + 0.14 * far)
    even = ndimage.gaussian_filter1d(out, 1.0, mode="nearest")
    fade = np.clip(np.minimum(s, axis.length - s) / 3, 0, 1)
    return s, out + (even - out) * fade


def longest_through(lines):
    """The way through a deck where streets meet on it that leads furthest: one arm alone would leave the ends of the others hanging without a height."""
    at, best = {}, lines[0]
    for g in lines:
        for q, way in ((g.coords[0], list(g.coords)), (g.coords[-1], list(g.coords)[::-1])):
            at.setdefault((round(q[0], 1), round(q[1], 1)), []).append(way)
    def on(path, seen):
        nonlocal best
        if math.dist(path[0], path[-1]) > math.dist(best.coords[0], best.coords[-1]):
            best = LineString(path)
        for way in at.get((round(path[-1][0], 1), round(path[-1][1], 1)), ()):
            end = (round(way[-1][0], 1), round(way[-1][1], 1))
            if end not in seen and len(seen) < 9:
                on(path + way[1:], seen | {end})
    for q, ways in at.items():
        for way in ways:
            end = (round(way[-1][0], 1), round(way[-1][1], 1))
            if end != q:
                on(way, {q, end})
    return best


def apart_decks(body, ways, parts, outlines):
    """One outline may hold a street's bridge and a ramp that climbs to it from the side: read along the ramp, the street would tilt. Ways that carry on from each other or run side by side are one deck,
    any others decks of their own, those for cars first: where two overlap the first counts, so a ramp ends on the street."""
    mine = [i for i, p in enumerate(parts) if body.intersection(p).area > 0.6 * p.area]
    lines, of = {i: LineString(ways[i]["pts"]) for i in mine}, {i: i for i in mine}
    def along(g, at):
        s = min(max(g.project(at), 4), g.length - 4) if g.length > 8 else g.length / 2
        d = np.subtract(g.interpolate(min(g.length, s + 4)).coords[0], g.interpolate(max(0, s - 4)).coords[0])
        return d / max(np.hypot(*d), 1e-6)
    for i in mine:
        for j in mine:
            if i < j and (gap := lines[i].distance(lines[j])) < 9:
                a, b = shapely.ops.nearest_points(lines[i], lines[j])
                if abs(np.dot(along(lines[i], a), along(lines[j], b))) > 0.64:  # 50 degrees
                    old, new = of[i], of[j]
                    of = {k: new if v == old else v for k, v in of.items()}
    groups = [[i for i in mine if of[i] == k] for k in sorted(set(of.values()))]
    if len(groups) < 2:
        return [(body, None)]
    shapes = [union([parts[i] for i in g]) for g in groups]
    for o in outlines:
        if o.intersects(body):
            k = int(np.argmax([o.intersection(s).area for s in shapes]))
            shapes[k] = union([shapes[k], o])
    order = sorted(range(len(groups)), key=lambda k: (not any(ways[i]["t"]["highway"] in CARS for i in groups[k]), -shapes[k].area))
    return [(p, set(groups[k])) for k in order for p in polys(shapes[k].buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre"))]


def bridges(osm, h, flown):
    ways = [w for w in osm.ways if w["t"].get("bridge") not in (None, "no") and w["t"].get("highway") in ROAD_WIDTH
            and w["t"]["highway"] != "steps" and w["id"] not in given("SHUT") and LineString(w["pts"]).length > SHORTEST]
    outlines = [g for t, g in osm.areas if t.get("man_made") == "bridge"]
    parts = [LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 0.4, cap_style="flat") for w in ways]
    out, bodies = [], []
    for body in polys(union(outlines + parts).buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre")):
        bodies += apart_decks(body, ways, parts, outlines) if underpass.FOUND else [(body, None)]
    for body, only in bodies:
        # Riders cut the inside of a bend a little, so the deck fills it.
        body = polys(body.buffer(1.2, join_style="mitre").buffer(-1.2))[0]
        mine = [w for i, (w, p) in enumerate(zip(ways, parts)) if body.intersection(p).area > 0.6 * p.area and (only is None or i in only)]
        if not mine or not AREA.contains(body.centroid):
            continue
        merged = linemerge([LineString(w["pts"]) for w in mine]) if len(mine) > 1 else LineString(mine[0]["pts"])
        axis = max(getattr(merged, "geoms", [merged]), key=lambda g: g.length)
        if underpass.FOUND and merged.geom_type != "LineString":
            axis = max((axis, longest_through(merged.geoms)), key=lambda g: math.dist(g.coords[0], g.coords[-1]))
        if underpass.FOUND and len(mine) > 1 and math.dist(axis.coords[0], axis.coords[-1]) < 0.7 * axis.length:
            # Two carriageways that meet at one end make a hairpin, which is no line to read a deck's heights along: the longest way across does.
            axis = max((LineString(w["pts"]) for w in mine), key=lambda g: math.dist(g.coords[0], g.coords[-1]))
        if underpass.FOUND:  # the outline may run on along a street that nobody has called a bridge: so does the line
            c = list(axis.coords)
            for turn in (1, -1):
                c = c[::turn]
                for w in osm.ways:
                    if w["t"].get("highway") in ROAD_WIDTH and w not in mine and w["t"]["highway"] != "steps" and min(q := [math.dist(c[-1], w["pts"][k]) for k in (0, -1)]) < 0.3:
                        on = LineString(w["pts"][::1 if q[0] < q[1] else -1]).intersection(body)
                        on = next((g for g in getattr(on, "geoms", [on]) if g.geom_type == "LineString" and g.distance(Point(c[-1])) < 0.3), None)
                        if on is not None and on.length > 3 and np.dot(np.subtract(on.coords[-1], c[-1]), np.subtract(c[-1], c[-2])) > 0:
                            c += list(on.coords)[1:]
                            break
                c = c[::turn]
            axis = LineString(c)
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
        if underpass.FOUND:  # an end that comes out on another deck lies on that, not on the ground beneath both
            for i, q in enumerate(((c[0], c[1]), (c[-1], c[-2]))):
                there, here = ndimage.map_coordinates(flown, [[v[1] + HALF - 0.5 for v in q], [v[0] + HALF - 0.5 for v in q]], order=1, mode="nearest")
                if abs(there - here) < 0.6 and there - ends[i] > 1:
                    ends[i] = float(there)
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
        goes_on = [any(w not in mine and min(math.dist(q, e) for q in w["pts"]) < 0.5 and w["t"].get("highway") in ROAD_WIDTH and w["t"]["highway"] != "steps" and w["id"] not in given("SHUT")
                       and all(w["t"].get(k) in (None, "no") for k in ("bridge", "tunnel")) for w in osm.ways)
                   and not any(0.5 < LineString(w["pts"]).distance(Point(e)) < way_width(w["t"]) / 2 + 3 for w in ways) for e in (c[1], c[-2])] if underpass.FOUND else (False, False)
        joint = next((GIVEN[w["id"]] for w in mine if w["id"] in GIVEN), None)
        if joint:
            known = np.array(joint)
            y = np.interp((s if c[0][1] > c[-1][1] else axis.length - s) - reach, known[:, 0], known[:, 1]) + 0.03
        else:
            y = np.interp(s, *deck_profile(flown, full, axis, wide, ends, goes_on)) + 0.03
        out.append({"outline": full, "axis": axis, "profile": [(round(p.x, 2), round(p.y, 2), round(float(yy), 2)) for p, yy in zip(pts, y)],
                    "ways": mine, "body": body})
    return out


def deck_way(w, past=None):
    """The line of a way on a bridge, drawn on past the ends of the deck (`past`, else as `over_ends` has found)."""
    c, (a, b) = np.array(w["pts"], float), past or w.get("past", (6, 6))
    return LineString(np.vstack([c[0] + (c[0] - c[1]) / np.linalg.norm(c[0] - c[1]) * a, c, c[-1] + (c[-1] - c[-2]) / np.linalg.norm(c[-1] - c[-2]) * b]))


def over_ends(decks):
    """Where a deck widens into a junction or is cut off at a slant, it reaches further than its street's line: the lanes must go on to its very edge, or a strip of pavement with a kerb lies across them."""
    told = []
    for d in decks:
        for w in d["ways"]:
            p, past = np.array(w["pts"], float), []
            for a, b in ((p[0], p[1]), (p[-1], p[-2])):
                u = (a - b) / np.linalg.norm(a - b)
                on = LineString([a, a + u * 20]).buffer(way_width(w["t"]) / 2, cap_style="flat").intersection(d["outline"])
                near = [q for q in polys(on) if q.dwithin(Point(a), 0.5)]
                met = any(o is not w and min(np.hypot(*(np.array(e) - a)) for e in (o["pts"][0], o["pts"][-1])) < 0.2 for o in d["ways"])
                past.append(6 if met or not near else max(6.0, float(((shapely.get_coordinates(near[0]) - a) @ u).max()) + 1.5))
            w["past"] = tuple(past)
            if max(past) > 9:
                told.append([w["t"]["highway"], *np.round(p[int(np.argmax(past)) * -1]).astype(int).tolist(), round(max(past), 1)])
    say("ways carried on to the end of their deck", len(told), told)


def deck_sides(w, road):
    """Both edges of the carriageway on a bridge, from the width it has before one end to that before the other, so that kerbs run on without a step. None where the measured road there is no plain street of about that width."""
    line, half = deck_way(w, (6, 6)), way_width(w["t"]) / 2
    p, found = shapely.get_coordinates(line), []
    for a, b in ((p[0], p[1]), (p[-1], p[-2])):
        u = (a - b) / max(np.linalg.norm(a - b), 1e-6)
        v, a = np.array([-u[1], u[0]]), a + u * 1.0
        cut = [q for q in lines_of(LineString([a - v * 14, a + v * 14]).intersection(road)) if q.length > 2 and q.distance(Point(a)) < 0.5]
        if len(cut) != 1:
            return None
        t = (shapely.get_coordinates(cut[0]) - a) @ v
        if not (0.8 * half < -t.min() < 1.25 * half and 0.8 * half < t.max() < 1.25 * half):
            return None
        found.append((t.min(), t.max()))
    lo, hi = found[0], (-found[1][1], -found[1][0])  # seen the same way round
    k = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    k = np.clip((k - 6) / max(k[-1] - 12, 1e-6), 0, 1)
    u = np.gradient(p, np.arange(len(p)), axis=0)
    u = -u / np.maximum(np.linalg.norm(u, axis=1), 1e-6)[:, None]
    v = np.stack([-u[:, 1], u[:, 0]], 1)
    return [onwards(LineString(p + v * (q0 + (q1 - q0) * k)[:, None]), 3) for q0, q1 in zip(lo, hi)]


def below_decks(osm, decks, road, kerb, land):
    """The city's drawing shows a bridge from above: its lanes, kerbs and setts would lie on the ground beneath it, across the road that passes under. There the ground is gravel,
    with each way that goes through as wide as it is on both sides. Returns what is under the decks, the surfaces there, and those of them that are carriageway."""
    room, laid, lanes = [], [], []
    tree = STRtree([LineString(w["pts"]) for w in osm.ways])
    for d in decks:
        # Only the last metres of the deck lie on the ground; further in it falls away beneath, and the street would hang on the bank.
        clear = d["outline"].difference(d["outline"].difference(d["body"]).difference(d["body"].buffer(2.2))).buffer(-0.05).intersection(land)
        if clear.area < 10:
            continue
        room.append(clear)
        own = {n for w in d["ways"] for n in w["nodes"]}
        apart = road.difference(d["outline"].buffer(0.5))
        for i in tree.query(d["body"], predicate="intersects"):
            w, t = osm.ways[i], osm.ways[i]["t"]
            if t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or t.get("bridge") not in (None, "no") or t.get("tunnel") not in (None, "no") or own & set(w["nodes"]):
                continue
            line, half, cls = tree.geometries[i], way_width(t) / 2, way_class(t)
            for part in lines_of(line.intersection(d["outline"].buffer(0.5))):
                if part.intersection(clear).length < 1:
                    continue
                if cls != ROAD:
                    laid.append((cls, part.buffer(half, cap_style="flat").intersection(clear)))
                    continue
                p = shapely.get_coordinates(part)
                sides = []
                for a, b in ((p[0], p[1]), (p[-1], p[-2])):
                    u = (a - b) / max(np.linalg.norm(a - b), 1e-6)
                    v, a = np.array([-u[1], u[0]]), a + u * 1.5
                    cut = [q for q in lines_of(LineString([a - v * 16, a + v * 16]).intersection(apart)) if q.length > 1 and q.distance(Point(a)) < 1.5]
                    s = (shapely.get_coordinates(cut) - a) @ v if cut else np.array([-half, half])
                    sides.append((max(-15.0, s.min()), min(15.0, s.max())))
                lo, hi = sides[0], (-sides[1][1], -sides[1][0])  # seen the same way round
                # Wide on one side only: there another road joins, and it does not go under the bridge.
                least, most = max(lo[0], hi[0]) - 1, min(lo[1], hi[1]) + 1
                lo, hi = ((max(q[0], least), min(q[1], most)) for q in (lo, hi))
                k = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
                k = k / k[-1]
                u = np.gradient(p, k, axis=0)
                u = -u / np.maximum(np.linalg.norm(u, axis=1), 1e-6)[:, None]
                v = np.stack([-u[:, 1], u[:, 0]], 1)
                left, right = (p + v * (np.array(q0) + (q1 - q0) * k)[:, None] for q0, q1 in zip(lo, hi))
                shape = Polygon([*left, *right[::-1]]).buffer(0).union(part.buffer(min(half, 1.6), cap_style="flat")).intersection(clear)
                lanes.append(shape)
                edges_ = [LineString(q) for q in (left, right)]
                laid += [(KERB, q.buffer(0.13, cap_style="flat").intersection(clear)) for q in edges_ if all(kerb.dwithin(Point(e), 2.5) for e in (q.coords[0], q.coords[-1]))]
    room, lanes = union(room), union(lanes)
    laid = [(c, g.difference(lanes.buffer(-0.02)) if c == KERB else g) for c, g in laid] + [(ROAD, lanes)]
    order = {ROAD: 1, KERB: 2}
    return room, [(c, q) for c, g in sorted(laid, key=lambda e: order.get(e[0], 0)) for q in polys(g) if q.area > 0.05], lanes


def banks(survey, paved, keep):
    """Steep ground that the drawing calls paving: a slope beside a ramp or a cutting. Slabs and asphalt on it look like crumpled concrete, so it is grass. A sheer step is a wall and narrower than this."""
    g = ndimage.gaussian_filter(np.where(survey > -50, survey, 0).astype(np.float32), 0.7)
    dz, dx = np.gradient(g)
    steep = np.hypot(dx, dz) > 0.65
    disc = np.hypot(*np.mgrid[-1:2, -1:2]) < 1.5
    steep = ndimage.binary_opening(ndimage.binary_closing(steep, disc), disc)
    steep &= ndimage.uniform_filter(steep.astype(np.float32), 5) > 0.45
    label, n = ndimage.label(steep)
    size = np.bincount(label.ravel())
    j, i = np.nonzero(steep & (size[label] >= 12))
    if not len(j):
        return []
    g = unary_union(shapely.box(i - HALF, j - HALF, i - HALF + 1, j - HALF + 1)).buffer(0.8).buffer(-1.1).buffer(0.5).simplify(0.25)
    return [p for p in polys(clean(g).intersection(paved).difference(keep)) if p.area > 8 and not p.buffer(-0.6).is_empty]


def mouth_banks(b, survey, paved, keep):
    """The same beside the mouth of an underpass, where the bank is a narrow wedge between the wall of the ramp and the portal: `banks` passes over anything so small. Only what stands well above the way."""
    FAR, WIDE = 14, 9
    zone = b.rect(-FAR, b.len + FAR, b.w / 2 + WIDE).difference(b.rect(-FAR, b.len + FAR, b.w / 2 + 0.4))
    x0, z0, x1, z1 = (int(math.floor(v)) for v in zone.bounds)
    x0, z0, x1, z1 = max(x0, -HALF), max(z0, -HALF), min(x1, HALF - 2), min(z1, HALF - 2)
    ii, jj = np.meshgrid(np.arange(x0, x1 + 1), np.arange(z0, z1 + 1))
    g = ndimage.gaussian_filter(np.where(survey > -50, survey, 0)[z0 + HALF:z1 + HALF + 1, x0 + HALF:x1 + HALF + 1].astype(np.float32), 0.6)
    dz, dx = np.gradient(g)
    s, t = b.local(ii + 0.5, jj + 0.5)
    out = []
    for end in (s < b.len / 2, s >= b.len / 2):
        way = end & (np.abs(t) < b.w / 2 - 0.4) & (np.maximum(-s, s - b.len) > 2) & (np.maximum(-s, s - b.len) < 6)
        if not way.any():
            continue
        steep = ndimage.binary_closing((np.hypot(dx, dz) > 0.5) & end & (g > np.median(g[way]) + 0.9), np.ones((2, 2)))
        j, i = np.nonzero(steep)
        if len(j):
            cells = unary_union(shapely.box(i + x0, j + z0, i + x0 + 1, j + z0 + 1)).buffer(0.5).buffer(-0.7).buffer(0.3).simplify(0.2)
            out += [p for p in polys(clean(cells).intersection(zone).intersection(paved).difference(keep)) if p.area > 1.5 and not p.buffer(-0.3).is_empty]
    return out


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
    return no_crumbs({c: shapely.union_all(gs, grid_size=0.01) for c, gs in out.items()})


def no_crumbs(parts):
    """Pieces of less than a square decimetre are not drawn (`tile_mesh`) and would leave a hole: each goes to the neighbour it shares most of its edge with."""
    whole, gifts = {}, defaultdict(list)
    small = {c: [p for p in polys(g) if p.area < 0.0101] for c, g in parts.items()}
    for c, l in small.items():
        whole[c] = MultiPolygon([p for p in polys(parts[c]) if p.area >= 0.0101]) if l else parts[c]
    for c, l in small.items():
        for p in l:
            here = p.envelope.buffer(0.05)
            near = [(p.boundary.intersection(g.intersection(here).buffer(0.004)).length, k) for k, g in whole.items() if g.dwithin(p, 0.003)]
            gifts[max(near)[1] if near else c].append(p)
    return {c: shapely.union_all([g, *gifts[c]], grid_size=0.01) if c in gifts else g for c, g in whole.items()}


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


def no_islets(layers, solid, off):
    """Raised crumbs and slivers lying in a carriageway, as where two drawn outlines do not quite meet: each would have a kerb all round. They become road.
    What is laid with setts or slabs stays, as traffic islands and strips across the road, and so do small beds that are wide enough to be meant."""
    geoms = [g for _, g in layers]
    tree, seen = STRtree(geoms), []
    for i, (c, g) in enumerate(layers):
        if c == ROAD:
            over = [geoms[k] for k in tree.query(g, predicate="intersects") if k > i and layers[k][0] not in (ROAD, PAINT)]
            seen.append(g.difference(union(over)) if over else g)
    # Hairs a few centimetres wide between two pieces: the outlines below are widened over them, but each would be drawn as a strip of grass standing in the lane.
    bare = union(seen)
    hairs = [q for q in polys(bare.buffer(0.035, join_style="mitre").buffer(-0.036, join_style="mitre").difference(bare)) if q.length > 0.6]
    road = union([g.buffer(0.03, join_style="mitre") for g in seen])
    # Also the slivers left between two outlines that run side by side: less than 0.8 m wide, however long.
    slits = [p for p in polys(road.buffer(0.4, join_style="mitre").buffer(-0.4, join_style="mitre").difference(road)) if p.area > 0.1]
    holes = [Polygon(r) for p in polys(road) for r in p.interiors if Polygon(r).area < 6] + slits
    built, crumbs = STRtree(solid), []
    for p in holes:
        if len(built.query(p, predicate="intersects")) or p.intersects(off):
            continue
        laid, green, left = 0.0, 0.0, p
        for k in sorted(tree.query(p, predicate="intersects"), reverse=True):
            if layers[k][0] == PAINT:
                continue
            part = left.intersection(geoms[k])
            left = left.difference(geoms[k])
            laid += part.area if layers[k][0] in (COBBLE, PAVER, KERB) else 0
            green += part.area if layers[k][0] in (LAWN, MEADOW, PLANTS, FOREST) else 0
        if laid < min(1.5, p.area / 2) and (green < 2 or p.buffer(-0.6).is_empty):
            crumbs.append((ROAD, p.buffer(0.05, join_style="mitre")))
    first = next((i for i, (c, _) in enumerate(layers) if c == PAINT), len(layers))
    say("crumbs in the road", len(crumbs), "of", len(holes), "hairs", len(hairs), "m", round(sum(q.length for q in hairs) / 2))
    return layers[:first] + crumbs + [(ROAD, q.buffer(0.01, join_style="mitre")) for q in hairs] + layers[first:]


def no_slots(layers, off):
    """The other way round: strips of carriageway less than 0.7 m wide and some metres long, sunk between two kerbs where a pavement and a verge do not quite meet. They become pavement."""
    geoms = [g for _, g in layers]
    tree, seen = STRtree(geoms), []
    for i, (c, g) in enumerate(layers):
        if c == ROAD:
            over = [geoms[k] for k in tree.query(g, predicate="intersects") if k > i and layers[k][0] not in (ROAD, PAINT)]
            seen.append(g.difference(union(over)) if over else g)
    road = union(seen).buffer(0.02, join_style="mitre")
    slots = [p for p in polys(road.difference(road.buffer(-0.35, join_style="mitre").buffer(0.42, join_style="mitre"))) if p.area > 0.5 and p.length > 6 and not p.intersects(off)]
    first = next((i for i, (c, _) in enumerate(layers) if c == PAINT), len(layers))
    say("sunken slots beside the road", len(slots), "m2", round(sum(p.area for p in slots)), [[round(v) for v in p.representative_point().coords[0]] for p in slots[:6]])
    return layers[:first] + [(PATH, p.buffer(0.03, join_style="mitre")) for p in slots] + layers[first:]


def no_verges(layers, land, off, image=None, grassy=()):
    """Strips up to 2 m wide between the carriageway and the pavement beside it that no drawing says anything about. In photos nearly all of them are paved, so they join the pavement.
    With the city's photo each is asked for its colour: what is yellower than the road and the pavement on both sides is grass, and stays. `grassy` are points in those known to be grass where no photo is at hand."""
    paving, others, road, all_ = [], [], [], []
    for c, g in layers[1:]:  # the first is the ground that nothing is said about
        (road if c == ROAD else paving if c in (PATH, PAVER, COBBLE, YARD_ASPHALT) else others if c not in (KERB, PAINT, YARD) else all_).append((c, g))
    street, walk = union([g for _, g in road]), union([g for _, g in paving])
    firm = shapely.union_all([street, walk] + [g for c, g in all_ if c != YARD], grid_size=0.01)
    gap = firm.buffer(1.0, join_style="mitre").buffer(-1.01, join_style="mitre").difference(firm).intersection(land).difference(union([g for _, g in others]))
    shapely.prepare(street), shapely.prepare(walk), shapely.prepare(off)
    kinds, spared, out = STRtree([g for _, g in paving]), [], []
    grassy = [Point(p) for p in grassy]
    for p in polys(gap):
        if p.area < 0.2 or not p.dwithin(street, 0.35) or not p.dwithin(walk, 0.35) or p.intersects(off) or p.buffer(-0.06).is_empty:
            continue
        # A corner where they only touch is no strip between them.
        rim, here = p.buffer(0.3), p.buffer(4).bounds
        street_, walk_ = (clean(shapely.clip_by_rect(g, *here)) for g in (street, walk))
        if min(rim.intersection(street_.boundary).length, rim.intersection(walk_.boundary).length) < 0.5:
            continue
        green = any(p.buffer(0.5).contains(q) for q in grassy)
        if image is not None and not green:
            hue = [yellowness(image, g) for g in (p.buffer(-0.15) if p.buffer(-0.15).area > 0.1 else p, p.buffer(2.5).intersection(union([street_, walk_]).buffer(-0.4)))]
            green = None not in hue and hue[0] - hue[1] > 0.022
        (spared if green else out).append(p)
    say("strips between road and pavement paved", len(out), "m2", round(sum(p.area for p in out)), "left as grass", len(spared), "m2", round(sum(p.area for p in spared)), [[round(v) for v in p.representative_point().coords[0]] for p in sorted(spared, key=lambda p: -p.area)[:12]])
    new = []
    for p in out:
        near = [paving[k] for k in kinds.query(p, predicate="dwithin", distance=0.35)]
        c = max(near, key=lambda e: e[1].intersection(p.buffer(0.35)).area)[0] if near else PATH
        new.append((PATH if c == YARD_ASPHALT else c, p.buffer(0.03, join_style="mitre")))
    first = next((i for i, (c, _) in enumerate(layers) if c == ROAD), len(layers))
    return layers[:first] + new + layers[first:]


def yellowness(image, g):
    """How much more red than blue the photo has within g, as a share of its brightness: about 0 for asphalt, more for grass, green or withered. None where too little is seen."""
    x0, z0, x1, z1 = g.bounds if not g.is_empty else (0, 0, 0, 0)
    px, pz = np.meshgrid(np.arange(x0, x1, 0.2) + 0.1, np.arange(z0, z1, 0.2) + 0.1)
    inside = shapely.contains_xy(g, px, pz)
    if inside.sum() < 5:
        return None
    a = plots.pick(image, px[inside], pz[inside])
    if np.median(a.sum(1)) < 0.05:  # beyond the edge of the photo
        return None
    return float(np.median((a[:, 0] + a[:, 1] - 2 * a[:, 2]) / np.maximum(a.sum(1), 0.05)))


def no_islet_cells(surface):
    """The same in the square metres, where the tip of a verge breaks up into single squares that a wheel would climb."""
    marks, many = ndimage.label(~np.isin(surface, [ROAD, PAINT]), np.ones((3, 3)))
    keys = np.arange(1, many + 1)
    size = ndimage.sum_labels(np.ones_like(surface, float), marks, keys)
    laid = ndimage.sum_labels(np.isin(surface, [COBBLE, PAVER, KERB]) | (surface >= SOLID), marks, keys)
    green = ndimage.sum_labels(np.isin(surface, [LAWN, MEADOW, PLANTS, FOREST]), marks, keys)
    gone = np.flatnonzero((size <= 6) & (laid == 0) & (green < 2)) + 1
    say("square metres of crumbs in the road", int(size[gone - 1].sum()))
    return np.where(np.isin(marks, gone), ROAD, surface).astype(np.uint8)


def level_paint(layers):
    """Cuts every painted piece where the carriageway ends. The game puts each connected piece on one level: a stripe that ran on over the pavement would lie in a trench there.
    What lies wholly off the road stays; of one that does both, the part beyond stays only on asphalt, a hair apart."""
    geoms = [g for _, g in layers]
    tree, out, cut_, dropped = STRtree(geoms), [], 0, 0
    for c, g in layers:
        if c != PAINT:
            out.append((c, g))
            continue
        left, road, even = g, [], []
        for k in sorted(tree.query(g, predicate="intersects"), reverse=True):
            if layers[k][0] == PAINT:
                continue
            got = left.intersection(geoms[k])
            if got.area > 0:
                (road if layers[k][0] == ROAD else even if layers[k][0] in (YARD_ASPHALT, PATH) else []).append(got)
                left = left.difference(geoms[k])
            if left.area < 1e-4:
                break
        on = union(road)
        rest = g.difference(on)
        if on.area < 0.005 or rest.area < 0.005:
            out.append((c, g))
            continue
        cut_ += 1
        parts = [q for q in polys(on.difference(rest.buffer(0.03))) + (polys(union(even).difference(on.buffer(0.03))) if even else []) if q.area > 0.02]
        dropped += not parts
        out += [(c, q) for q in parts]
    say("painted lines cut at the edge of the road", cut_, "gone", dropped)
    return out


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
def arrow(turns):
    """The arrow painted in a lane, 5 m long, as the ways it points: pieces in (forward, right) from its middle."""
    sides = [(1 if t.endswith("right") else -1, t.startswith("slight")) for t in turns if t.endswith(("left", "right")) and not t.startswith("merge")]
    ahead = "through" in turns
    if not sides and not ahead:
        return []
    out = [Polygon([(-2.5, -0.075), (1.1 if ahead else 0.45, -0.075), (1.1 if ahead else 0.45, 0.075), (-2.5, 0.075)])]
    if ahead:
        out.append(Polygon([(1.0, -0.35), (2.5, 0), (1.0, 0.35)]))
    for side, slight in sides:
        at, u = (-0.9 if ahead else 0.4), np.array([0.8, 0.6] if slight else [0.5, 0.866])
        n, a = np.array([-u[1], u[0]]), np.array([at, 0.0])
        b = a + u * 0.75
        out += [Polygon([(v[0], v[1] * side) for v in piece]) for piece in ((a - n * 0.12, b - n * 0.12, b + n * 0.12, a + n * 0.12), (b - n * 0.42, b + u * 1.0, b + n * 0.42))]
    return [shapely.transform(union(out), lambda v: v * [1, 1.35])]


def turning(osm, road, across, signals, crossings):
    """Arrows in the lanes before a junction, where the map says which way each lane turns, and the unbroken lines between those lanes over the last 20 m."""
    paint, shown, starts, many = [], [], defaultdict(list), 0
    runs = []  # one direction of a way: nodes, points, what its lanes are for, how many lanes the carriageway has, kind of road
    for w in osm.ways:
        t = w["t"]
        if t.get("highway") not in CARS or t.get("tunnel") not in (None, "no") or t.get("lane_markings") == "no":
            continue
        one = t.get("oneway") == "yes"
        for key, back in (("turn:lanes", False),) if one else (("turn:lanes:forward", False), ("turn:lanes:backward", True)):
            if t.get(key):
                lanes = t[key].split("|")
                total = max(len(lanes), int(num(t.get("lanes"))) or len(lanes) + (0 if one else 1))
                runs.append((w["nodes"][::-1] if back else w["nodes"], w["pts"][::-1] if back else w["pts"], lanes, total, t["highway"]))
    for r in runs:
        starts[r[0][0]].append(r)
    follows = lambda r: next((q for q in starts[r[0][-1]] if q[2] == r[2] and q[3] == r[3]), None)
    led = {id(q) for r in runs if (q := follows(r)) is not None}
    stops = STRtree(signals + crossings) if signals + crossings else None
    for r in runs:
        if id(r) in led:
            continue
        pts, last, seen = list(r[1]), r, {id(r)}
        while (q := follows(last)) is not None and id(q) not in seen:
            pts, last = pts + list(q[1][1:]), q
            seen.add(id(q))
        line, lanes, total, fast = LineString(pts), r[2], r[3], r[4].startswith(("motorway", "trunk"))
        turns = [lane.split(";") for lane in lanes]
        if line.length < 12 or not any(arrow(t) and t != ["through"] for t in turns):
            continue
        # Cars stop at the lights or before the crossing, or where the way ends.
        at = [line.project(stops.geometries[k]) for k in stops.query(line, predicate="dwithin", distance=0.5)] if stops is not None else []
        end = min((v - (0 if stops is None else 1) for v in at if v > line.length - 40), default=line.length - 6)
        def lane_at(s, k):
            a, b = np.array(line.interpolate(max(0, s - 1)).coords[0]), np.array(line.interpolate(min(line.length, s + 1)).coords[0])
            if np.linalg.norm(b - a) < 0.5:
                return None
            c, d = (a + b) / 2, (b - a) / np.linalg.norm(b - a)
            edge = (-1.8 * total, 1.8 * total, np.array([-d[1], d[0]])) if fast else across(c, d, 14)
            if not edge or not 2.5 * total < edge[1] - edge[0] < 4.7 * total:
                return None
            lo, hi, nrm = edge
            return c + nrm * (lo + (hi - lo) * (total - len(lanes) + k) / total), d, nrm
        for s in np.arange(end - 5.5, 4, -50 if fast else -20)[:3]:
            for k, t in enumerate(turns):
                spot = lane_at(s, k + 0.5)
                for g in arrow(t) if spot else []:
                    c, d, nrm = spot
                    g = shapely.transform(g, lambda v: c + v[:, :1] * d + v[:, 1:] * nrm)
                    # Where lanes part, two ways lie on the same asphalt for a while: its arrows are painted once, and none beside it.
                    if g.within(road) and not any(o != id(r) and math.dist(at_, c) < 2.4 for o, at_, _ in shown):
                        shown.append((id(r), c, g))
                        many += 1
        for k in range(1, len(lanes)) if not fast else ():
            row = [lane_at(s, k) for s in np.arange(max(1, end - 20), end - 0.4, 2.5)]
            row = [q[0] for q in row if q]
            if len(row) > 2 and max(np.linalg.norm(b - a) for a, b in zip(row, row[1:])) < 3.2:
                paint.append(LineString(row).buffer(0.05, cap_style="flat"))
    say("arrows in lanes", many)
    shown = [g for *_, g in shown]
    return [q for q in paint if q.within(road) and not any(q.intersects(g) for g in shown)] + shown


def markings(osm, road, deck):
    """Lane lines and zebra crossings, placed by measuring the real carriageway."""
    shapely.prepare(road)
    paint = []
    roads = [w for w in osm.ways if w["t"].get("highway") in ("secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "motorway", "motorway_link")
             and w["t"].get("tunnel") is None]
    ends, arms = defaultdict(int), defaultdict(int)
    for w in roads:
        for k, n in enumerate(w["nodes"]):
            ends[n] += 1
            arms[n] += 1 if k in (0, len(w["nodes"]) - 1) else 2
    junctions = STRtree(list({n: Point(p) for w in roads for p, n in zip(w["pts"], w["nodes"]) if arms[n] > 2}.values()))

    halves_ = [w for w in roads if w["t"].get("oneway") == "yes" and not w["t"]["highway"].startswith("motorway")]
    half_tree = STRtree([LineString(w["pts"]) for w in halves_])

    def across(p, d, reach=9):
        """Carriageway edges left and right of p, measured square to direction d."""
        nrm = np.array([-d[1], d[0]])
        line = LineString([p - nrm * reach, p + nrm * reach])
        for part in shapely.get_parts(line.intersection(road)):
            if part.geom_type == "LineString" and part.distance(Point(p)) < 0.6:
                s = [float(np.dot(np.array(q) - p, nrm)) for q in part.coords]
                return min(s), max(s), nrm
        return None

    signals = [p for t, p in osm.nodes if t.get("highway") == "traffic_signals"]
    guarded = {(round(p.x, 1), round(p.y, 1)) for t, p in osm.nodes if t.get("highway") == "crossing" and ("traffic_signals" in (t.get("crossing"), t.get("crossing:signals")) or t.get("crossing:signals") == "yes")}
    travel = {}  # at each crossing: the way cars go, whether only that way, and whether there are traffic lights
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
                # Beside a slip road the asphalt is wider than the lanes: there they keep their own width.
                edge = (-1.8 * lanes, 1.8 * lanes, np.array([-d[1], d[0]])) if kind.startswith("motorway") else across(a, d, 11)
                if not edge or edge[1] - edge[0] < 5.2:
                    continue
                lo, hi, nrm = edge
                if lanes == 2 and hi - lo > 13:
                    continue  # measured on into a drive
                for k in range(1, lanes):
                    o = lo + (hi - lo) * k / lanes
                    paint.append(LineString([a + nrm * o, b + nrm * o]).buffer(0.06, cap_style="flat"))
        # A street drawn as two one-way halves with no island between them has a line in the middle too.
        if t.get("oneway") == "yes" and not kind.startswith("motorway"):
            for s in np.arange(2, line.length - 3, 12):
                a, b = (np.array(line.interpolate(v).coords[0]) for v in (s, s + 3))
                if Point(a).within(near_junction) or Point(b).within(near_junction):
                    continue
                for k in half_tree.query(Point(a), predicate="dwithin", distance=7.5):
                    o = halves_[k]
                    if o is w or o["id"] < w["id"]:  # once for both
                        continue
                    other = LineString(o["pts"])
                    s0, s1 = (other.project(Point(v)) for v in (a, b))
                    c, e = (np.array(other.interpolate(v).coords[0]) for v in (s0, s1))
                    if s0 - s1 > 2 and np.linalg.norm(a - c) > 2 and road.contains(LineString([a, c])) and road.contains(LineString([b, e])):  # the other way, on the same asphalt
                        paint.append(LineString([(a + c) / 2, (b + e) / 2]).buffer(0.06, cap_style="flat"))
                        break
        if kind in ("motorway", "motorway_link"):
            half = way_width(t) / 2 - 1.2
            joins = union([LineString(o["pts"]).buffer(way_width(o["t"]) / 2 - 1.0, cap_style="flat") for o in roads if o is not w and o["t"]["highway"] in ("motorway", "motorway_link") and LineString(o["pts"]).dwithin(line, 12)])
            paint += [q for side in ("left", "right") for q in polys(line.parallel_offset(half, side).buffer(0.08, cap_style="flat").difference(joins)) if q.length > 3]
        if cross_tree is not None and not kind.startswith("motorway"):
            for i in cross_tree.query(line, predicate="dwithin", distance=0.3):
                p = crossings[i]
                s = line.project(p)
                a, b = np.array(line.interpolate(max(0, s - 1)).coords[0]), np.array(line.interpolate(min(line.length, s + 1)).coords[0])
                if np.linalg.norm(b - a) < 0.5:
                    continue
                d = (b - a) / np.linalg.norm(b - a)
                found[int(i)].append(d)
                oneway = t.get("oneway") in ("yes", "-1", "reversible") or t.get("junction") == "roundabout"
                lights_ = (round(p.x, 1), round(p.y, 1)) in guarded or any(q.distance(line) < 0.5 and q.distance(p) < 14 for q in signals)
                travel[int(i)] = (-d if t.get("oneway") == "-1" else d, oneway, lights_ or int(i) in travel and travel[int(i)][2])
    zebras, done, stop, islands = [], [], [], 0
    islands_ = STRtree([Polygon(r) for p in polys(road) for r in p.interiors])
    for i, ds in found.items():
        # Where the road is cut in two at the crossing, it is still painted once, square to both halves.
        d = sum(v if np.dot(v, ds[0]) > 0 else -v for v in ds)
        d, c = d / np.linalg.norm(d), np.array(crossings[i].coords[0])
        edge = across(c, d, 14)
        if not edge:
            # In the middle of the street is an island: one half on either side of it.
            nrm = np.array([-d[1], d[0]])
            parts = [sorted(float(np.dot(np.array(q) - c, nrm)) for q in g.coords) for g in shapely.get_parts(LineString([c - nrm * 14, c + nrm * 14]).intersection(road)) if g.geom_type == "LineString" and g.length > 2.8]
            left, right = max((q for q in parts if q[1] < 0), key=lambda q: q[1], default=None), min((q for q in parts if q[0] > 0), key=lambda q: q[0], default=None)
            edge = [(q[0], q[-1], nrm) for q in (left, right) if q and min(abs(q[0]), abs(q[-1])) < 4 and q[-1] - q[0] < 13]
            if not edge:
                continue
        elif not 3 < edge[1] - edge[0] < 26:
            continue
        elif not travel[i][1]:
            # Or the island lies a little to one side of the crossing's point, which is then in one of the halves: the other is painted too.
            lo, hi, nrm = edge
            parts = [sorted(float(np.dot(np.array(q) - c, nrm)) for q in g.coords) for g in shapely.get_parts(LineString([c - nrm * 14, c + nrm * 14]).intersection(road)) if g.geom_type == "LineString"]
            more = [q for q in parts if 2.8 < q[-1] - q[0] < 13 and 0.5 < max(q[0] - hi, lo - q[-1]) < 3.6]
            middle = Point(c + nrm * ((hi + more[0][0]) / 2 if more[0][0] >= hi else (lo + more[0][-1]) / 2)) if more else None
            # The corner of a pavement between two streets is no island: that is a hole in the asphalt.
            if more and hi - lo < 13 and any(islands_.geometries[k].area < 400 for k in islands_.query(middle, predicate="within")):
                edge, islands = [edge] + [(q[0], q[-1], nrm) for q in more[:1]], islands + 1
        for lo, hi, nrm in edge if isinstance(edge, list) else [edge]:
            whole = LineString([c + nrm * lo, c + nrm * hi]).buffer(1.5, cap_style="flat")
            if any(whole.intersection(z).area > 0.15 * whole.area for z in done):
                continue
            # Two that meet at a corner: the stripes of one end where the other begins.
            others = union([z for z in done if z.intersects(whole)]).buffer(0.3)
            done.append(whole)
            n = max(2, int((hi - lo - 0.4) // 1.0))
            for k in range(n):
                m = c + nrm * ((lo + hi) / 2 + (k - (n - 1) / 2) * 1.0)
                stripe = LineString([m - d * 1.5, m + d * 1.5]).buffer(0.25, cap_style="flat")
                zebras += [stripe] if others.is_empty else [q for q in polys(stripe.difference(others)) if q.area > 0.35]
            # At traffic lights cars stop at a line 2.5 m short of it, on their own side.
            along, oneway, lights_ = travel[i]
            if not lights_ or hi - lo < 4:
                continue
            forth = 1 if np.dot(along, d) > 0 else -1
            mid = (lo + hi) / 2 if lo < 0 < hi and not isinstance(edge, list) else None  # beside an island each half has one direction
            for way in (1, -1):
                if oneway and way != forth or not oneway and mid is None and (lo + hi > 0) != (way > 0):
                    continue
                # Whoever has just left the junction does not stop again at its lights.
                if any(np.dot(np.array(junctions.geometries[k].coords[0]) - c, -d * way) > 2 for k in junctions.query(Point(c), predicate="dwithin", distance=22)):
                    continue
                a, b = (lo, hi) if oneway or mid is None else (mid, hi) if way > 0 else (lo, mid)
                stop.append(LineString([c + nrm * (a + 0.25) - d * way * 4.2, c + nrm * (b - 0.25) - d * way * 4.2]).buffer(0.2, cap_style="flat").intersection(road))
    bare_ = [[round(v) for v in crossings[i].coords[0]] for i in found if AREA.contains(crossings[i]) and not any(z.distance(crossings[i]) < 8 for z in done)]
    say("crossings", len(found), "with an island beside their point", islands, "without paint", len(bare_), bare_[:12])
    paint += turning(osm, road, across, signals, [p for i, p in enumerate(crossings) if i in found])
    if done:
        clear = STRtree([z.buffer(0.6) for z in done])
        paint = [q for q in paint if not len(clear.query(q, predicate="intersects"))]
    paint += zebras + [q for g in stop for q in polys(g) if q.area > 0.3]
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
    if whole.area > 0.985 * rect.area and not (underpass.FOUND and max(whole.distance(q) for q in corners) > 0.9):  # on a long block a cut-off corner is a small share, but a roof hangs in the air there
        return None
    line = Polygon(whole.exterior).buffer(over, join_style="mitre", mitre_limit=2.5).simplify(0.08)
    return [[round(float(v), 2) for v in xy] for xy in np.array(line.exterior.coords)[:-1]]


def building_list(osm, land, ground=None):
    named = [(t, g) for t, g in osm.areas if t.get("building") not in (None, "no") and (HOME or t.get("tourism") != "artwork")]  # a sculpture is no shed
    tree = STRtree([g for _, g in named])
    parts = [(t, g) for t, g in osm.areas if t.get("building:part") not in (None, "no") and "roof" != t.get("building:part")]
    part_tree = STRtree([g for _, g in parts])
    pages = facades.survey()
    used, out, more, covered, roofs, stops = set(), [], [], [], [], []
    by_hand = [Point(x, z) for _, x, z in sights.NAMES] + [Point(q[0], q[1]) for q in given("FACTS")] + [Point(p) for p in sights.PITS]
    pitches = [g for t, g in osm.areas if t.get("leisure") == "pitch" and g.area > 300]
    tent = lambda g: any(g.intersection(q).area > 0.85 * max(g.area, q.area) for q in pitches)

    def add(g, reg, t):
        page = facades.match(pages.get(reg.get("c_kiinteistotunnus")), reg.get("katunimi_suomi"), reg.get("osoitenumero"), (reg.get("c_valmpvm") or "")[:4], t.get("name"))
        for p in polys(clean(g)):
            p = p.simplify(0.15)
            if p.area < 5 or not p.within(AREA) and not any(p.contains(Point(q)) for q in given("ACROSS")):
                continue
            if open_roofs.is_open(t, int(reg.get("i_kerrlkm") or 0), t.get("name") in given("OUTLINES") or any(p.buffer(0.5).contains(q) for q in by_hand)):
                if open_roofs.is_stop(t):
                    stops.append(p.centroid)
                else:
                    roofs.append(open_roofs.cover(p, t, num))
                continue
            if any(p.contains(Point(q)) for q in given("GONE")):  # still on the map, no longer there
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
            # A little house for wires or pipes that nobody has described is a pale cabinet of sheet metal.
            cabinet = not reg and tag in ("utility", "service", "transformer_tower") and p.area < 25 and not any(t.get(k) for k in ("height", "building:levels", "building:material", "building:colour"))
            if not use or cabinet:
                use = "shed" if p.area < 60 else "work"
            if not floors:
                floors = 1 if use in ("cabin", "shed") else 2 if p.area < 900 else 3
            per = {"home": 3.0, "house": 2.9, "cabin": 2.5, "shed": 2.6, "work": 3.7}[use]
            height = num(t.get("height"))
            if not height:
                height = 2.2 if cabinet else floors * per + {"home": 1.0, "house": 0.5, "cabin": 0.2, "shed": 0.1, "work": 0.8}[use]
                volume = reg.get("i_raktilav") or 0
                if use == "work" and floors <= 2 and volume:  # halls: volume tells more than floors
                    height = min(max(height, volume / p.area), 16)
            rect = p.minimum_rotated_rectangle
            fill = p.area / rect.area if rect.area else 0
            sides = sorted(np.linalg.norm(np.diff(np.array(rect.exterior.coords)[:3], axis=0), axis=1))
            said = wings.SHAPES.get(t.get("roof:shape"))
            whole_ = fill > 0.86 and not p.interiors and sides[0] < 17
            # Any outline made of wings can carry a pitched roof, not only a rectangle (see wings.py).
            can = whole_ or fill >= 0.8 and not p.interiors and sides[0] < 19 or wings.fits(np.array(p.exterior.coords)[:-1], [np.array(r.coords)[:-1] for r in p.interiors])
            roof = said or ("gabled" if whole_ and use in ("house", "cabin", "shed") or can and p.area > 60 and (use == "home" and 1850 < year < 1962 or use == "house" and not HOME and 0 < year < 1955) else "flat")
            if page.get("shape") and page["shape"] != "flat" and use in ("home", "house") and can:
                roof, said = page["shape"], said or page["shape"]
            if not can and not (said and fill >= 0.8 and not p.interiors):
                roof = "flat"
            # Wings that someone has mapped with their heights say more than one roof over them all.
            if roof != "flat" and (fill < 0.8 or p.interiors) and sum(g.intersection(p).area for i in part_tree.query(p, predicate="intersects") for t_, g in [parts[i]] if num(t_.get("height")) or num(t_.get("building:levels"))) > 0.25 * p.area:
                roof = "flat"
            wall, colour = page.get("wall") or (FACADE.get(str(reg.get("c_julkisivu")), ""), reg.get("colour") or t.get("building:colour"))
            if cabinet:
                wall, colour, roof = "metal", "#c9cbc6", "flat"
            cover, cover_colour = page.get("roof") or ("", None)
            fence, fence_colour = page.get("balcony") or ("", None)

            # Wings and storeys of different heights, where someone has mapped them.
            pieces = []
            if reg.get("roofs"):
                # The city model has each face of the roof: heights are measured, not worked out from storeys.
                y = [ground(*q) for q in p.exterior.coords[:-1]]
                heights = SOURCES[0].storeys(reg["roofs"], p, (min(y) + sum(y) / len(y)) / 2)
                if heights:
                    big = max(heights, key=lambda q: q[0].area)
                    height = big[1]
                    whole = sum(q.area for q, _ in heights)
                    leans = sum(q.area for q, a, b in reg["roofs"] if b - a > 1.2 and q.intersects(p)) > 0.6 * sum(q.area for q, a, b in reg["roofs"] if q.intersects(p))
                    if leans and roof == "flat" and not said and can and whole_:
                        roof = "gabled"
                    if leans and roof != "flat" and big[0].area > 0.75 * whole:
                        height = max(2.7 if use in ("home", "house") else 2.2, min(a for q, a, b in reg["roofs"] if b - a > 1.2 and q.intersects(p)) - (min(y) + sum(y) / len(y)) / 2)
                    else:
                        roof = "flat"
                        floors = max(1, min(floors, round((height - 0.4) / 2.8))) if floors else max(1, round(height / per))
                        if len(heights) > 1 or big[0].area < 0.93 * p.area:
                            for q, up in heights:
                                more.append({
                                    "p": [[round(float(v), 2) for v in xy] for xy in np.array(q.exterior.coords)[:-1]],
                                    **({"i": [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in q.interiors if Polygon(r).area > 2]} if any(Polygon(r).area > 2 for r in q.interiors) else {}),
                                    "h": round(up, 1), "f": max(1, round(up / (height / floors))), "u": use, "r": "flat", "y": year, "m": wall, "g": len(covered),
                                    **({"c": colour} if colour else {}), **({"n": t["name"]} if t.get("name") else {}),
                                })
                            covered[-1] = clean(unary_union([q for q, _ in heights]).buffer(0.05))
                            continue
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
                "m": wall, **({"c": colour} if colour else {}), **({"said": 1} if said else {}),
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
        if best < 0.6 * g.area and open_roofs.is_open(t, 0, False):
            t = {}  # a canopy on a house does not make the house a canopy
        add(g, reg, t)
    seen = STRtree(covered)
    for i, (t, g) in enumerate(named):
        if i not in used and len(seen.query(g, predicate="intersects")) == 0 and t.get("building") != "construction" and t.get("seasonal") != "winter" and t.get("building") != "air-supported" and not tent(g):
            add(g, {}, t)
    # Houses newer than the data, in the place of whatever the data still has there.
    level = lambda ring: (lambda y: (min(y) + sum(y) / len(y)) / 2)([ground(*q) for q in ring])
    for a in given("ADDED"):
        site = clean(Polygon(a["ring"]))
        out, more = ([b for b in part if Polygon(b["p"]).buffer(0).intersection(site).area < 0.5 * Polygon(b["p"]).area] for part in (out, more))
        before = len(out)
        add(site, {}, {"building": {"home": "apartments", "house": "house", "shed": "shed", "cabin": "cabin"}.get(a.get("use", "home"), "office"), "building:levels": str(a["levels"]), "height": str(round(a["top"] - level(a["ring"]), 1)),
                       "start_date": str(a["year"]), **({"name": a["name"]} if a.get("name") else {}), **({"roof:shape": a["roof"]} if a.get("roof") else {})})
        for b in out[before:]:
            b["m"] = a.get("m") or b["m"]
    # Roofs that share ground with houses: over low huts they stay whole, on a taller house only what lies outside its walls is left.
    walls = [(Polygon(b["p"]).buffer(0), b["h"]) for b in out + more]
    beside = STRtree([g for g, _ in walls])
    for t, g in named:
        if not open_roofs.is_open(t, 0, any(g.buffer(0.5).contains(q) for q in by_hand)) or open_roofs.is_stop(t) or not g.within(AREA) or any(r["p"].intersection(g).area > 0.3 * g.area for r in roofs):
            continue
        under = [walls[i] for i in beside.query(g, predicate="intersects")]
        if not under or sum(q.intersection(g).area for q, _ in under) > 0.6 * g.area:
            continue
        tall = [q for q, up in under if up >= 4]
        for p in polys(clean(g.difference(union(tall).buffer(0.02)) if tall else g)):
            if p.area > 5 and p.buffer(-0.5).area > 1:
                low = max((up for q, up in under if up < 4 and q.intersection(p).area > 1), default=0)
                q = open_roofs.cover(p.simplify(0.15), t, num)
                roofs.append(q | ({"h": max(q["h"], round(low + 0.75, 2)), "r": "flat"} if low else {}))
    # Lauttis is modelled by hand on one outline.
    out, more = ([b for b in part if b.get("n") != "Lauttis" and not (HOME and Point(b["p"][0]).buffer(0.5).within(Polygon(lauttis.PYLON).buffer(1)))] for part in (out, more))
    if HOME:
        out.append({"p": lauttis.MALL, "h": 27, "f": 8, "u": "work", "r": "flat", "y": 2016, "m": "brick", "n": "Lauttis"})
        out.append({"p": lauttis.PYLON, "h": 8, "f": 1, "u": "shed", "r": "flat", "y": 2016, "m": "metal", "n": "Lauttis sign"})
    out = [b for b in out if not any(Polygon(b["p"]).convex_hull.contains(Point(p)) for p in [*sights.PITS, *given("OWN_STACKS")])]
    more = [b for b in more if not any(Polygon(b["p"]).convex_hull.contains(Point(p)) for p in [*sights.PITS, *given("OWN_STACKS")])]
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
    solids = [Polygon(b["p"]) for b in out + more]
    lost = [(q[0], q[1]) for q in [(x, z) for _, x, z in sights.NAMES] + list(given("FACTS")) if not any(p.contains(Point(q[0], q[1])) for p in solids)]
    say("places in NAMES or FACTS where no building stands", lost)
    # A model that draws a whole building gets it whole, however many parts it was measured in.
    for g, name in {b["g"]: b["n"] for b in more if b.get("n") in given("WHOLE") and "g" in b}.items():
        parts = [b for b in more if b.get("g") == g]
        more = [b for b in more if b.get("g") != g]
        first = next(b for b in parts if b.get("n") == name)
        shape_ = max(polys(clean(unary_union([Polygon(b["p"], b.get("i", [])).buffer(0.05, join_style="mitre") for b in parts]).buffer(-0.05, join_style="mitre"))), key=lambda q: q.area).simplify(0.1)
        whole = {k: v for k, v in first.items() if k not in ("g", "lo", "i")}
        whole.update({"p": [[round(float(v), 2) for v in xy] for xy in np.array(shape_.exterior.coords)[:-1]], "h": max(b["h"] for b in parts), "f": max(b["f"] for b in parts)})
        if shape_.interiors:
            whole["i"] = [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in shape_.interiors if Polygon(r).area > 2]
        whole.update(given("OUTLINES")[name] if name in given("OUTLINES") else {})
        more.append(whole)
    # Parts of houses above a way that the data has as solid: cut out of whatever stands there, then put back in the air. With `hand` the area's models draw it, by the name it gets.
    above = []
    for a in given("PASSAGES"):
        ring_ = Polygon(a["ring"])
        for b in out + more:
            if "lo" in b or not (g := Polygon(b["p"], b.get("i", [])).buffer(0)).intersection(ring_).area > 0.05:
                continue
            left = max(polys(g.difference(ring_.buffer(0.02, join_style="mitre"))), key=lambda q: q.area, default=None)
            if left is None:
                b["p"] = None
                continue
            b["p"] = [[round(float(v), 2) for v in xy] for xy in np.array(left.exterior.coords)[:-1]]
            b.pop("i", None)
            if rings_ := [[[round(float(v), 2) for v in xy] for xy in np.array(r.coords)[:-1]] for r in left.interiors if Polygon(r).area > 2]:
                b["i"] = rings_
            b.pop("e", None)  # the edge of its roof was that of the old outline
        out, more = ([b for b in part if b["p"]] for part in (out, more))
        name = "Kulkuaukko" if a.get("hand") else None
        above.append({"p": [[round(float(x), 2), round(float(z), 2)] for x, z in a["ring"]], "h": round(a["top"] - level(a["ring"]), 1), "f": a["levels"], "u": a.get("use", "work"), "r": "flat", "y": a.get("year", 0), "m": a.get("m", ""), "lo": a["lo"],
                      **({"c": a["c"]} if a.get("c") else {}), **({"n": name} if name else {})})
    open_ = union([Polygon(a["ring"]).buffer(0.05, join_style="mitre") for a in given("PASSAGES")])
    return out + more + above, union([g.difference(sights.TOWER) for g in covered] + [lauttis.MALL_AREA, sights.FEET]).difference(open_), roofs, stops


# ---- plants -----------------------------------------------------------------------
def plants(classes, buildings, hard, surface, h, photo=None):
    """Trees and bushes as x, z, kind, height and radius of the crown."""
    posts = [g for layer in ("YLRE_Katuosat_piste", "YLRE_Viherosat_piste") for p, g in load(layer) if p["alatyyppi"] in ("Valaisimet", "Kiintopenkki", "Jäteastiat", "Pysäkkikatos")]
    trees = woods.grow(load("Puurekisteri_piste"), surface, h, GRID, hard, buildings, posts, lambda *a: print("  woods:", *a), photo)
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
    if sea.is_empty:
        return []
    left, out = clean(land.intersection(sea.buffer(wide)).difference(union([g for _, g in areas]))), []
    grown = {c: clean(union([g for k, g in areas if k == c]).intersection(sea.buffer(wide + 3))) for c in (SAND, ROCK, REED, FOREST, MEADOW, LAWN)}
    for _ in range(wide + 2):
        for c in grown:
            new = grown[c].buffer(1.02, quad_segs=2).intersection(left)
            if new.area > 0.01:
                out += [(c, p) for p in polys(new.buffer(0.01))]
                left, grown[c] = clean(left.difference(new)), union([grown[c], new])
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


def join_ends(nodes, edges, buildings, barriers, level):
    """Ways that end a few metres short of another, straight ahead, on the same level and with nothing in between, go on into it: a mapper left the gap, and nobody riding there would turn back."""
    degree, joined = defaultdict(int), 0
    for e in edges:
        degree[e["a"]] += 1
        degree[e["b"]] += 1
    walls_, fences = STRtree(buildings), STRtree(barriers)
    # Most ways are far away: told by the square they lie in, which is kept as long as their line is the same.
    boxes = {}

    def within(e, end):
        p, k = e["p"], boxes.get(id(e))
        if k is None or k[0] is not p or k[1] != len(p):
            x, z = zip(*p)
            k = boxes[id(e)] = p, len(p), min(x) - 5, min(z) - 5, max(x) + 5, max(z) + 5
        return k[2] <= end.x <= k[4] and k[3] <= end.y <= k[5]
    for n in [n for n, d in degree.items() if d == 1]:
        own = next(e for e in edges if n in (e["a"], e["b"]))
        if "d" in own or "t" in own or own["a"] == own["b"] or max(map(abs, nodes[n])) > HALF - 20:
            continue
        end, line = Point(nodes[n]), own["p"] if own["b"] == n else own["p"][::-1]
        back = LineString(line[::-1]).interpolate(min(4, LineString(line).length))
        near = [e for e in edges if e is not own and within(e, end) and "d" not in e and "t" not in e and n not in (e["a"], e["b"]) and LineString(e["p"]).distance(end) < 5]
        if not near:
            continue
        e = min(near, key=lambda e: LineString(e["p"]).distance(end))
        other = LineString(e["p"])
        s = other.project(end)
        close = [(abs(s - q), m) for q, m in ((0, e["a"]), (other.length, e["b"])) if abs(s - q) < 3]
        q = Point(nodes[min(close)[1]]) if close else other.interpolate(s)
        link, ahead, on = LineString([end, q]), (end.x - back.x, end.y - back.y), (q.x - end.x, q.y - end.y)
        if link.length > 6.5 or link.length > 0.3 and ahead[0] * on[0] + ahead[1] * on[1] < 0.2 * math.hypot(*ahead) * link.length:
            continue
        if len(walls_.query(link, predicate="dwithin", distance=0.5)) or len(fences.query(link, predicate="intersects")) or abs(level(end.x, end.y) - level(q.x, q.y)) > 0.25 + 0.1 * link.length:
            continue
        if close:
            to = min(close)[1]
        else:
            to, parts = len(nodes), [shapely.get_coordinates(substring(other, *t)).round(2).tolist() for t in ((0, s), (s, other.length))]
            nodes.append(parts[1][0])
            edges.append({**e, "a": to, "p": parts[1]})
            e["b"], e["p"] = to, parts[0]
        at = "b" if own["b"] == n else "a"
        own[at] = to
        own["p"] = own["p"] + [list(nodes[to])] if at == "b" else [list(nodes[to])] + own["p"]
        joined += 1
    say("ways joined to the one ahead", joined)


def no_rings(edges):
    """A way drawn twice between the same two junctions, and rings under 12 m round that are only a slip of the drawing: a rider would be sent round them. Roundabouts stay."""
    rank = {k: i for i, k in enumerate(("secondary", "tertiary", "residential", "unclassified", "living_street", "service", "cycleway", "pedestrian", "track", "path", "footway"))}
    pairs, gone, twice = defaultdict(list), set(), 0
    free = lambda e: not ({"o", "d", "t", "only"} & e.keys())
    for i, e in enumerate(edges):
        pairs[frozenset((e["a"], e["b"]))].append(i)
    for same in pairs.values():
        same.sort(key=lambda i: (free(edges[i]), rank.get(edges[i]["k"], 5)))
        for k, i in enumerate(same[1:], 1):
            line = LineString(edges[i]["p"])
            if free(edges[i]) and any(j not in gone and "only" not in edges[j] and LineString(edges[j]["p"]).hausdorff_distance(line) < 1.5 for j in same[:k]):
                gone.add(i)
                twice += 1
    long = [LineString(e["p"]).length for e in edges]
    at = defaultdict(list)
    for i, e in enumerate(edges):
        if long[i] < 12 and "only" not in e:
            at[e["a"]].append(i)
            at[e["b"]].append(i)
    rings = []
    for i in sorted((i for i, e in enumerate(edges) if long[i] < 12 and free(e)), key=lambda i: -long[i]):
        if i in gone:
            continue
        a, b = edges[i]["a"], edges[i]["b"]
        best, todo = {a: 0.0}, [a]  # the shortest way from one end to the other without it
        while todo and a != b:
            n = todo.pop()
            for j in at[n]:
                m = edges[j]["b"] if edges[j]["a"] == n else edges[j]["a"]
                if j != i and j not in gone and best[n] + long[j] + long[i] < 12 and best[n] + long[j] < best.get(m, 99):
                    best[m] = best[n] + long[j]
                    todo.append(m)
        if b in best:
            gone.add(i)
            rings.append([round(v) for v in edges[i]["p"][0]])
    say("ways drawn twice left out", twice, "small rings opened", len(rings), rings[:12])
    return [e for i, e in enumerate(edges) if i not in gone]


def within_edge(w, rim):
    """The stretches of a way inside the sheet, each with a node of its own where the edge cuts it."""
    line = np.asarray(w.get("line", w["pts"]), float)
    where, more = list(w.get("where", range(len(w["nodes"])))), [line[:1]]
    for i, (a, b) in enumerate(zip(line, line[1:]), 1):  # a long straight piece may come in and go out again between two of its points
        k = max(1, int(np.hypot(*(b - a)) / 8)) if max(np.abs(a).max(), np.abs(b).max()) >= rim else 1
        more.append(a + (b - a) * np.arange(1, k + 1)[:, None] / k)
    place = np.cumsum([0] + [len(m) for m in more[1:]])
    line, where = np.concatenate(more), [int(place[q]) for q in where]
    ok, out = np.abs(line).max(1) < rim, []

    def cut(i, o):
        a, b = line[i], line[o]
        lo, hi = 0.0, 1.0
        for _ in range(30):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if np.abs(a + (b - a) * m).max() < rim else (lo, m)
        return a + (b - a) * lo
    runs, many = ndimage.label(ok)
    for k in range(1, many + 1):
        at = np.flatnonzero(runs == k)
        a, b = at[0], at[-1]
        p, n, i = list(line[a:b + 1]), [w["nodes"][m] for m, q in enumerate(where) if a <= q <= b], [q - a for q in where if a <= q <= b]
        if a > 0:
            p, n, i = [cut(a, a - 1)] + p, [("cut", w["id"], int(a))] + n, [0] + [q + 1 for q in i]
        if b < len(line) - 1:
            p, n, i = p + [cut(b, b + 1)], n + [("cut", w["id"], -int(b))], i + [len(p)]
        if len(n) > 1 and i[0] == 0 and i[-1] == len(p) - 1 and LineString(p).length > 3:
            out.append({**w, "nodes": n, "line": np.array(p), "where": i})  # `pts` stays: decks know their ways by it
    return out


def graph(osm, decks, sea, buildings, bores, level=None):
    """The network the player rides on, and apart from it the roads where only cars may go; both share their nodes."""
    below = {i for b in bores for i in b.ids}

    def rideable(t):
        kind = t.get("highway")
        if not HOME and kinds.cars_only(t):
            return True
        if kind in ("secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "cycleway", "track", "pedestrian"):
            return t.get("area") != "yes"
        if kind == "service":
            return t.get("service") not in ("parking_aisle", "drive-through") and t.get("access") not in ("no",)
        if kind == "path":
            return t.get("bicycle") != "no"
        return kind == "footway" and t.get("footway") not in ("sidewalk", "crossing") and t.get("bicycle") in ("yes", "designated", "permissive")

    ways = [w for w in osm.ways if rideable(w["t"]) and w["id"] not in given("SHUT") and (w["t"].get("tunnel") in (None, "no") or w["id"] in below) and w["t"].get("indoor") != "yes"]
    # A way that runs over the edge is cut there. The sheets made before leave it out whole, and the draft of Espoo or the next sheet stands in for it.
    ways = [q for w in ways for q in ([w] if np.all(np.abs(w["pts"]) < HALF - 8) else within_edge(w, HALF - 8) if underpass.FOUND else [])]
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
                              **({"o": 1} if (t.get("oneway") == "yes" or t.get("junction") == "roundabout") and t["highway"] != "cycleway" else {}), **({"c": 1} if t.get("oneway:bicycle") == "no" else {}), **({"x": 1} if driving.closed(t) else {}), **({"only": 1} if not HOME and kinds.cars_only(t) else {})})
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
    edges = no_rings(edges)
    drives, edges = [{k: v for k, v in e.items() if k != "only"} for e in edges if "only" in e], [e for e in edges if "only" not in e]
    if level:
        join_ends(nodes, edges, buildings, [LineString(w["pts"]) for w in osm.ways if w["t"].get("barrier") in ("fence", "wall", "hedge", "retaining_wall", "guard_rail") or w["t"].get("highway") == "steps"], level)
    # Keep the main connected network, so the rider never starts on an island of path.
    adj = defaultdict(list)
    for i, e in enumerate(edges):
        adj[e["a"]].append(i)
        adj[e["b"]].append(i)
    comp, best, edge = {}, [], {i for n, i in node_ids.items() if isinstance(n, tuple)}
    beyond_ = []  # what goes on over the edge hangs together there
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
        if edge.intersection(group):
            beyond_.append(group)
        if len(group) > len(best):
            best = group
    main = set(best)
    best = best + [n for g in beyond_ if g[0] not in main for n in g]
    ids = {n: i for i, n in enumerate(best)}
    edges = [{**e, "a": ids[e["a"]], "b": ids[e["b"]]} for e in edges if e["a"] in ids]
    for e in drives:
        e.update({k: ids.setdefault(e[k], len(ids)) for k in "ab"})
    return [nodes[n] for n in ids], edges, drives


T0 = time.time()


def peak(who=resource.RUSAGE_SELF):
    """The most memory used so far, GB. On a Mac it is counted in bytes, elsewhere in kB."""
    return resource.getrusage(who).ru_maxrss / (2 ** 30 if sys.platform == "darwin" else 2 ** 20)


def say(*a, was=[0.0]):
    more, was[0] = peak() > was[0] + 0.4, max(was[0], peak())
    print(f"{time.time() - T0:5.1f}s", *a, *([f"[peak {was[0]:.1f} GB]"] if more else []), flush=True)


def mapped_piers(osm):
    piers = [clean(g) for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue") if p["alatyyppi"] == "Laiturit, aallonmurtajat"]
    for w in osm.ways:
        if w["t"].get("man_made") == "pier":
            shut = w["nodes"][0] == w["nodes"][-1] and len(w["pts"]) > 3
            piers.append(clean(Polygon(w["pts"])) if shut else LineString(w["pts"]).buffer(num(w["t"].get("width"), 2.0) / 2, cap_style="flat"))
    return piers


def land_piers(osm, land, sea):
    """Pontoons and jetties that a city's map has as land: strips under 5 m wide with water on both sides, where a pier is mapped too. Nothing grows on them."""
    mapped = union(mapped_piers(osm)).buffer(1)
    shapely.prepare(mapped)
    thin = [p for p in polys(land.intersection(sea.buffer(6)).difference(land.buffer(-2.5).buffer(2.6))) if p.area > 6]
    return [p for p in thin if mapped.intersects(p) and p.boundary.intersection(sea.buffer(0.05)).length > 0.6 * p.length]


def single_walls(osm):
    """A wall mapped twice, a few decimetres apart, crumples the ground between: only the longer line stays where two run side by side."""
    walls_ = sorted((w for w in osm.ways if w["t"].get("barrier") in ("wall", "retaining_wall") and len(w["pts"]) > 1), key=lambda w: -LineString(w["pts"]).length)
    lines = [LineString(w["pts"]) for w in walls_]
    tree, gone, more, found = STRtree(lines), set(), [], []
    for k, (w, line) in enumerate(zip(walls_, lines)):
        beside = [lines[j] for j in tree.query(line, predicate="dwithin", distance=0.6) if j < k and id(walls_[j]) not in gone and not lines[j].equals(line)]
        near = union([q.buffer(0.6, cap_style="flat") for q in beside]) if beside else None
        both = [q for q in lines_of(line.intersection(near)) if q.length > 3] if near is not None else []
        if not both:
            continue
        gone.add(id(w))
        found.append([round(sum(q.length for q in both)), *(round(v) for v in both[0].interpolate(0.5, normalized=True).coords[0])])
        for q in lines_of(line.difference(union([b.buffer(0.02, cap_style="flat") for b in both]))):
            if q.length > 1.5:
                more.append({**w, "pts": shapely.get_coordinates(q), "nodes": [w["nodes"][0], *[f"{w['id']}/{len(more)}/{i}" for i in range(len(q.coords) - 1)]]})
    osm.ways = [w for w in osm.ways if id(w) not in gone] + more
    say("walls mapped twice, metres", sum(f[0] for f in found), sorted(found, reverse=True)[:12])


def steep_banks(survey, road, ways):
    """Ground drawn as carriageway that is far too steep for one, away from every way: banks of crushed stone, and those that are green in the photo."""
    k = np.arange(2 * HALF) - HALF + 0.5
    px, pz = np.meshgrid(k, k)
    gz, gx = np.gradient(ndimage.uniform_filter(survey[:2 * HALF, :2 * HALF].astype(float), 3))
    slope = np.hypot(gx, gz)
    may = slope > 0.12
    shapely.prepare(road)
    shapely.prepare(ways)
    may[may] = shapely.contains_xy(road, px[may], pz[may])
    may[may] = ~shapely.contains_xy(ways, px[may], pz[may])
    core = ndimage.binary_opening(may & (slope > 0.3), np.ones((4, 4)))
    all_ = ndimage.binary_dilation(core, iterations=4, mask=may | core)
    image, out, ways_at, road_at = None if HOME else plots.photo(), ([], []), Near(ways), Near(road)
    label, n = ndimage.label(all_)
    for i, at in enumerate(ndimage.find_objects(label), 1):
        m = label[at] == i
        if (m & core[at]).sum() < 24:
            continue
        x, z = px[at][m], pz[at][m]
        r, g, b = plots.pick(image, x, z).T if image is not None else (np.zeros(1),) * 3
        shape = union(shapely.box(x - 0.5, z - 0.5, x + 0.5, z + 0.5)).buffer(1.2)
        # Along the lanes it ends in one smooth line, a shoulder's width from them. Only what lies round here is asked: with all the streets of the map each bank takes a second.
        round_ = shape.envelope.buffer(20)
        lanes = clean(clipped(ways_at.to(round_), round_)).buffer(1.0)
        shape = clean(shape.union(lanes).buffer(3).buffer(-3).difference(lanes).buffer(-0.4).buffer(0.4).simplify(0.15))
        shape = shape.intersection(road_at.to(shape))
        # Live grass is green and dry grass yellow; crushed stone and bare building ground are grey.
        out[int(np.median(2 * g - r - b) > 0.09 or np.median(r - b) > 0.055)].extend(p for p in polys(shape) if p.area > 12)
    return out


FAILED = []


def attempt(what, make, instead):
    """What comes last and can be made again alone (far.py, stops.py, racks.py): a fault there must not throw away the hour of work before it. The map is written, and the build ends with an error."""
    try:
        return make()
    except Exception:
        traceback.print_exc()
        FAILED.append(what)
        say("FAILED, left out:", what)
        return instead


def main():
    osm = Osm()
    if gone := [Point(q) for q in given("GONE")]:  # still on the map, no longer there
        osm.areas = [(t, g) for t, g in osm.areas if t.get("building") in (None, "no") or not any(g.contains(q) for q in gone)]
    for s in SOURCES:
        lines = STRtree([LineString(w["pts"]) for w in osm.ways if w["t"].get("barrier")])
        osm.ways += [w for w in s.ways(lines) if LineString(w["pts"]).within(AREA.buffer(-1))]
    single_walls(osm)
    mats = sports.lay(osm.areas, say)
    sea = union([g for _, g in load("Merialue_kantakartasta")]).intersection(AREA)
    storeys_up(osm)
    named_bridges(osm)
    underpass.find(osm, way_width, HALF, say)
    dem, lakes = flown_heights(osm), []
    if not HOME:
        say("ground carried on over underpasses, m2", underpass.carry_over(osm, dem, way_width))
        say("ways carried on over tunnels, m2", *underpass.over_tunnels(osm, dem, way_width))
        say("lanes above underpasses made level, m2", underpass.level_roads(osm, dem, way_width, driving.STREETS | {f"{k}{l}" for k in ("motorway", "trunk", "primary") for l in ("", "_link")}))
    if not HOME:  # Lauttasaari's pond and stream are made by hand
        sea, lakes = ponds.split(sea, osm.areas, dem, union([g for t, g in osm.areas if t.get("building") not in (None, "no")]).buffer(0.6), AREA, HALF, say)
    sea = sea.union(union([LineString(p).buffer(half, cap_style="flat") for p, half in given("STRAITS") or []])).intersection(AREA)
    if SURVEYED:  # beyond the survey, and just inside its border, where the city's sea ends a little early
        things = json.loads((CACHE / "far" / "osm.json").read_text())["elements"]
        dry = far.dry_land(things, lambda g: Osm.xy([(p["lon"], p["lat"]) for p in g]), SQUARE.buffer(3000))
        sea = sea.union(AREA.difference(Polygon(SURVEYED).buffer(-4)).difference(dry).buffer(0.05)).intersection(AREA)
    if KNOWN:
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
    h, upper, stairs, survey, raw, flown = terrain(sea, osm, dem)
    bores = underpass.bores(osm, survey, way_width)
    say("terrain", h.shape, round(float(h.max()), 1), "m; land km2", round(land.area / 1e6, 2))

    decks = bridges(osm, h, flown)
    over_ends(decks)
    say("bridges", len(decks))
    deck_all = union([d["outline"] for d in decks])

    # Surfaces, low to high priority.
    low, green, street_green, hard, base_cars, rough_cars = [], [], [], [], [], []
    for t, g in osm.areas:
        c = osm_area_class(t)
        if c is not None and t.get("natural") not in ("coastline", "water"):
            low.append((c, g))
    low.sort(key=lambda e: (e[0] in HARD, -e[1].area))
    # A plot of offices or a hotel is not asphalt from edge to edge: where trees stand close, the photo from the air shows a wood.
    yards_ = union([g for t, g in osm.areas if t.get("landuse") in ("industrial", "commercial", "retail") and osm_area_class(t) == YARD_ASPHALT]).difference(union([g for t, g in osm.areas if t.get("amenity") == "parking"]))
    if not yards_.is_empty:
        close, few = woods.groves(yards_)
        groves = [p for p in polys(close.intersection(yards_)) if p.area > 60]
        # A few trees stand in a bed of their own, not in the asphalt.
        low += [(LAWN, p) for p in polys(few.intersection(yards_).difference(close)) if p.area > 3] + [(FOREST, p) for p in groves]
        say("woods on plots called commercial or industrial", len(groves), "m2", round(sum(p.area for p in groves)))
    low += [(SAND, p) for p in new_sand] + [(SAND, p) for g in strips for p in polys(g)]
    low += given("BASE")  # where the map calls a garden an asphalt yard, or says nothing
    courts_ = union([g for t, g in osm.areas if (t.get("leisure") == "pitch" or sports.is_track(t)) and osm_area_class(t) != GRAVEL])
    carriageway, bays, register = [], [], load("YLRE_Katu_ja_viherosat_kaikki_alue")
    # Cycle lanes painted on the carriageway are part of it: no kerb runs between them and the cars.
    asphalt = union([g for p, g in register if p["paatyyppi"] == "Ajorata" and p["alatyyppi"] != "Koroke"])
    asphalt_, beside_road = Near(asphalt), Near(asphalt.buffer(0.15))
    painted = [clean(g) for p, g in register if p["alatyyppi"] == "Pyöräilyalue/kaista" and p.get("materiaali") != "Noppakivi" and clean(g).boundary.intersection(beside_road.to(g)).length > 0.15 * g.length]
    cycle_lanes = union(painted)
    # The register may call a whole street concrete where the map, drawn from photos, says asphalt: the map is right. Raised crossings and small squares keep their stone.
    streets_ = [(w["t"].get("surface"), LineString(w["pts"])) for w in osm.ways if w["t"].get("highway") in CARS]
    in_streets, relaid = STRtree([l for _, l in streets_]), []
    def asphalted(p, g):
        if (p["paatyyppi"], p["alatyyppi"]) != ("Ajorata", "Ajorata") or g.area < 150 or ylre_class(p) != PAVER:
            return False
        inside = defaultdict(float)
        for i in in_streets.query(g, predicate="intersects"):
            inside[streets_[i][0] == "asphalt"] += streets_[i][1].intersection(g).length
        if inside[True] > max(20, 3 * inside[False]):
            relaid.append([round(v) for v in g.centroid.coords[0]])
            return True
        return False
    for p, g in register:
        c = ROAD if asphalted(p, clean(g)) else ROAD if p["alatyyppi"] == "Pyöräilyalue/kaista" and any(q.equals(clean(g)) for q in painted) else ylre_class(p)
        if c is None:
            continue
        g = clean(g)
        if p["alatyyppi"] == "Tonttiliittymä" and g.buffer(-0.6).is_empty:
            continue  # the mouth of a drive so shallow that it is only a bulge in the kerb
        if c in (GRAVEL, SAND, LAWN, MEADOW) or p.get("aluetieto") == "Piha":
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
    say("streets of concrete that are asphalt", relaid)
    # The register counts the banks between lanes as street. Nobody drives there: they are loose stone or grass.
    kerbless = given("KERBLESS")
    stones, grass = steep_banks(survey, union(carriageway).intersection(AREA), union([LineString(w["pts"]).buffer(way_width(w["t"]) / 2 + 0.5) for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"].get("tunnel") in (None, "no")]))
    if stones or grass:
        banks_ = union(stones + grass)
        kerbless = kerbless + [list(p.exterior.coords) for p in polys(banks_.buffer(0.5).simplify(0.1))]  # nor is there a kerb at their foot
        say("banks that are no carriageway, m2 of stone", round(sum(p.area for p in stones)), "of grass", round(sum(p.area for p in grass)), [[round(v) for v in p.centroid.coords[0]] for p in sorted(stones + grass, key=lambda p: -p.area)[:12]])
        hard = [(c, q) for c, g in hard for q in ([g] if c != ROAD or not g.intersects(banks_) else polys(g.difference(banks_)))] + [(GRAVEL, p) for p in stones]
        carriageway = [g if not g.intersects(banks_) else clean(g.difference(banks_)) for g in carriageway]
        green += [(MEADOW, p) for p in grass]
    hard.sort(key=lambda e: e[0] == ROAD)
    paved = union([g for _, g in hard])
    near_paved = paved.buffer(2.5)
    solid = union([g for t, g in osm.areas if t.get("building") not in (None, "no")])
    still = {n for w in osm.ways if w["t"].get("bridge") not in (None, "no") or w["t"].get("tunnel") not in (None, "no") for n in w["nodes"]}
    drawn = [w for w in osm.ways if w["t"].get("highway") in ROAD_WIDTH and w["t"]["highway"] != "steps" and w["t"].get("area") != "yes"]
    service = STRtree([LineString(w["pts"]) for w in drawn if w["t"]["highway"] == "service"])
    shapely.prepare(solid)
    curves.round_ways(drawn, lambda w: 10 if w["t"]["highway"] in CARS else 5, still, solid)
    ways, drive_ways, paved_at, near_at = [], [], Near(paved), Near(near_paved)
    for w in sorted(osm.ways, key=lambda w: w["t"].get("highway") in CARS):
        t = w["t"]
        if t.get("highway") not in ROAD_WIDTH or (t.get("area") == "yes" and t["highway"] != "service") or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or t.get("indoor") == "yes" or t["highway"] == "steps" and way_class(t) == WOOD:
            continue
        line, width, c = LineString(w.get("line", w["pts"])), way_width(t), way_class(t)
        for piece in shapely.get_parts(line.difference(paved_at.to(line))):
            if t["highway"] not in CARS:
                # A path drawn just beside the real pavement is that pavement. Only what leads away from it is new.
                beside = [q for q in shapely.get_parts(piece.intersection(near_at.to(piece))) if q.length > 25]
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
    # Tracks off the street lie in stone dust where nothing else is drawn.
    track, beds, tram_room = rails.collect(osm.ways, osm.nodes, AREA, say)
    ways += [(GRAVEL, q) for g in beds for q in polys(g.difference(paved))]
    # Where strips meet, corners are rounded: wide ones for cars, small ones for people.
    apart = union([solid, deck_all.buffer(3)] + [b.cut.buffer(3) for b in bores])  # ways at different heights do not meet
    # The measured outlines are a few straight lines too. What a bend gives up goes to its neighbour.
    def beside(pieces, others):
        near = STRtree([g for _, g in others])
        return [(others[int(near.nearest(p.representative_point()))][0], p.buffer(0.01)) for p in pieces]
    # The city draws a road in pieces that meet with a gap of a hair: closed first, or each end is rounded and kerbs run out into the lanes.
    cars_only = union(carriageway).buffer(0.05, join_style="mitre").buffer(-0.05, join_style="mitre")
    # Where a way of the map goes on from a measured area nothing is rounded off, or crumbs of grass and paving are left lying across it.
    onto = union([apart, union([g for _, g in ways]).intersection(paved)])
    # The mouths of drives stand out from the pavement on purpose.
    mouths_ = union([clean(g).buffer(-0.05) for p, g in register if p["alatyyppi"] == "Tonttiliittymä"])
    with ProcessPoolExecutor(2) as pool:
        (wider, narrower), (more, less) = pool.map(curves.ease_outline, (cars_only, paved), (12, 6), (onto, onto), (True, True), (None, mouths_))
    crumbs = beside(narrower, [e for e in hard if e[0] != ROAD] + street_green + green)
    # With nothing beside it, it is part of the garden there.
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
    # What lies between a road and a path belongs to the path: as road it would put a step into the kerb where the gap begins.
    beside_path = lambda p: next((ways[k][0] for k in kinds.query(p, predicate="dwithin", distance=0.05) if ways[k][0] != ROAD), ways[int(kinds.nearest(p.representative_point()))][0])
    ways = [(ways[int(kinds.nearest(p.representative_point()))][0], p) for p in small] + [(beside_path(p), p) for p in slits] + ways + [(ROAD, p) for p in fresh]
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
    bed = union([LineString(r["p"]).buffer(1.6, cap_style="flat") for r in track.get("rails", [])])  # no kerb lies across a track, and none ends one in an arc
    kerb = kerb.boundary.difference(kerb.boundary.intersection(crossing.buffer(-0.17).union(inside)).buffer(0.2))
    kerb_lines = shapely.line_merge(kerb.difference(deck_all.intersection(ends.buffer(5))).difference(union([bed] + [Polygon(p) for p in kerbless])))
    # Nor does a scrap of pavement between two stretches of carriageway: there the track goes on in the asphalt.
    in_bed = [p for p in polys(bed.difference(union([road, deck_all]).buffer(0.02))) if p.area < 30 and len([q for q in polys(p.buffer(0.3).intersection(road)) if q.area > 0.2]) > 1]
    say("scraps across tram tracks", len(in_bed))
    kerb = kerb_lines.buffer(0.13, cap_style="flat")
    # Where drives cross it, crumbs of kerb would be left lying on the asphalt.
    kerb = union([p for p in polys(kerb) if p.area > 0.8]).difference(union([Polygon(p) for p in kerbless] + [g for c, g in sights.GROUND if c in HARD and not HOME]))
    say("surfaces", len(low), len(green), len(hard), "osm ways", len(ways))

    bldg, footprints, roofs, stops = building_list(osm, land, lambda x, z: height_at(h, x, z))
    say("buildings", len(bldg))
    opened, shut_ = passages.cut(bldg, [(w["through"], LineString(w["pts"])) for w in osm.ways if passages.tagged(w.get("through", {}))], way_width, num, lambda t: t["highway"] in CARS | {"service"}, given("CLOSED"))
    say("ways through houses", sum(len(b.get("t", [])) for b in bldg), "in houses", sum("t" in b for b in bldg), "still shut", shut_)
    footprints = footprints.difference(opened)
    solid_all = solid
    solid = [clean(Polygon(b["p"], b.get("i", [])).buffer(0).difference(opened)) if "t" in b else clean(Polygon(b["p"], b.get("i", []))) for b in bldg if b.get("lo", 0) < 2.5]
    nodes, edges, drives = graph(osm, decks, sea, solid, bores, lambda x, z: float(height_at(h, x, z)))
    say("road graph", len(nodes), len(edges), "for cars only", len(drives), "m", round(sum(LineString(e["p"]).length for e in drives)))
    passages.fit(edges, bldg, say)
    # Houses in gardens: what their roofs are, and which way the street lies. Without the photo nothing of this is known, and all stays as the register has it.
    # Not on Lauttasaari: the photo is not fetched, as hardly any house there is a villa in a garden (10 of kind "house"). So its roofs, fronts, paths to doors and hedges stay plain.
    image, homes = None if HOME else plots.photo(), plots.Villas(bldg)
    door_paths, unkerbed = [], []
    level_drives = kerbside.yard_drives(edges, [(p, clean(g)) for p, g in register], union([g for c, g in low + green + hard if c == YARD_ASPHALT]), say)
    if image is not None:
        say("roofs by the photo: tiled", *plots.roofs(bldg, eaves, image, homes), "flat instead of pitched")
        # Also streets nobody can reach on this map, as across a strait: the same house must look the same on the next map.
        beyond = [LineString(w["pts"]) for w in osm.ways if w["t"].get("highway") in driving.STREETS | {"service"} and w["t"].get("tunnel") in (None, "no")]
        ridden = STRtree([LineString(e["p"]) for e in edges])
        beyond = [q for q in beyond if not len(ridden.query(q.interpolate(0.5, normalized=True), predicate="dwithin", distance=4))]
        say("houses that know their street", plots.fronts(bldg, [LineString(e["p"]) for e in edges if e["k"] in driving.STREETS or e["k"] == "service"] + beyond, homes))
        say("groups of houses alike", plots.alike(bldg))
        on_plots, unkerbed = plots.drives([(p, clean(g)) for p, g in register], edges, homes)
        kerb = union([p for p in polys(kerb.difference(on_plots)) if p.area > 0.3])
        fences_ = [(kind, LineString(w["pts"])) for w in osm.ways if (kind := {"retaining_wall": "wall", "fence": "fence", "hedge": "hedge", "wall": "wall"}.get(w["t"].get("barrier")))] + [(b["k"], LineString(b["p"])) for b in given("BARRIERS")]
        own_plots = [Polygon(p) for p in given("OWN_PLOTS")]
        calm = ndimage.gaussian_filter(raw, 0.8)
        door_paths, told = plots.front_paths([b for b in bldg if not any(p.intersects(Polygon(b["p"])) for p in own_plots)], union([all_ways, *fresh]), solid, sea, fences_,
                                             lambda x, z: ndimage.map_coordinates(calm, [np.asarray(z) + HALF - 0.5, np.asarray(x) + HALF - 0.5], order=1, mode="nearest"), (PAVER, GRAVEL, YARD_ASPHALT))
        say("paths to front doors", told)
    laid = 0
    for b in bldg:
        b.pop("said", None)
        p = Polygon(b["p"], b.get("i", [])).buffer(0)
        if b["r"] == "flat" or "lo" in b or p.area >= 0.8 * p.minimum_rotated_rectangle.area and not b.get("i"):
            continue
        roof = wings.lay(b["p"], b.get("i", []), b["r"], 0.2 if b["u"] == "shed" else 0.45, wings.PITCH.get(b["u"], 0.62))
        b.pop("e", None)
        if roof:
            b["o"], laid = roof, laid + 1
        else:
            b["r"] = "flat"
    say("pitched roofs", sum(b["r"] != "flat" for b in bldg), "of them over wings", laid, "flat", sum(b["r"] == "flat" for b in bldg))
    # Islands laid by hand part a crossing as measured ones do.
    on_ground = road.difference(union([deck_all] + ([] if HOME else [g for c, g in sights.GROUND if c in (COBBLE, PAVER, KERB) and g.area < 60])))
    paint = markings(osm, on_ground, deck_all)
    # Beside a cycle lane a line, broken where cars have to use the lane to pass each other.
    for g in painted:
        for q in shapely.get_parts(g.boundary.intersection(beside_road.to(g)).simplify(0.1)):
            middle = q.interpolate(0.5, normalized=True).buffer(4)
            narrow = asphalt_.to(middle).intersection(middle).area < 26
            paint += [substring(q, s, min(s + 1, q.length)).buffer(0.05, cap_style="flat") for s in np.arange(0.5, q.length, 2)] if narrow else [q.buffer(0.05, cap_style="flat")] if q.length > 2 else []
    if not HOME:
        setts = union([g for c, g in hard if c == COBBLE]).buffer(0.3)  # that line is on asphalt or slabs, never on the strip of setts beside them
        paint += [q for g in plots.halves(osm) for q in polys(g.difference(road).difference(setts)) if q.area > 0.4]
    say("markings", len(paint))
    if not HOME:
        low = shore_gaps(land, sea, low + green) + low
    sandy = union([g for c, g in low + green + (sights.GROUND if HOME else []) if c == SAND])  # sand laid by hand runs out into the water too
    stony, strand = stony_shore(sea, wild, union([all_ways.buffer(3.5), solid_all.buffer(4), sandy.buffer(4), bare.buffer(0.5), deck_all.buffer(3)]))
    strand = union([strand.intersection(wild), rubble.intersection(land)]).difference(union([all_ways.buffer(1), bare]))
    heaps = polys(rubble.intersection(land))
    rings = [sea.buffer(q).boundary for q in np.arange(0.5, 12, 0.6)] if heaps else []
    for g in heaps:
        for ring_ in rings:
            for ring in shapely.get_parts(ring_.intersection(g)):
                if ring.geom_type == "LineString" and ring.length > 4:
                    stony.append([(round(p.x, 1), round(p.y, 1)) for p in (ring.interpolate(d) for d in np.arange(0, ring.length, 2.0))])
    # Beds drawn side by side do not quite meet.
    green, street_green = ([(c, g.buffer(0.06, join_style="mitre") if c in (LAWN, MEADOW, PLANTS, FOREST) else g) for c, g in part] for part in (green, street_green))
    lakes = ponds.clear([(p, *rest) for g, *rest in lakes for p in polys(g.difference(sea))], polys(all_ways), AREA if underpass.FOUND else None)
    pond_beds = [(PAVER if kind == "pool" else GRAVEL, ponds.bed(g, kind)) for g, _, kind, _ in lakes]
    say("stony shore m", round(sum(LineString(q).length for q in stony)), "m2", round(strand.intersection(land).area))
    slopes = []
    paved_ = union([g for c, g in low if c in HARD and c != ROAD]).difference(union([g for _, g in green + street_green])).union(union([g for c, g in hard if c in HARD and c != ROAD]))
    kept_ = union([road, solid_all.buffer(0.8), deck_all] + [g.buffer(0.4) for _, g in ways] + [Polygon(p) for p in given("NO_CUTS")] + [b.cover for b in bores])
    if not HOME:  # never tried on Lauttasaari, where such places are made by hand
        slopes = banks(survey, paved_.intersection(land), kept_)
        say("steep paving turned into banks", len(slopes), "m2", round(sum(p.area for p in slopes)), [[*(round(v) for v in p.representative_point().coords[0]), round(p.area)] for p in sorted(slopes, key=lambda p: -p.area)[:12]])
    beside_ = [p for b in bores for p in mouth_banks(b, survey, paved_.intersection(land), kept_)]
    slopes = slopes + beside_
    say("paved banks at the mouths of underpasses made green", len(beside_), "m2", round(sum(p.area for p in beside_)))
    pontoons = land_piers(osm, land, sea)
    say("jetties mapped as land", len(pontoons), "m2", round(sum(p.area for p in pontoons)), [[round(v) for v in p.representative_point().coords[0]] for p in pontoons[:12]])
    floors_ = open_roofs.paved_floors(roofs, union([g for c, g in low + ways + hard if c in HARD and c != WOOD] + [road]), union([solid_all, sea, deck_all]), union([g for t, g in osm.areas if t.get("leisure") in ("park", "pitch", "playground")]), say)
    layers = [(YARD, AREA)] + low + green + street_green + [(PAVER, p) for p in pontoons] + [(YARD_ASPHALT, p) for p in floors_] + [(c, g) for c, g, *_ in door_paths] + [(GRAVEL, p) for p in polys(strand)] + [(PAVER, g) for g in lauttis.PAVED] + ways + hard + bends + [(LAWN, p) for p in slopes] + [(PAVER, g) for g in lauttis.SQUARE] + [(GRAVEL, manor.GARDEN), (PAVER, manor.SLABS)] + bjerges.GROUND + church.GROUND + (sights.GROUND if HOME else [(c, g.buffer(0.06, join_style="mitre") if c == LAWN else g) for c, g in sights.GROUND]) + cafe.GROUND + brook.GROUND + mouths + pond_beds + [(ROAD, p) for p in in_bed] + landings(decks) + open_shore(osm) + [(KERB, g) for g in polys(kerb)] + [(PAINT, p) for p in paint]
    room, laid, lanes = below_decks(osm, decks, road, kerb, land)
    shapely.prepare(room)
    first = next((i for i, (c, _) in enumerate(layers) if c == PAINT), len(layers))
    # Streets and paths that an area lays by hand may run beneath a bridge too.
    by_hand_ = [] if HOME else [(c, q) for c, g in sights.GROUND if c in (ROAD, PATH) for q in polys(g.intersection(room))]
    layers = layers[:first] + [(GRAVEL, p) for p in polys(room)] + laid + by_hand_ + [(c, q) for c, g in layers[first:] for q in (polys(g.difference(room.difference(lanes))) if c == PAINT and room.intersects(g) else [g])]
    say("ground beneath bridges m2", round(room.area), "of it carriageway", round(lanes.area))
    layers = no_scraps(layers, deck_all.buffer(3))
    layers = no_islets(layers, polys(footprints), deck_all.buffer(3))
    layers = no_slots(layers, deck_all.buffer(3))
    layers = no_verges(layers, land, union([solid_all, deck_all.buffer(3)]), image, given("VERGES") or [])
    stairs += tidy.ways_up(given("TERRACES"))
    flights = steps.collect([w for w in osm.ways if w["id"] not in given("SHUT")], way_width, AREA.buffer(-3).difference(sea), [s.EDGE.buffer(3).union(s.UPPER) for s in SITES] + [church.AREA.buffer(3), bjerges.PLOT.buffer(1), sights.TOWER, deck_all] + [Polygon(p) for p in given("OWN_PLOTS")], [Polygon(b["p"]) for b in bldg], stairs, say)
    steps_ = tidy.treads(flights + stairs)
    layers = tidy.slivers(layers, solid, [LineString(w["pts"]) for w in osm.ways if w["t"].get("barrier") in ("wall", "retaining_wall") and len(w["pts"]) > 1], steps_, union([deck_all.buffer(3), sea.buffer(2)] + [s.EDGE.buffer(4).union(s.UPPER) for s in SITES]), say)
    layers = tidy.specks(layers, union([solid_all, deck_all.buffer(3)]), say)
    layers = level_paint(layers)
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
            jobs.append((x0, z0, [(layers[i][0], clipped(clean(geoms[i]), b)) for i in ids], land.intersection(b), [UPPER, covers]))
    with ProcessPoolExecutor(6) as pool:  # one for every core would take more memory than it saves time
        tiles = [t for t in pool.map(tile_mesh, jobs, chunksize=2) if t[2]]
    del jobs, geoms, layers, tree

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
        meshes.clear()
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
    surface = no_islet_cells(surface)

    # Whole-map class polygons, for scattering plants.
    classes = {c: MultiPolygon([p for t in tiles if c in t[3] for p in polys(t[3][c])]) for c in PLANTED}
    hard_all = union([g for c, g in hard] + [g for _, g in ways] + [deck_all] + [g for _, g, *_ in door_paths])
    del tiles
    trees = plants(classes, footprints, hard_all, surface, h, None if image is None or HERE.sources else lambda x, z: plots.pick(image, x, z))
    del classes
    # The register and the road lines disagree by a metre here and there: nobody rides through a trunk.
    lines = STRtree([LineString(e["p"]) for e in edges])
    trees_room = riding_room(edges, 0.35).union(tram_room)
    shapely.prepare(trees_room)
    trees = [u for t in trees for u in [behind_kerb(t, surface, lines, trees_room)] if u]
    trees = [t for t in trees if not shapely.contains_xy(tram_room, t[0], t[1])] if track else trees
    trees = [t for t in trees if t[2] in ("bush", "log") or not len(lines.query(Point(t[0], t[1]), predicate="dwithin", distance=1.1))]
    trees = open_roofs.clear(trees, roofs)
    courts = yards.collect(osm.areas)
    trees = yards.bare(trees, courts, say)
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
    hand_set = {(t[0], t[1]) for t in sights.TREES}  # they know their place: no later rule moves or drops them
    shaped = union([b.rect(-underpass.REACH, b.len + underpass.REACH, b.w / 2 + 1.2) for b in bores])
    trees = [t for t in trees if not shaped.contains(Point(t[0], t[1]))]
    if HOME:
        trees = [t for t in trees if brook.LINE.distance(Point(t[0], t[1])) > 1.7 and brook.DECK.distance(Point(t[0], t[1])) > 1.6] + [[*t] for t in brook.TREES]
        trees = [t for t in trees if cafe.DECK.distance(Point(t[0], t[1])) > 0.6 and not Polygon(cafe.OUTLINE).buffer(0.6).contains(Point(t[0], t[1]))] + [[*t] for t in cafe.TREES]
    say("trees and bushes", len(trees))

    centres = np.arange(2 * HALF) - HALF + 0.5
    shapely.prepare(strand)
    paved_ = np.isin(surface, list(HARD)) & ~((surface == GRAVEL) & shapely.contains_xy(strand, *np.meshgrid(centres, centres)))
    in_ponds = ponds.mask(lakes, HALF)
    paved_ &= ~in_ponds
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
    # Trams climb evenly: their tracks are graded as streets are.
    tram_ways = [] if HOME else [{"k": "tram", "p": shapely.get_coordinates(q).tolist(), "w": 3.2, "a": -k, "b": -k - 0.5} for k, r in enumerate(track.get("rails", []), 1) for q in lines_of(LineString(r["p"]).difference(deck_all.buffer(6))) if q.length > 12]
    drawn_walls = [w for w in osm.ways if w["t"].get("barrier") in ("wall", "retaining_wall") and np.all(np.abs(w["pts"]) < HALF - 6) and not LineString(w["pts"]).within(MAPPED_WALLS)]
    h, cells, blocks, cuts, cut_cells, drops, moved, fine = fine_heights(raw, survey, h, paved_, built, by_hand, bores, surface == WATER, edges + tram_ways, surface, [w["pts"] for w in drawn_walls], decks, sea, sandy, (lambda p: homes.stuff(p) is not None) if image is not None else lambda p: False, lines_of(kerb_lines), lakes,
                                                                               union([onwards(LineString([t[:2], t[2:4]]), 5).buffer(t[4] / 2 + 0.3, cap_style="flat") for b in bldg for t in b.get("t", [])]))  # nothing stands before a way through a house
    for w, p in zip(drawn_walls, moved):
        w["pts"] = p
    surface[in_ponds] = WATER  # nobody rides, walks or parks there; the mesh has the bed
    trees = [t for t in trees if not in_ponds[min(2 * HALF - 1, max(0, int(t[1] + HALF))), min(2 * HALF - 1, max(0, int(t[0] + HALF)))]]
    faces = STRtree([LineString(p) for p in [*drops, *moved] if len(p) > 1])
    trees = [t for t in trees if not len(faces.query(Point(t[0], t[1]), predicate="dwithin", distance=0.5 if t[2] == "bush" else 0.8))]
    say("cells with fine heights", len(cells))
    under = []
    for b, (ya, yb, top, over) in zip(bores, cuts):
        strips = b.strips([(int(way_class(w["t"])), way_width(w["t"])) for w in b.ways])
        under.append({"a": [*np.round(b.at(0), 2), round(ya, 2)], "b": [*np.round(b.at(b.len), 2), round(yb, 2)], "w": b.w, "c": round(top, 2), "s": strips, "h": sorted(over.items())})

    heights = np.round((h + 5) * 500).astype(np.uint16)  # 2 mm steps from -5 m

    deck_out, fitted = [], 0
    for d in decks:
        # A footbridge of planks is planks from edge to edge.
        base = WOOD if all(way_class(w["t"]) == WOOD for w in d["ways"]) else PATH
        inside = [(base, d["outline"])]
        # Main roads: one carriageway with a line along each side, and a kerb between it and the paths.
        main = [w for w in d["ways"] if w["t"]["highway"] == "secondary" or not HOME and w["t"]["highway"] in ("motorway", "motorway_link")]
        lined, carriageway = [], []
        if main:
            fits = deck_sides(main[0], road) if len(main) == 1 else None
            shape = Polygon([*fits[0].coords, *fits[1].coords[::-1]]).buffer(0) if fits else None
            fitted += shape is not None
            if fits and max(main[0].get("past", (6, 6))) > 9:
                shape = shape.union(onwards(deck_way(main[0]), 3).buffer(way_width(main[0]["t"]) / 2, cap_style="flat"))
            whole = union([shape] if fits else [onwards(deck_way(w), 3).buffer(way_width(w["t"]) / 2, cap_style="flat") for w in main]).buffer(1.2, join_style="mitre").buffer(-1.05, join_style="mitre")
            carriageway = [(KERB, whole.buffer(0.3, join_style="mitre")), (ROAD, whole)]
            # Along the sides only: a line across the end would tell everyone to stop.
            # `v` in deck_sides points to the left of the drawing's line, as parallel_offset counts with z downwards.
            lined = [(PAINT, g.buffer(0.06, cap_style="flat")) for side, other in (fits, fits[::-1]) for d_ in (0.12, -0.12) for g in [side.parallel_offset(d_)] if g.distance(other) < side.distance(other)] if fits else [(PAINT, side.buffer(0.06, cap_style="flat")) for w in main for o in (-1, 1) for side in shapely.get_parts(deck_way(w).parallel_offset(way_width(w["t"]) / 2 - 0.12, "left" if o < 0 else "right"))]
        for w in sorted(d["ways"], key=lambda w: (w["t"]["highway"] in CARS)):
            if w["t"]["highway"] in CARS:
                inside += carriageway  # over the paths, under the lanes
                carriageway = []
            ext = deck_way(w)
            # On past the end of the deck, which cuts it: no path or kerb is left lying across the road there.
            inside.append((way_class(w["t"]), shape if main and fits and w is main[0] else onwards(ext, 3).buffer(way_width(w["t"]) / 2, cap_style="flat")))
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

    say("decks as wide as the road before them", fitted)

    def ring(p):
        return [[round(float(v), 2) for v in q] for q in np.array(p.simplify(0.1).exterior.coords)[:-1]]

    # Piers: city register first, then OSM ones it lacks.
    piers = [p for p in polys(union(mapped_piers(osm)).difference(land)) if p.area > 2]
    if not HOME:  # a platform on piles near the shore is reached by a gangway, which the map often leaves out
        reached = [p for p in piers if 0.3 < p.distance(land) < 7 and not any(q is not p and q.distance(p) < 1 for q in piers)]
        piers = polys(union(piers + [LineString(shapely.shortest_line(p, land)).buffer(0.6, cap_style="square") for p in reached]).difference(land))
        say("gangways to platforms off the shore", len(reached))

    lamps, hung, benches, bins, shelters = [], [], [], [], []
    for layer in ("YLRE_Katuosat_piste", "YLRE_Viherosat_piste"):
        for p, g in load(layer):
            target = {"Valaisimet": lamps, "Kiintopenkki": benches, "Jäteastiat": bins, "Pysäkkikatos": shelters}.get(p["alatyyppi"])
            if target is lamps and "riippuva" in (p.get("materiaali") or ""):
                target = hung  # on a wire over the street, without a post of its own
            if target is not None and AREA.contains(g):
                target.append(g)
    shelters += [p for p in stops if AREA.contains(p) and all(p.distance(q) > 14 for q in shelters)]  # those only the open map knows
    # Several bins round one bench in the register: one is enough.
    bins = [p for k, p in enumerate(bins) if all(p.distance(q) > 6 for q in bins[:k])]
    if not HOME:  # measured beside a wall, but the wall is drawn past it: they stand outside
        houses_ = [p for g in solid for p in polys(g)]  # with their courtyards, and without what stands on posts
        in_house, shifted_ = STRtree(houses_), 0
        for part in (benches, bins):
            for k, p in enumerate(part):
                for i in in_house.query(p, predicate="within")[:1]:
                    q = shapely.get_point(shapely.shortest_line(p, houses_[i].boundary), 1)
                    l = p.distance(q) or 1
                    part[k], shifted_ = Point(q.x + (q.x - p.x) / l * 0.45, q.y + (q.y - p.y) / l * 0.45), shifted_ + 1
            part[:] = [p for p in part if not len(in_house.query(p, predicate="within"))]
        say("bins and benches moved out of houses", shifted_)
    have = STRtree(lamps + hung)
    lamps += [p for t, p in osm.nodes if t.get("highway") == "street_lamp" and AREA.contains(p) and not len(have.query(p, predicate="dwithin", distance=5))]
    lamps += [Point(p) for p in given("LAMPS")]
    if track:
        gone = [len(part) for part in (lamps, benches, bins, shelters)]
        lamps, benches, bins, shelters = ([p for p in part if not shapely.contains_xy(tram_room, p.x, p.y)] for part in (lamps, benches, bins, shelters))
        say("furniture on tram tracks left out", [a - len(b) for a, b in zip(gone, (lamps, benches, bins, shelters))])
    lamps = [q for p in lamps if not any(math.dist(p.coords[0][:2], l) < 1.5 for l in given("NO_LAMPS")) and (q := ashore(p, land, [deck_all, *piers]))]
    road_tree = STRtree([LineString(e["p"]) for e in edges])
    lines = [LineString(e["p"]) for e in edges]

    streets = [LineString(e["p"]) for e in edges if e["k"] in driving.STREETS and "d" not in e and not e.get("t")]
    street_tree = STRtree(streets)

    # Along tram streets the lamps hang from the trams' wires, and the register leaves them out.
    if track:
        hung += [p for p in rails.lamps(track, streets, lamps + hung) if AREA.contains(p)]

    def facing(p, tree=road_tree, lines=lines):
        """Direction from p to the nearest road or path, so lamps and benches face it; shelters look at streets only."""
        q = lines[tree.nearest(p)]
        n = q.interpolate(q.project(p))
        return [round(p.x, 1), round(p.y, 1), round(math.atan2(n.x - p.x, n.y - p.y), 2)]

    def gates(line):
        """Openings where a road or path crosses a fence or wall, also at a point where one stretch of road ends and the next begins."""
        found = [edges[k] for k in road_tree.query(line, predicate="intersects") if not edges[k].get("t")]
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
        beam = {"m": "beam"} if kind == "guard_rail" and "building" not in w["t"] else {}  # steel beams that hold cars back
        kind = {"retaining_wall": "wall", "guard_rail": "rail", "handrail": "rail"}.get(kind, kind)
        if kind in ("fence", "hedge", "wall", "rail") and w["id"] not in brook.FENCES | sights.OWN_FENCES and np.all(np.abs(w["pts"]) < HALF) and not LineString(w["pts"]).within(MAPPED_WALLS):
            for piece in lines_of(LineString(w["pts"]).difference(shaped).difference(on_decks).difference(gates(LineString(w["pts"])))):
                barriers.append({"k": kind, "p": np.round(np.array(piece.coords), 2).tolist(), **({"h": num(w["t"]["height"])} if num(w["t"].get("height")) else {}), **beam})

    by_hand_, taken_, held_ = barriers[:len(manor.HEDGES) + HOME] if HOME else given("BARRIERS"), kerbside.lanes(edges + drives), kerbside.holding(moved, fine)
    barriers = kerbside.clear(barriers, on_ground, riding_room(edges).union(tram_room), by_hand_, taken_, held_, say)
    if image is not None:
        for b in barriers:
            if b["k"] == "wall" and "m" not in b and (m := homes.stuff(b["p"])):
                b.update({"m": m, "h": b.get("h") or round(0.7 + 0.8 * plots.chance(*b["p"][0], 2), 2)})
        register = [(p, clean(g)) for p, g in load("YLRE_Katu_ja_viherosat_kaikki_alue")]
        more, told, holes = plots.frontage(register, homes, [LineString(b["p"]) for b in barriers] + [LineString(p) for p in drops], [(LineString(e["p"]), e["w"]) for e in edges if not e.get("t")] + [(line, w) for *_, line, w in door_paths],
                                    union([footprints.buffer(0.8), sea.buffer(3), deck_all.buffer(6)]), image, union([Polygon(p) for p in given("OWN_PLOTS")]), len(barriers))
        barriers = [q for b in barriers for q in ([b] if not any(h.intersects(LineString(b["p"])) for h in holes) else [{**b, "p": np.round(shapely.get_coordinates(p), 2).tolist()} for p in lines_of(LineString(b["p"]).difference(union(holes))) if p.length > 0.4])]
        more = kerbside.clear(more, on_ground, riding_room(edges).union(tram_room), [], taken_, held_, say)
        barriers += more
        # Hedges and fences are open where a path to a front door goes through.
        gaps = union([line.buffer(w / 2 + 0.15, cap_style="flat") for *_, line, w in door_paths])
        shapely.prepare(gaps)
        barriers = [q for b in barriers for q in ([b] if b["k"] not in ("hedge", "fence") or not gaps.intersects(LineString(b["p"])) else
                                                  [{**b, "p": np.round(shapely.get_coordinates(p), 2).tolist()} for p in lines_of(LineString(b["p"]).difference(gaps)) if p.length > 0.8])]
        say("villa fronts m", told, "gates", sum(b["k"] == "gate" for b in more))
        grown = STRtree([LineString(b["p"]) for b in barriers if b["k"] != "gate"])
        trees = [t for t in trees if (t[0], t[1]) in hand_set or not len(grown.query(Point(t[0], t[1]), predicate="dwithin", distance=max(0.9, t[3] / 2) if t[2] == "log" else 0.9 if t[2] == "bush" else 0.4))]

    barriers = tidy.rails(barriers, flights, fine, surface, solid, by_hand_, say)
    trees = tidy.trees(trees, barriers, drops, flights + stairs, surface, solid, riding_room(edges, 0.35).union(tram_room), hand_set, tidy.in_leaf(lambda x, z: plots.pick(image, x, z)) if HERE.sources and image is not None else None, say)
    lost = [t[:2] for t in sights.TREES if not any(math.hypot(u[0] - t[0], u[1] - t[1]) < 0.1 for u in trees)]
    say("trees set by hand", len(sights.TREES), "dropped", lost)

    stacks = []
    for t, g in osm.areas:
        if t.get("man_made") in ("chimney", "storage_tank", "tower") and AREA.contains(g) and not any(g.dwithin(Point(p), 3) for p in given("OWN_STACKS")):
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
    bay_marks = []
    parked = car_parks.parked(aisles, edges, degree, surface, HALF, trees, [(p.x, p.y) for p in lamps + bins + benches + shelters] + [c[:2] for c in sights.CLEAR], [LineString(b["p"]) for b in barriers], [b["p"] + b["p"][:1] for b in bldg], solid + list(getattr(cycle_lanes, "geoms", [cycle_lanes])) + [Point(x, z).buffer(r + 0.3) for x, z, r, *_ in stacks], lambda x, z: float(height_at(h, x, z)), bay_marks)
    if bay_marks:
        mats["lines"] = mats.get("lines", []) + bay_marks
    say("lines between bays", len(bay_marks))
    parked, mats["lines"] = bays_.lay(given("BAYS"), parked, mats.get("lines", []), [(p.x, p.y) for p in lamps + bins + benches + shelters] + [t[:2] for t in trees if t[2] != "bush"], say)
    # A bay read from the photo may reach into the lane between the rows: no car there.
    bay_parks = [Polygon(p["o"]) for p in given("BAYS")]
    if bay_parks:
        lane_, many_ = riding_room(edges, -0.3), len(parked)  # the wheels and shoulders of who rides there, no more
        parked = [c for c in parked if not any(g.contains(Point(c[:2])) for g in bay_parks) or not lane_.intersects(Polygon(car_parks.box(*c[:3])))]
        say("cars in bays that stood in the lane", many_ - len(parked))
    # None stands across a wall or on a bank.
    level = lambda c: (lambda y: max(y) - min(y) < 0.9)([float(fine[int(round(z)) + HALF, int(round(x)) + HALF]) for x, z in car_parks.box(*c[:3])])
    parked = [c for c in parked if level(c) and not len(faces.query(Polygon(car_parks.box(*c[:3])), predicate="intersects"))]
    steps.beside(flights, edges, say)
    # Places built by hand have their own rails.
    own_rails = union([s.EDGE.buffer(4).union(s.UPPER) for s in SITES] + [church.AREA.buffer(4), bjerges.PLOT.buffer(2), sights.TOWER.buffer(2)] + [Polygon(p) for p in given("OWN_PLOTS")])
    barriers = guards.on_top(barriers, faces.geometries, fine, riding_room(edges).union(tram_room), lambda b: any(b is h for h in by_hand_) or own_rails.intersects(LineString(b["p"])), say)
    more = [b for b in guards.rails(barriers, drops, fine, surface, riding_room(edges).union(tram_room), say) if not own_rails.intersects(LineString(b["p"]))]
    if not HOME:
        guards.on_brink(more, guards.sided(faces.geometries, fine), riding_room(edges).union(tram_room), lambda b: False, say)
    barriers += more
    barriers, drops = kerbside.open_steps(barriers, drops, flights, say)
    parked = yards.off_cars(parked, courts)
    parked = [c for c in parked if not tram_room.intersects(Polygon(car_parks.box(*c[:3])))]
    roofs = open_roofs.stand(open_roofs.once(roofs), footprints, riding_room(edges, 0.35), lambda x, z: surface[int(z + HALF), int(x + HALF)] < SOLID)
    held = STRtree([Point(p) for r in roofs for p in r["s"]])
    parked = [c for c in parked if not len(held.query(Polygon(car_parks.box(*c[:3])), predicate="dwithin", distance=0.15))]
    say("open roofs", len(roofs), "with posts", sum(len(r["s"]) for r in roofs), "bus shelters only the open map has", len(stops))
    # Not half on the grass: with the smaller patches of paving, under carports for instance, the middle of a car says little.
    def on_soft(c):
        sx, cx = math.sin(c[2]), math.cos(c[2])
        at_ = [surface[min(2 * HALF - 1, int(c[1] + cx * u - sx * v + HALF)), min(2 * HALF - 1, int(c[0] + sx * u + cx * v + HALF))] for u, v in ((0, 0), (1.8, 0.7), (1.8, -0.7), (-1.8, 0.7), (-1.8, -0.7))]
        return sum(q >= SOLID or q in (YARD, PATH, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, REED) for q in at_) > 1
    many_ = len(parked)
    parked = [c for c in parked if not on_soft(c)]
    say("cars half on the grass left out", many_ - len(parked))
    if not HOME:  # nobody stops beside a motorway or its ramps, nor on the paving between them
        fast = STRtree([LineString(e["p"]).buffer(e["w"] / 2 + 1) for e in [*edges, *drives] if e["k"].startswith(("motorway", "trunk", "primary"))])
        parked = [c for c in parked if not len(fast.query(Polygon(car_parks.box(*c[:3])), predicate="intersects"))]
    say("parked cars", len(parked))
    terraces, barriers, drops, walled = tidy.terraces(given("TERRACES"), bldg, surface, barriers, drops)
    # Rails above drops have come in since the trees were looked at.
    trees = tidy.trees(trees, barriers, drops, flights + stairs, surface, solid, union([riding_room(edges, 0.35), tram_room] + [Polygon(car_parks.box(*c[:3])).buffer(0.4) for c in parked]), hand_set, None, say)
    # A street may run on for some metres over the end of a footbridge: two lanes do not fit between its rails, so cars turn before it.
    narrow = STRtree([d["outline"] for d in decks if d["body"].area / max(1, d["axis"].length) < 5 and not any(w["t"]["highway"] in driving.STREETS for w in d["ways"])] or [Polygon()])
    many = Counter(n for e in edges + drives if e["k"] in driving.STREETS for n in (e["a"], e["b"]))
    # Only where the street itself comes to its end there: others run through beneath the bridge.
    ends_ = [e for e in edges + drives if e["k"] in driving.STREETS and "d" not in e and not e.get("t") and any(many[e[k]] == 1 and len(narrow.query(Point(e["p"][q]), predicate="dwithin", distance=0.3)) for k, q in (("a", 0), ("b", -1)))]
    for e in ends_:
        e["x"] = 1
    say("streets that end on a footbridge, closed to cars", [e.get("n", "-") for e in ends_])
    driving.lay(edges + drives, drivable, union([cycle_lanes] + bays), [Polygon(car_parks.box(x, z, a, 0.2)) for x, z, a, _ in parked] + [Point(t[0], t[1]).buffer(0.35) for t in trees if t[2] != "bush"] + [LineString(b["p"]).buffer(0.2) for b in barriers if b["k"] != "gate"], say)
    if underpass.FOUND:
        parked, had = driving.clear_of(parked, edges + drives, lambda x, z, a: Polygon(car_parks.box(x, z, a))), parked
        say("parked cars taken out of the lane", len(had) - len(parked), [[round(v) for v in c[:2]] for c in had if c not in parked])

    # Lamps by rule come last, so that what is known keeps its place. Not among what is made by hand on Lauttasaari.
    own_ground = [s.EDGE.buffer(16) for s in SITES] + ([church.AREA.buffer(6), bjerges.PLOT.buffer(3), Polygon(cafe.OUTLINE).buffer(25), brook.LINE.buffer(8), sights.TOWER.buffer(6)] if HOME else [])
    taken = [t[:2] for t in trees if t[2] != "bush"] + [(p.x, p.y) for p in bins + benches + shelters] + [c[:2] for r in roofs for c in r["s"]]
    dark = lights.Dark([(p.x, p.y) for p in lamps + hung], surface, HALF, union([riding_room(edges, 0.3), tram_room, deck_all, *own_ground] + [Polygon(car_parks.box(*c[:3])).buffer(0.4) for c in parked] + [Point(c[:2]).buffer(c[2]) for c in sights.CLEAR]), taken)
    lawful = AREA.buffer(-12).difference(sea)
    lit = [(q, way_width(w["t"])) for w in osm.ways if w["t"].get("lit") == "yes" and w["t"].get("highway") in ROAD_WIDTH and w["t"].get("tunnel") in (None, "no") and w["t"].get("bridge") in (None, "no") and w["t"].get("indoor") != "yes"
           and not w["t"]["highway"].startswith("motorway") and w["t"].get("footway") != "crossing" for q in lines_of(LineString(w["pts"]).intersection(lawful))]
    gardens = np.zeros_like(surface, dtype=bool)
    for b in bldg:
        if b["u"] == "house":
            x, z = (int(np.mean([p[k] for p in b["p"]]) + HALF) for k in (0, 1))
            gardens[max(0, z - 16):z + 17, max(0, x - 16):x + 17] = True
    say("lamps by rule: platforms", lights.platforms(dark, track.get("rails", [])), "squares", lights.squares(dark, np.isin(surface, [COBBLE, PAVER, WOOD]), gardens), "lit ways", lights.ways(dark, lit))
    lamps = [facing(p) for p in lamps]
    if not HOME:
        lamps = [[*p, lights.BOLLARD] if k in low else p for low in [lights.low(lamps)] for k, p in enumerate(lamps)]
    lamps += [[*facing(Point(x, z)), *([kind] if kind else [])] for x, z, kind in dark.new]
    lamps = tidy.lamps(lamps, flights, say)
    tidy.apart(bldg, say)

    places = [{"n": t["name"], "x": round(p.x, 1), "z": round(p.y, 1), "k": t.get("place") or t.get("natural") or t.get("railway") or t.get("highway") or t.get("shop") or t.get("amenity") or ""}
              for t, p in osm.nodes if t.get("name") and AREA.contains(p) and (t.get("place") or t.get("natural") or t.get("railway") in ("station", "tram_stop"))]

    shore = [ring_ for p in polys(land) for ring_ in [p.exterior, *p.interiors]]
    shore = [np.round(np.array(r.simplify(0.04 if sandy.dwithin(r, 1) else 0.15).coords), 2).tolist() for r in shore if r.length > 8]
    world = {
        "area": ID, "rules": 1, "half": HALF, "grid": GRID, "tile": TILE, "tiles": rows, "origin": [E0, N0],
        "buildings": bldg, "bridges": deck_out, "nodes": nodes, "edges": edges, **({"drives": drives} if drives else {}), "trees": trees,
        "signals": signals.collect(osm, AREA, say),
        "rubble": [[[round(x, 1), round(z, 1)] for x, z in p] for p in given("RUBBLE")],
        "piers": [ring(p) for p in piers], "lamps": lamps, "benches": [facing(p) for p in benches],
        "bins": [[round(p.x, 1), round(p.y, 1)] for p in bins], "shelters": [facing(p, street_tree, streets) for p in shelters], "hung": [facing(p, street_tree, streets)[:2] for p in hung],
        "cars": parked, "barriers": barriers, "yards": courts, **mats, **track, "steps": flights, "stacks": stacks, "roofs": roofs, "places": places, "shore": shore, "stony": stony, **({"brook": brook.COURSE} if HOME else {"ponds": ponds.world(lakes, ponds.reeds(lakes, None if HERE.sources else image, plots.pick))}),
        "upper": {"o": [s.UPPER.exterior.coords[:-1] for s in SITES], "h": sorted(upper.items())}, "stairs": stairs, "floors": cafe.FLOORS + given("FLOORS") + terraces, "under": under, "far": attempt("the far land", lambda: far.build(say, [b["p"] for b in bldg]), far.nothing()), "block": lauttis.BLOCK + manor.BLOCK + bjerges.BLOCK + church.BLOCK + given("BLOCK") + walled, "drops": drops, **entries.reachable(entries.find(say), bldg, barriers, say), "flush": kerbless + unkerbed + level_drives,
    }
    world.update(attempt("tram platforms", lambda: platforms.find(world, say, surface, (ROAD, PAINT)), {}))
    world.update(attempt("bicycle racks", lambda: bike_racks.find(world, surface, say), {}))  # after the platforms, which take room
    OUT.mkdir(parents=True, exist_ok=True)
    tiles_.write(world, struct.pack("<II", *heights.shape) + heights.tobytes() + b"\0" * (-heights.nbytes % 4) + surface.tobytes() + struct.pack("<I", len(cells)) + cells.tobytes() + blocks.astype("<i2").tobytes() + cut_cells + bytes(blob), OUT, say)
    # Over 3 GB something compares everything with everything, or a whole photo is kept as decimals.
    say("peak memory GB", round(peak(), 1), "largest worker", round(peak(resource.RUSAGE_CHILDREN), 1))
    if FAILED:
        raise SystemExit(f"{OUT} is written, but without {', '.join(FAILED)}")


if __name__ == "__main__":
    main()
