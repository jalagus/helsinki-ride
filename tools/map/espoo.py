"""Espoo's own data, handed to the build as if it were Helsinki's: the same names of layers, kinds and materials.

An area that lies in Espoo has "espoo" among its `sources` in area.py. Then `fetch.py` downloads what `JOBS` lists, and `build.py` asks here for whatever it asks
Helsinki for: `features(layer)`, `heights(dem)`, `ways()` for fences, walls and hedges, `lamps()`.

Sources: City of Espoo, base map, street and park register, buildings and city model (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx), and the elevation model
of 2 m of the National Land Survey of Finland (CC BY 4.0, copy at CSC, https://www.nic.funet.fi/index/geodata/mml/dem2m/). Layers that ask for a login are left alone.
The base map is a drawing: edges of asphalt, paths, yards and rock as lines with heights, and a mark inside each area that says what it is. `patches()` makes areas of it.
"""
import colorsys
import json
import math
import xml.etree.ElementTree as ET
from collections import defaultdict
from functools import lru_cache

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

import kinds
from area import CACHE, E0, HALF, KNOWN, N0

DIR = CACHE / "espoo"
WFS = "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName={}&bbox={}"
WMS = "https://kartat.espoo.fi/teklaogcweb/wms.ashx?service=WMS&version=1.1.1&request=GetMap&layers={}&styles=&format=image/jpeg&srs=EPSG:3879&bbox={},{},{},{}&width={}&height={}"
PHOTOS = {y: f"Ortokartta_{y}" for y in ("2015", "2017", "2019", "2021", "2023", "2024")}
LAYERS = ["GIS:Rakennukset", "GIS:InfStreet", "GIS:InfPark", "GIS:InfVegetationPoint", "GIS:InfEquipment", "GIS:Vesialueet",
          *(f"kanta:{k}" for k in ("Rakennus", "Rakenne", "Rakennelma", "Liikennevayla", "Kevyenliikenteenvayla", "Silta", "MuuMaa-alue", "Metsa", "Kasviryhma", "Vesikohde", "Pensasaita",
                                   "Lehtipuu", "Havupuu", "Kivi", "Polku", "Korkeuspiste", "Liikunta-alue", "Jyrkanne")), "bldg:building_lod2", "bldg:building_lod3", "frn:cityfurniture_lod3"]
_x0, _x1 = (min(p[0] for p in KNOWN), max(p[0] for p in KNOWN)) if KNOWN else (-HALF, HALF)
_box = f"{E0 + _x0 - 40},{N0 - HALF},{E0 + _x1 + 40},{N0 + HALF}"
DEM = "https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/"


def sheets(margin=0):
    """Sheets of the elevation model that cover the map: name, west and north edge in EPSG:3067. Only those round Otaniemi are listed; the index is at the address above."""
    from pyproj import Transformer
    e, n = Transformer.from_crs(3879, 3067, always_xy=True).transform([E0 - HALF, E0 + HALF, E0 - HALF, E0 + HALF], [N0 - HALF, N0 - HALF, N0 + HALF, N0 + HALF])
    known = {"L4131G": (374000, 6672000), "L4131H": (374000, 6678000), "L4133A": (380000, 6672000), "L4133B": (380000, 6678000), "L4132G": (374000, 6684000), "L4134A": (380000, 6684000)}
    return {k: (a, b) for k, (a, b) in known.items() if a < max(e) + margin and a + 6000 > min(e) - margin and b > min(n) - margin and b - 6000 < max(n) + margin}


def photo_url(e, n, size, px, year="2024"):
    """The city's aerial photo of a square, by its south-west corner."""
    return WMS.format(PHOTOS[year], e, n, e + size, n + size, px, px)


def jobs():
    return [(DIR / f"{l.replace(':', '_')}.xml", WFS.format(l, _box), None) for l in LAYERS] + [(DIR / f"{k}.tif", f"{DEM}{k[:2]}/{k[:3]}/{k}.tif", None) for k in sheets(4600)]


# ---- reading GML ---------------------------------------------------------------
_name = lambda e: e.tag.rsplit("}", 1)[-1]


def _points(e):
    """All positions below an element, in the game's metres, with height where given."""
    out = []
    for p in e.iter():
        if _name(p) == "pos":
            v = [float(q) for q in p.text.split()]
            out.append((v[0] - E0, N0 - v[1], v[2] if len(v) > 2 else math.nan))
        elif _name(p) == "posList":
            v = np.array(p.text.split(), float).reshape(-1, int(p.get("srsDimension", 3 if len(p.text.split()) % 2 else 2)))
            out += [(q[0] - E0, N0 - q[1], q[2] if len(q) > 2 else math.nan) for q in v]
    return out


def _arc(p):
    """Points along arcs given by three points each."""
    out = [p[0]]
    for a, b, c in zip(p[::2], p[1::2], p[2::2]):
        d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
        if abs(d) < 1e-6:
            out += [b, c]
            continue
        s = [q[0] ** 2 + q[1] ** 2 for q in (a, b, c)]
        x, z = (s[0] * (b[1] - c[1]) + s[1] * (c[1] - a[1]) + s[2] * (a[1] - b[1])) / d, (s[0] * (c[0] - b[0]) + s[1] * (a[0] - c[0]) + s[2] * (b[0] - a[0])) / d
        r, t = math.dist((x, z), a[:2]), [math.atan2(q[1] - z, q[0] - x) for q in (a, b, c)]
        turn = (t[2] - t[0]) % (2 * math.pi)
        if (t[1] - t[0]) % (2 * math.pi) > turn:
            turn -= 2 * math.pi
        n = max(2, min(48, math.ceil(abs(turn) * r / 1.0)))
        out += [(x + r * math.cos(t[0] + turn * k / n), z + r * math.sin(t[0] + turn * k / n), a[2] + (c[2] - a[2]) * k / n) for k in range(1, n + 1)]
    return out


def _shapes(e):
    """Lines, points and polygons below an element: (kind, points or rings)."""
    k = _name(e)
    if k in ("Polygon", "PolygonPatch", "Triangle"):
        rings = {"exterior": [], "interior": []}
        for r in e:
            if _name(r) in rings:
                rings[_name(r)].append(_points(r))
        yield "area", rings["exterior"] + rings["interior"]
    elif k == "Point":
        yield "point", _points(e)
    elif k in ("LineString", "LineStringSegment", "Arc", "ArcString"):
        p = _points(e)
        yield "line", _arc(p) if "Arc" in k and len(p) > 2 else p
    elif k == "Curve":
        parts = [p for c in e for q in c for _, p in _shapes(q)]
        yield "line", [p for i, part in enumerate(parts) for p in (part if i == 0 else part[1:])]
    else:
        for c in e:
            yield from _shapes(c)


@lru_cache(None)
def read(layer):
    """What a layer has here: (its fields, [(kind, points)])."""
    out = []
    path = DIR / f"{layer.replace(':', '_')}.xml"
    for _, e in ET.iterparse(path):
        if _name(e) != "featureMember":
            continue
        for f in e:
            t, g = {}, []
            for c in f.iter():
                if not len(c) and c.text and c.text.strip():
                    t.setdefault(_name(c), c.text.strip())
                elif _name(c) == "stringAttribute":
                    t[c.get("name")] = (c[0].text or "").strip()
            for c in f:
                if _name(c) in ("sijainnit", "Geometry", "geometry", "lod3Geometry", "alue") or any(_name(q) in ("Polygon", "PolyhedralSurface", "Point", "LineString", "Curve") for q in c):
                    g += _shapes(c)
            out.append((t, g))
        e.clear()
    return out


def polygon(rings):
    """From one outline and its holes, valid."""
    rings = [[p[:2] for p in r] for r in rings if len(r) > 3]
    if not rings:
        return Polygon()
    g = Polygon(rings[0], rings[1:])
    return g if g.is_valid else g.buffer(0)


def areas(layer):
    for t, g in read(layer):
        parts = [polygon(r) for k, r in g if k == "area"]
        whole = unary_union([p for p in parts if not p.is_empty]) if parts else Polygon()
        if not whole.is_empty:
            yield t, whole


def lines(layer, *codes):
    for t, g in read(layer):
        if not codes or t.get("kplkoodi") in codes:
            for k, p in g:
                if k == "line" and len(p) > 1:
                    yield t, p


# ---- heights ---------------------------------------------------------------------
GROUND = {"Liikennevayla": ("8041299", "8041009", "80410061", "8041001", "8041003"), "Kevyenliikenteenvayla": ("8041005", "8041006", "805000", "8041012"), "Korkeuspiste": ("2510000",),
          "MuuMaa-alue": ("101000", "101120", "101165", "101110", "101190"), "Lehtipuu": ("152120", "1521201"), "Polku": ("103111", "103112", "103113")}


def surveyed():
    """Points on the ground whose height the city has measured (within 15 to 20 cm), every 2 m along lines: x, z, height, and which feature each is of."""
    out, n = [], 0
    for layer, codes in GROUND.items():
        for t, g in read(f"kanta:{layer}"):
            if t.get("kplkoodi") not in codes or float(t.get("sijaintiepavarmuus", 1)) > 0.3:
                continue
            n += 1
            for _, p in g:
                p = [q for q in p if q[2] == q[2] and q[2] != 0]
                for a, b in zip(p, p[1:]):
                    m = max(1, int(math.dist(a[:2], b[:2]) / 2))
                    out += [(*(a[i] + (b[i] - a[i]) * k / m for i in range(3)), n) for k in range(m)]
                out += [(*p[-1], n)] if p else []
    return np.array(out)


def heights(dem, decks, say=print):
    """Fill what Helsinki's survey leaves unknown (below -50): the national model of 2 m, moved to the heights the city has measured on streets, paths and yards. `decks` are bridges: heights on them are no ground."""
    import tifffile
    from pyproj import Transformer
    n = 2 * HALF
    to = Transformer.from_crs(3879, 3067, always_xy=True).transform
    # The two systems differ by a turn and a scale that hardly change here: work out every 50 m and draw lines between.
    k = np.arange(0, n + 1, 50)
    e, no = to(*np.meshgrid(E0 - HALF + k, N0 + HALF - k))
    j, i = np.meshgrid((np.arange(n) + 0.5) / 50, (np.arange(n) + 0.5) / 50, indexing="ij")
    e, no = (ndimage.map_coordinates(g, [j, i], order=1) for g in (e, no))
    unknown, land = dem < -50, np.full((n, n), np.nan, np.float32)
    for name, (w, t) in sheets().items():
        a = tifffile.imread(DIR / f"{name}.tif").astype(np.float32)
        c, r = (e - w) / 2 - 0.5, (t - no) / 2 - 0.5
        here = (c > -0.51) & (c < 2999.51) & (r > -0.51) & (r < 2999.51)
        land[here] = ndimage.map_coordinates(np.where(a < -50, 0, a), [r[here], c[here]], order=1, mode="nearest")
    p = surveyed()
    p = p[(np.abs(p[:, 0]) < HALF - 1) & (np.abs(p[:, 1]) < HALF - 1)]
    shapely.prepare(decks)
    p = p[~shapely.contains_xy(decks, p[:, 0], p[:, 1])]
    off = p[:, 2] - ndimage.map_coordinates(land, [p[:, 1] + HALF - 0.5, p[:, 0] + HALF - 0.5], order=1)
    # One point that disagrees with those round it is on a wall, a stair or a mistake.
    from scipy.spatial import cKDTree
    _, near = cKDTree(p[:, :2]).query(p[:, :2], k=16, distance_upper_bound=14)
    around = np.where(near < len(p), np.append(off, np.nan)[near], np.nan)
    usual = np.nanmedian(around, 1)
    ok = (np.abs(off - usual) < 0.45) & (off > -4) & (off < 6)
    # A whole line that is as high as it says all along, but far from the model, was measured after the ground had been moved: a bank or a pit is gone.
    refused, agreed = np.flatnonzero(~ok), 0
    for f in np.unique(p[refused, 3]):
        k = np.flatnonzero(p[:, 3] == f)
        length = np.hypot(*np.ptp(p[k, :2], axis=0))
        slope = np.abs(np.diff(p[k, 2])) / np.maximum(np.hypot(*np.diff(p[k, :2], axis=0).T), 0.5)
        if len(k) >= 8 and length > 12 and slope.max() < 0.15 and (~ok[k]).mean() > 0.3 and np.abs(off[k]).max() < 12:
            ok[k], agreed = True, agreed + 1
    say("espoo: measured lines trusted against the model", agreed)
    say("espoo: heights measured", len(p), "used", int(ok.sum()), "moved the ground by more than 0.3 m at", int((np.abs(off[ok]) > 0.3).sum()))
    row, col = (p[ok, 1] + HALF).astype(int), (p[ok, 0] + HALF).astype(int)
    much, weight = np.zeros((n, n), np.float32), np.zeros((n, n), np.float32)
    np.add.at(much, (row, col), off[ok])
    np.add.at(weight, (row, col), 1)
    weight_ = np.minimum(weight, 1)
    much = np.where(weight > 0, much / np.maximum(weight, 1), 0)
    move, sure = np.zeros_like(much), np.zeros_like(much)
    for size in (1.5, 4, 9):  # what is measured close by counts first
        w = ndimage.gaussian_filter(weight_, size)
        near_ = ndimage.gaussian_filter(much, size) / np.maximum(w, 1e-6)
        trust = np.clip(w * 2 * math.pi * size * size / 1.2, 0, 1) * (1 - sure)
        move, sure = move + near_ * trust, sure + trust
    land = land + move
    # Where the two surveys meet they pass into each other over 12 m.
    if (~unknown).any():
        far = ndimage.distance_transform_edt(unknown)
        edge = dem[tuple(ndimage.distance_transform_edt(unknown, return_distances=False, return_indices=True))]
        t = np.clip(far / 12, 0, 1)
        land = np.where(far < 12, edge * (1 - t) + land * t, land)
    return np.where(unknown & np.isfinite(land), land, dem).astype(np.float32)


def far(x, z):
    """Heights of the land beyond the map, for far.py: not a number where no sheet was fetched."""
    import tifffile
    from pyproj import Transformer
    e, n = Transformer.from_crs(3879, 3067, always_xy=True).transform(E0 + x, N0 - z)
    out = np.full(x.shape, np.nan)
    for name, (w, t) in sheets(4600).items():
        if not (DIR / f"{name}.tif").exists():
            continue
        a = tifffile.imread(DIR / f"{name}.tif")
        a = np.where(a[:3000, :3000] < -50, 0, a[:3000, :3000]).reshape(300, 10, 300, 10).mean((1, 3))
        c, r = (e - w) / 20 - 0.5, (t - n) / 20 - 0.5
        here = (c > -0.51) & (c < 299.51) & (r > -0.51) & (r < 299.51)
        out[here] = ndimage.map_coordinates(a, [r[here], c[here]], order=1, mode="nearest")
    return out


# ---- streets, parks and yards ------------------------------------------------------
STREET = {"Yhdistetty pyörätie ja jalkakäytävä": ("Kevyt liikenne", "Yhdistetty jk ja pp"), "Erotus/Välikaista": ("Muu rakenneosa", "Erotusalue"), "Jalkakäytävä": ("Kevyt liikenne", "Jalankulkualue"),
          "Tontti-/asunto-/liityntä-/pihakatu": ("Ajorata", "Ajorata"), "Kokoojakatu": ("Ajorata", "Ajorata"), "Pääkatu": ("Ajorata", "Ajorata"), "Pääväylä - maantie": ("Ajorata", "Ajorata"),
          "Puistoraitti": ("Kevyt liikenne", "Puistokäytävät"), "Tori/Aukio": ("Kevyt liikenne", "Aukiot"), "Pysäköintialue": ("Ajorata", "Pysäköintialue"), "Liikenteenjakaja": ("Ajorata", "Koroke"),
          "Pyörätie": ("Kevyt liikenne", "Erotettu pyörätie"), "Polkupyöräpysäköinti": ("Kevyt liikenne", "Aukiot"), "Katuraide": ("Muu rakenneosa", "Erotusalue"), "Polku": ("Kevyt liikenne", "Polku")}
PAVING = {"Asfalttibetoni AB": "Asfalttibetoni", "Confalt": "Asfalttibetoni", "Betoni": "Betonikivi", "Tiili": "Betonikivi", "Luonnonkivi": "Luonnonkivi", "Kivituhka / Sora / Murske": "Kivituhka", "Kenttäkivi": "Kenttäkivi",
          "Nurmi": "Istutusalue - nurmi", "Nurmikivi": "Istutusalue - nurmi", "Puu": "Puu"}
GREEN = {"Nurmi": ("Nurmikot ja niityt", "Nurmikko", "Istutusalue - nurmi"), "Niitty": ("Nurmikot ja niityt", "Niityt", "Niitty"), "Metsä": ("Muut alueet", "Metsä", "Luonnontilainen"),
         "Pensas": ("Puut, pensaat ja köynnökset", "Pensasryhmät/massaistutukset", ""), "Perenna": ("Kukkakasvit", "Perennat", ""), "Köynnös": ("Puut, pensaat ja köynnökset", "Köynnökset", ""),
         "Kuorikate/Hake": ("Puut, pensaat ja köynnökset", "Pensasryhmät/massaistutukset", ""), "Kivituhka": ("Kevyt liikenne", "Puistokäytävät", "Kivituhka"), "Avokallio": ("Muut alueet", "Avokallio", ""),
         "Betonikivi": ("Kevyt liikenne", "Aukiot", "Betonikivi"), "Betoni": ("Kevyt liikenne", "Aukiot", "Betoni - valettu"), "Asfaltti": ("Kevyt liikenne", "Aukiot", "Asfalttibetoni"),
         "Luonnonkivi": ("Kevyt liikenne", "Aukiot", "Luonnonkivi"), "Hiekka": ("Muut alueet", "Hiekkaranta", "Hiekka"), "Turva-alusta": ("Muu rakenneosa", "Turva-alustat", "Kumi")}


def register():
    """The city's own streets and parks."""
    for t, g in areas("GIS:InfStreet"):
        kind = STREET.get(t.get("USETYPETEXT"))
        stuff = PAVING.get(t.get("PAVINGCLASSTEXT"))
        if t.get("PARTLAYER") != "Base" or not kind or t.get("PAVINGCLASSTEXT") == "Metalli" or g.area < 0.3:
            continue
        if kind[1] in ("Erotusalue", "Koroke") and stuff == "Luonnonkivi":
            stuff = "Noppakivi"  # setts between the lanes and along the kerb
        yield {"paatyyppi": kind[0], "alatyyppi": kind[1], "materiaali": stuff or "", "aluetieto": "Katu"}, g
    for t, g in areas("GIS:InfPark"):
        word = t.get("PAVINGMATERIALTEXT", "")
        kind = GREEN.get(word) or next((v for k, v in GREEN.items() if word.startswith(k)), None)
        if t.get("PARTLAYER") == "Base" and kind and g.area > 0.3:
            yield {"paatyyppi": kind[0], "alatyyppi": kind[1], "materiaali": kind[2], "aluetieto": "Katu" if t.get("PARTCLASSTEXT") == "Liikennevihreä" else "Puisto"}, g


# Lines that part one kind of ground from another in the base map.
EDGES = {"Liikennevayla": ("8041299", "8041009", "80410061", "8041007", "8041003"), "Kevyenliikenteenvayla": ("8041005", "8041006", "805000", "8041008", "8041012", "8041017"),
         "MuuMaa-alue": ("101000", "101165", "101145", "101130"), "Liikunta-alue": (), "Vesikohde": ("301000", "30100003"), "Rakenne": ("751102", "1010001", "701130")}
MARKS = {("Liikennevayla", "8041001"): "asphalt", ("MuuMaa-alue", "101120"): "lawn", ("MuuMaa-alue", "101110"): "meadow", ("MuuMaa-alue", "101130"): "meadow", ("MuuMaa-alue", "101190"): "stones", ("MuuMaa-alue", "1011901"): "stones",
         ("MuuMaa-alue", "101170"): "sand", ("Metsa", "1011002"): "wood", ("Metsa", "10110016"): "wood", ("Metsa", "1011003"): "wood", ("Metsa", "1512001"): "plants", ("Metsa", "1512002"): "wood",
         ("Kasviryhma", "1011401"): "plants", ("Kasviryhma", "1011402"): "plants"}
MADE = {"asphalt": ("Kevyt liikenne", "Kevyt liikenne", "Asfalttibetoni"), "drive": ("Ajorata", "Ajorata, muu", "Asfalttibetoni"), "lawn": ("Nurmikot ja niityt", "Nurmikko", "Istutusalue - nurmi"), "meadow": ("Nurmikot ja niityt", "Niityt", "Niitty"),
        "sand": ("Muut alueet", "Hiekkaranta", "Hiekka"), "wood": ("Muut alueet", "Metsä", "Luonnontilainen"), "plants": ("Puut, pensaat ja köynnökset", "Pensasryhmät/massaistutukset", "")}


@lru_cache(None)
def patches():
    """The ground by the base map's marks: [(kind, area)]. Between closed lines the mark inside says what it is. Where a line has a gap, each place goes with the mark one reaches first without crossing a line."""
    drawn = [LineString([q[:2] for q in p]) for layer, codes in EDGES.items() for _, p in lines(f"kanta:{layer}", *codes)]
    houses = [g for _, g in areas("GIS:Rakennukset")]
    # Ends that nearly meet are joined: each line goes on by a hand's breadth at both ends.
    def longer(l, by=0.12):
        c = np.asarray(l.coords)
        a, b = c[0] - c[1], c[-1] - c[-2]
        return LineString([c[0] + a / (np.hypot(*a) or 1) * by, *c[1:-1], c[-1] + b / (np.hypot(*b) or 1) * by]) if not l.is_closed and l.length > 0.02 else l
    drawn = [longer(l) for l in drawn if l.length > 0.02]
    here = box(_x0, -HALF, _x1, HALF)
    faces = [f for f in polygonize(unary_union(drawn + [g.boundary for g in houses] + [here.boundary])) if f.area > 0.5]
    solid = unary_union(houses + [g for _, g in areas("GIS:Vesialueet")]).buffer(0.05)
    shapely.prepare(solid)
    faces = [f for f in faces if not solid.contains(f)]
    tree = shapely.STRtree(faces)
    votes, seeds = defaultdict(lambda: defaultdict(int)), []
    for (layer, code), kind in MARKS.items():
        for t, g in read(f"kanta:{layer}"):
            if t.get("kplkoodi") == code:
                for _, p in g:
                    seeds.append((*p[0][:2], kind))
                    for f in tree.query(Point(p[0][:2]), predicate="within"):
                        votes[int(f)][kind] += 1
    out, mixed = [], []
    for f in range(len(faces)):
        v = votes.get(f, {})
        if not v and (faces[f].area < 6 or faces[f].area > 60000):
            continue
        if len(v) == 1 and (faces[f].area < 4000 or faces[f].area < 2500 * sum(v.values())):
            out.append((next(iter(v)), faces[f]))
        else:
            mixed.append(faces[f])
    return out + spread(mixed, seeds, drawn, solid)


TINT = 6  # how much greener than grey a place is, over a few metres, where trees or worn grass hide what the marks took for tarmac


def photo_ground(x0, z0, w, n):
    """Where the city's photo shows bright grey ground, and where green ground, on cells of half a metre, and where it is greenish as a whole, as under trees, and dim, as under many. Shade tells nothing."""
    from PIL import Image
    from plots import SPAN
    r = np.zeros((n, w, 3), np.float32)
    for f in (CACHE / "photo").glob("*.jpg"):
        a, b = (int(q) for q in f.stem.split("_")[:2])
        px = np.asarray(Image.open(f).convert("RGB").resize((SPAN * 2, SPAN * 2), Image.BOX), np.float32)
        i, j = int((b - z0) * 2), int((a - x0) * 2)
        i0, i1, j0, j1 = max(i, 0), min(i + SPAN * 2, n), max(j, 0), min(j + SPAN * 2, w)
        if i1 > i0 and j1 > j0:
            r[i0:i1, j0:j1] = px[i0 - i:i1 - i, j0 - j:j1 - j]
    r = np.stack([ndimage.gaussian_filter(r[..., k], 1.6) for k in range(3)], -1)
    light, tint = r.mean(-1), r[..., 1] - (r[..., 0] + r[..., 2]) / 2
    return (light > 120) & (tint < 4) & (r[..., 0] - r[..., 2] < 17) & (np.ptp(r, axis=-1) < 24), (light > 70) & (tint > 14), ndimage.gaussian_filter(tint, 4) > TINT, ndimage.gaussian_filter(light, 6) < 95


def large(mask, cells):
    """Only the parts of a mask that have at least so many cells."""
    label, n = ndimage.label(mask)
    return (np.bincount(label.ravel())[label] >= cells) & mask if n else mask


def spread(faces, seeds, drawn, solid, reach=45):
    """Share out areas that hold several kinds of mark: by the way on foot from the marks, never across a line."""
    if not faces:
        return []
    import contourpy
    n, w = 2 * HALF * 2, (int(_x1 - _x0)) * 2  # half a metre to a cell
    x0, z0 = _x0, -HALF
    names = list(dict.fromkeys(k for *_, k in seeds))
    who, open_ = np.zeros((n, w), np.uint8), np.zeros((n, w), bool)
    for f in faces:
        a, b, c, d = f.bounds
        i0, i1, j0, j1 = max(0, int((b - z0) * 2) - 1), min(n, int((d - z0) * 2) + 2), max(0, int((a - x0) * 2) - 1), min(w, int((c - x0) * 2) + 2)
        if i1 <= i0 or j1 <= j0:
            continue
        shapely.prepare(f)
        open_[i0:i1, j0:j1] |= shapely.contains_xy(f, *np.meshgrid(x0 + (np.arange(j0, j1) + 0.5) / 2, z0 + (np.arange(i0, i1) + 0.5) / 2))
    whole = open_.copy()
    for l in drawn:  # cells on a line are closed
        p = shapely.get_coordinates(shapely.segmentize(l, 0.2))
        i, j = ((p[:, 1] - z0) * 2).astype(int), ((p[:, 0] - x0) * 2).astype(int)
        ok = (i >= 0) & (i < n) & (j >= 0) & (j < w)
        open_[i[ok], j[ok]] = False
    for x, z, k in seeds:
        i, j = int((z - z0) * 2), int((x - x0) * 2)
        if 1 <= i < n - 1 and 1 <= j < w - 1:
            part = who[i - 1:i + 2, j - 1:j + 2]
            part[open_[i - 1:i + 2, j - 1:j + 2]] = names.index(k) + 1
    cross = ndimage.generate_binary_structure(2, 1)
    for step in range(reach * 2):  # a step sideways, then one in all eight directions: nearly round
        grown = ndimage.grey_dilation(who, footprint=cross if step % 2 else np.ones((3, 3)))
        new = (who == 0) & open_ & (grown > 0)
        if not new.any():
            break
        who[new] = grown[new]
    # The photo has the last word on what is paved: bright and without colour. What no mark reaches is one or the other.
    grey, green, greenish, dim = photo_ground(x0, z0, w, n)
    paved = names.index("asphalt") + 1
    soft = np.isin(who, [names.index(k) + 1 for k in ("lawn", "plants", "meadow") if k in names])
    who[large(open_ & grey & (soft | (who == 0)), 60)] = paved
    who[open_ & green & (who == 0)] = names.index("lawn") + 1
    who[large(open_ & green & (who == paved), 360)] = names.index("lawn") + 1
    under = large(open_ & greenish & ~grey & (who == paved), 120)
    who[under] = np.where(dim, names.index("wood") + 1, names.index("lawn") + 1)[under]
    # The cells of the lines themselves go to a neighbour.
    for _ in range(2):
        grown = ndimage.grey_dilation(who, footprint=cross)
        new = (who == 0) & whole & (grown > 0)
        who[new] = grown[new]
    out, all_ = [], unary_union(faces)
    x, z = x0 + (np.arange(w) + 0.5) / 2, z0 + (np.arange(n) + 0.5) / 2
    for k, name in enumerate(names):
        field = ndimage.gaussian_filter((who == k + 1).astype(np.float32), 0.8)
        points, offsets = contourpy.contour_generator(x, z, field, fill_type="OuterOffset").filled(0.5, 9)
        for p, o in zip(points, offsets):
            rings = [p[a:b] for a, b in zip(o, o[1:]) if b - a > 3]
            if rings:
                g = Polygon(rings[0], rings[1:]).buffer(0).simplify(0.2)
                out += [(name, q) for q in shapely.get_parts(g.buffer(0.3).intersection(all_).difference(solid)) if q.geom_type == "Polygon" and q.area > 4]
    return out


def driven():
    """Where cars go outside the streets, by OpenStreetMap: the base map tells asphalt from gravel, but not a yard from a path."""
    from pyproj import Transformer
    to, out = Transformer.from_crs(4326, 3879, always_xy=True).transform, []
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t, g = e.get("tags", {}), e.get("geometry") or []
        lot = t.get("amenity") == "parking" and t.get("parking", "surface") == "surface"
        if e["type"] != "way" or len(g) < 2 or t.get("tunnel") or not (lot or kinds.AS.get(t.get("highway"), t.get("highway")) in kinds.DRIVEN):
            continue
        x, z = to([p["lon"] for p in g], [p["lat"] for p in g])
        p = np.column_stack([np.asarray(x) - E0, N0 - np.asarray(z)])
        out.append(Polygon(p).buffer(0) if lot and len(p) > 3 else LineString(p).buffer(1))
    return unary_union(out)


@lru_cache(None)
def surfaces():
    """Streets and parks by the register, and where it says nothing the yards of the base map."""
    drives = driven()
    own = list(register())
    taken = unary_union([g.buffer(0) for _, g in own])
    shapely.prepare(taken)
    for kind, g in patches():
        if kind not in MADE:
            continue
        g = (g if g.is_valid else g.buffer(0)).difference(taken)
        g = g.buffer(-0.15).buffer(0.15)
        pieces = [(kind, g)]
        if kind == "asphalt" and drives.intersection(g).area > min(12, 0.2 * g.area):
            # Where a service vehicle may use a garden path, the path is still a path: only what is wide enough is a drive with kerbs.
            wide = g.buffer(-1.75, join_style="mitre").buffer(1.8, join_style="mitre").intersection(g)
            pieces = [("drive", wide), ("asphalt", g.difference(wide))]
        for kind, g in pieces:
            a, b, m = MADE[kind]
            for p in shapely.get_parts(g):
                if p.geom_type == "Polygon" and p.area > 1.5:
                    own.append(({"paatyyppi": a, "alatyyppi": b, "materiaali": m, "aluetieto": "Piha"}, p))
    return own


# ---- buildings ---------------------------------------------------------------------
WALL = {"betoni": "1", "tiili": "2", "metallilevy": "3", "kivi": "4", "puu": "5", "lasi": "6"}
USE = {"asuinrakennus": "Asuinrakennus", "varastorakennus": "Varastorakennus", "vapaa-ajan rakennus": "Vapaa-ajan rakennus", "liikenne tai muu rakennus": "Vaja"}


@lru_cache(None)
def roofs():
    """The faces of each building's roof in the city model, by its number: (outline from above, height at the lowest and at the highest corner above the sea)."""
    out = {}
    for _, e in ET.iterparse(DIR / "bldg_building_lod2.xml"):
        if _name(e) != "Building":
            continue
        n = next(((c[0].text or "").strip() for c in e if c.get("name") == "rakennustunnus"), None)
        faces = []
        for s in e.iter():
            if _name(s) == "RoofSurface":
                for k, rings in _shapes(s):
                    g = polygon(rings) if k == "area" else Polygon()
                    if g.area > 0.3:
                        faces.append((g, min(p[2] for p in rings[0]), max(p[2] for p in rings[0])))
        if n and faces:
            out.setdefault(n, []).extend(faces)
        e.clear()
    return out


def storeys(faces, outline, base):
    """The parts of a building that differ in height, from the faces of its roof: [(outline, height of the roof above `base`)]. What is lower than a person is a terrace and left out."""
    faces, taken, seen = sorted(((g, (a + b) / 2) for g, a, b in faces if g.intersects(outline)), key=lambda f: -f[1]), [], Polygon()
    for g, y in faces:  # the highest at each place is what one sees
        g = g.intersection(outline).difference(seen)
        if g.area > 0.05:
            taken.append((y - base, g))
            seen = seen.union(g.buffer(0.02))
    # Heights that lie close together are one roof.
    levels = []
    for y, g in taken:
        if levels and levels[-1][-1][0] - y < 0.9 and levels[-1][0][0] - y < 2.2:
            levels[-1].append((y, g))
        else:
            levels.append([(y, g)])
    parts = []
    for l in levels:
        for q in shapely.get_parts(unary_union([g.buffer(0.12, join_style="mitre") for _, g in l]).buffer(-0.12, join_style="mitre")):
            mine = [(y, g.intersection(q).area) for y, g in l if g.intersects(q)]
            if q.geom_type == "Polygon" and sum(a for _, a in mine) > 0.05:
                parts.append([q, sum(y * a for y, a in mine) / sum(a for _, a in mine)])
    # Chimneys, hatches and slivers go to the roof they share most of their edge with.
    parts.sort(key=lambda p: -p[0].area)
    solid_ = [p for p in parts if p[0].buffer(-1.1).area > 6]
    for g, _ in parts[::1]:
        if not any(g is p[0] for p in solid_) and solid_:
            k = max(range(len(solid_)), key=lambda i: g.buffer(0.15).intersection(solid_[i][0]).area)
            if g.buffer(0.15).intersects(solid_[k][0]):
                solid_[k] = [solid_[k][0].union(g.buffer(0.03, join_style="mitre")), solid_[k][1]]
    out, done = [], Polygon()
    for g, y in sorted(solid_, key=lambda p: -p[1]):
        g = g.intersection(outline).difference(done).buffer(-0.2, join_style="mitre").buffer(0.2, join_style="mitre").simplify(0.12)
        done = done.union(g)
        out += [(q, y) for q in shapely.get_parts(g) if q.geom_type == "Polygon" and q.area > 5 and y > 1.9]
    return out


def buildings():
    """The register's buildings: what each is, and its roof in the city model."""
    more = {}
    for t, _ in read("kanta:Rakennus"):
        if t.get("rakennustunnus") not in (None, "null"):
            more[t["rakennustunnus"]] = t
    top, seen = roofs(), DIR / "walls.json"
    seen = json.loads(seen.read_text()) if seen.exists() else {}

    def colour(n, brick):
        """The colour of its walls as espoo_walls.py read it from the city model's pictures; those are taken in full sun, which pales it."""
        if n not in seen:
            return None
        if brick and len(seen[n]) > 3 and seen[n][3] > 0.12:  # red brick, however pale the sun makes it: its own hue without the yellow of the sun, as bright and strong as brick is
            return "#%02x%02x%02x" % tuple(round(v * 255) for v in colorsys.hls_to_rgb(colorsys.rgb_to_hls(*(v / 255 for v in seen[n][4:]))[0] * 0.62, 0.36, 0.28))
        h, l, k = colorsys.rgb_to_hls(*(v / 255 * 0.84 for v in seen[n][:3]))
        return "#%02x%02x%02x" % tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, l, min(1, k * 1.35)))
    for t, g in areas("GIS:Rakennukset"):
        k = more.get(t.get("PYSYVARAKENNUSTUNNUS"), {})
        day = t.get("VALMISTUNUTYYYYMMDD", "")
        kind = USE.get(k.get("rakennuksenKayttotarkoitus"), t.get("KAYTTOTARKOITUS") or "")
        if "suin" in kind and k.get("rakennuksenKayttotarkoitus") not in (None, "asuinrakennus"):
            kind = ""
        yield {"tyyppi": kind, "c_valmpvm": f"{day[:4]}-{day[4:6]}-{day[6:8]}" if day[:4] > "1600" else None, "i_kerrlkm": int(float(t.get("KERROSLUKU") or 0)) or None, "i_raktilav": float(t.get("TILAVUUS") or 0) or None,
               "c_julkisivu": WALL.get(k.get("julkisivumateriaali")), "colour": colour(t.get("PYSYVARAKENNUSTUNNUS"), WALL.get(k.get("julkisivumateriaali")) == WALL["tiili"]), "roofs": top.get(t.get("PYSYVARAKENNUSTUNNUS"))}, g


# ---- trees, furniture ----------------------------------------------------------------
def trees():
    named = []
    for t, g in read("GIS:InfVegetationPoint"):
        if t.get("VEGETATIONGROUPTEXT") in ("Lehtipuu", "Havupuu") and t.get("STATUSTEXT") != "Puu puuttuu" and g:
            x, z, _ = g[0][1][0]
            named.append((x, z))
            size = float(t.get("GIRTH") or 0)
            yield {"suku": t.get("VEGETATIONCLASSTEXT", "").split(" ")[0], "kokoluokka": next((n for top, n in ((10, "0 - 10 cm"), (20, "10 - 20 cm"), (30, "20 - 30 cm"), (50, "30 - 50 cm")) if 0 < size <= top), "50 - 70 cm" if size else None)}, Point(x, z)
    have = shapely.STRtree([Point(p) for p in named])
    for layer, genus in (("kanta:Lehtipuu", ""), ("kanta:Havupuu", "Pinus")):  # drawn on the base map without a name
        for t, g in read(layer):
            p = Point(g[0][1][0][:2]) if g else None
            if p is not None and not len(have.query(p, predicate="dwithin", distance=2.0)):
                yield {"suku": genus, "kokoluokka": None}, p


def furniture():
    for t, g in read("GIS:InfEquipment"):
        kind = {"Penkki": "Kiintopenkki", "Roska-astia": "Jäteastiat"}.get(t.get("EQUIPMENTCLASSTEXT"))
        if kind and g:
            yield {"alatyyppi": kind, "materiaali": ""}, Point(g[0][1][0][:2])
    for t, g in read("frn:cityfurniture_lod3"):
        if "valaisin" in t.get("laji", "") and g:
            yield {"alatyyppi": "Valaisimet", "materiaali": ""}, Point(g[0][1][0][:2])


def ways(have):
    """Fences, retaining walls and hedges as ways of OpenStreetMap, except where it has them itself. `have` is a tree of lines and the list of what it holds."""
    kinds = {"7511051": {"barrier": "fence", "material": "wood"}, "7511052": {"barrier": "wall", "material": "stone"}, "7511053": {"barrier": "wall"}, "808360": {"barrier": "guard_rail"}, "751102": {"barrier": "retaining_wall"}, "711059": {"barrier": "wall", "height": "3"}}
    n = 0
    for layer, tags in (("kanta:Rakenne", kinds), ("kanta:Pensasaita", {"152508": {"barrier": "hedge"}})):
        for t, p in lines(layer):
            kind = tags.get(t.get("kplkoodi"))
            l = LineString([q[:2] for q in p])
            if not kind or l.length < 1.2:
                continue
            if any(have.geometries[i].buffer(1.2).intersection(l).length > 0.6 * l.length for i in have.query(l, predicate="dwithin", distance=1.0)):
                continue
            n += 1
            yield {"id": -900_000_000 - n, "t": kind, "pts": np.round(np.asarray(l.coords), 2), "nodes": [-900_000_000_0 - n * 1000 - k for k in range(len(p))]}


def features(layer):
    return list({"Rakennukset_alue_rekisteritiedot": buildings, "YLRE_Katu_ja_viherosat_kaikki_alue": surfaces, "Puurekisteri_piste": trees, "YLRE_Katuosat_piste": furniture,
                 "Merialue_kantakartasta": lambda: areas("GIS:Vesialueet")}.get(layer, list)())
