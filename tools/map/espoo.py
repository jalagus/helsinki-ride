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
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

import kinds
import national
from area import CACHE, E0, HALF, KNOWN, N0
from nearby import Near

DIR = CACHE / "espoo"
WFS = "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName={}&bbox={}"
WMS = "https://kartat.espoo.fi/teklaogcweb/wms.ashx?service=WMS&version=1.1.1&request=GetMap&layers={}&styles=&format=image/jpeg&srs=EPSG:3879&bbox={},{},{},{}&width={}&height={}"
PHOTOS = {y: f"Ortokartta_{y}" for y in ("2015", "2017", "2019", "2021", "2023", "2024")}
LAYERS = ["GIS:Rakennukset", "GIS:InfStreet", "GIS:InfPark", "GIS:InfVegetationPoint", "GIS:InfEquipment", "GIS:Vesialueet",
          *(f"kanta:{k}" for k in ("Rakennus", "Rakenne", "Rakennelma", "Liikennevayla", "Kevyenliikenteenvayla", "Silta", "MuuMaa-alue", "Metsa", "Kasviryhma", "Vesikohde", "Pensasaita",
                                   "Lehtipuu", "Havupuu", "Kivi", "Polku", "Korkeuspiste", "Liikunta-alue", "Jyrkanne")), "bldg:building_lod2", "bldg:building_lod3", "frn:cityfurniture_lod3"]
_x0, _x1 = (min(p[0] for p in KNOWN), max(p[0] for p in KNOWN)) if KNOWN else (-HALF, HALF)
_box = f"{E0 + _x0 - 40},{N0 - HALF},{E0 + _x1 + 40},{N0 + HALF}"


def photo_url(e, n, size, px, year="2024"):
    """The city's aerial photo of a square, by its south-west corner."""
    return WMS.format(PHOTOS[year], e, n, e + size, n + size, px, px)


def jobs():
    return [(DIR / f"{l.replace(':', '_')}.xml", WFS.format(l, _box), None) for l in LAYERS] + [(DIR / f"{k}.tif", f"{national.URL}{k[:2]}/{k[:3]}/{k}.tif", None) for k in national.sheets(4600) if k in national.KNOWN_SHEETS]  # national.sheet() gets the others itself, once for all areas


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


def sound(g):
    """Polygons only, and valid: cutting one roof out of another can leave an outline that touches itself, and the next cut fails on that."""
    if g.is_valid and g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    return unary_union([p.buffer(0) for p in shapely.get_parts(shapely.make_valid(g)) for p in shapely.get_parts(p) if p.geom_type == "Polygon"])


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


OVER = {"Liikennevayla": ("8041015",), "Kevyenliikenteenvayla": ("8041013",)}  # streets and paths on something built: a bridge, or the lid over a road in a cutting


def surveyed(codes_=None):
    """Points on the ground whose height the city has measured (within 15 to 20 cm), every 2 m along lines: x, z, height, which feature each is of and the year."""
    out, n = [], 0
    for layer, codes in (codes_ or GROUND).items():
        for t, g in read(f"kanta:{layer}"):
            if t.get("kplkoodi") not in codes or float(t.get("sijaintiepavarmuus", 1)) > 0.3:
                continue
            n += 1
            year = int(str(t.get("alkuPvm") or 0)[:4])
            for _, p in g:
                p = [q for q in p if q[2] == q[2] and q[2] != 0]
                for a, b in zip(p, p[1:]):
                    m = max(1, int(math.dist(a[:2], b[:2]) / 2))
                    out += [(*(a[i] + (b[i] - a[i]) * k / m for i in range(3)), n, year) for k in range(m)]
                out += [(*p[-1][:3], n, year)] if p else []
    return np.array(out)


def _marked(p, n):
    out = np.zeros((n, n), bool)
    out[np.clip((p[:, 1] + HALF).astype(int), 0, n - 1), np.clip((p[:, 0] + HALF).astype(int), 0, n - 1)] = True
    return out


def _look(g, x, z):
    return ndimage.map_coordinates(g, [z + HALF - 0.5, x + HALF - 0.5], order=1)


def _few(l, at, z, s, model):
    """Heights along a way with only a few points on it, one here and there: taken where the national `model` is wrong at most of them and they climb evenly. Between two of them the way runs straight."""
    order = np.argsort(at)
    at, z = at[order], z[order]
    new = np.flatnonzero(np.r_[True, np.diff(at) > 4])  # those close together are one place
    groups = list(zip(new, np.r_[new[1:], len(at)]))
    if len(groups) < 3 or max(np.ptp(z[i:j]) for i, j in groups) > 0.5:
        return None
    t, y = (np.array([np.median(v[i:j]) for i, j in groups]) for v in (at, z))
    q = shapely.get_coordinates(shapely.line_interpolate_point(l, t))
    if np.mean(np.abs(y - _look(model, q[:, 0], q[:, 1])) > 0.6) < 0.6 or np.diff(t).max() > 45 or (np.abs(np.diff(y)) / np.diff(t)).max() > 0.13:
        return None
    return np.where((s >= t[0] - 18) & (s <= t[-1] + 18), np.interp(s, t, y), np.nan)  # and on level for a little at both ends


def _agreed(l, at, z, s, model):
    """Where the few points on a way say what the national `model` says, that is what it is between them, whatever a terrace beside it has done to the ground."""
    a = shapely.get_coordinates(shapely.line_interpolate_point(l, at))
    off = z - _look(model, a[:, 0], a[:, 1])
    ok = np.abs(off) < 0.4
    if ok.sum() < 2 or ok.mean() < 0.7:
        return None
    order = np.argsort(at[ok])
    t, d = at[ok][order], off[ok][order]
    if t[-1] - t[0] < 6:
        return None
    k = np.searchsorted(t, s)
    gap = np.where((k > 0) & (k < len(t)), t[np.minimum(k, len(t) - 1)] - t[np.maximum(k - 1, 0)], 0)
    q = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
    return np.where((s >= t[0] - 4) & (s <= t[-1] + 4) & (gap <= 45), _look(model, q[:, 0], q[:, 1]) + np.interp(s, t, d), np.nan)


def _along(ways, p, land, model, cut=None, walls=()):
    """What each way itself was measured at, every 2 m: place, how far the ground is off there, how sure, half its width. The model is not asked: where it was flown over a building pit, good points would lose to the pit."""
    from scipy.spatial import cKDTree
    tree, out, walls = cKDTree(p[:, :2]), [], shapely.STRtree([LineString(c) for c in walls if len(c) > 1])
    for c, wide in ways:
        l = LineString(c)
        if l.length < 6:
            continue
        s = np.linspace(0, l.length, max(4, int(l.length / 2) + 1))
        a = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
        inside = (np.abs(a) < HALF - 2).all(1)
        s, a = s[inside], a[inside]
        near = tree.query_ball_point(a, wide / 2 + 1.2) if len(a) > 3 else []
        ids = np.unique(np.concatenate([np.array(q, int) for q in near])) if any(near) else []
        if len(ids) and len(walls) and len(walls.query(l, predicate="dwithin", distance=wide / 2 + 1.2)):
            # What lies on the other side of a retaining wall was measured one floor down.
            across = walls.query(shapely.shortest_line(shapely.points(p[ids, :2]), l), predicate="intersects")[0]
            ids = np.delete(ids, np.unique(across))
        if len(ids) < 2:
            continue
        at, z, y = shapely.line_locate_point(l, shapely.points(p[ids, :2])), p[ids, 2], np.full(len(s), np.nan)
        for i, v in enumerate(s):
            q = np.sort(z[np.abs(at - v) < 3.5])
            if len(q) < 2:
                continue
            many = np.searchsorted(q, q + 0.35) - np.arange(len(q))  # of several levels, a terrace beside the street for one, that of most points
            b = many.argmax()
            if q[-1] - q[0] < 0.6:
                y[i] = np.median(q)
            elif many[b] > 0.65 * len(q):
                y[i] = np.median(q[b:b + many[b]])
        on = shapely.distance(l, shapely.points(p[ids, :2])) < wide / 2 + 0.3
        few = _few(l, at[on], z[on], s, model) if on.sum() > 2 else None
        if few is not None:
            y = np.where(np.isfinite(y), y, few)
        elif on.sum() > 1 and (same := _agreed(l, at[on], z[on], s, model)) is not None:
            y = np.where(np.isfinite(y) & ~(np.abs(y - same) > 0.6), y, same)  # what is measured on the way itself comes before what is beside it
        k = np.flatnonzero(np.isfinite(y))
        k = k[np.abs(y[k] - [np.median(y[k[max(0, i - 4):i + 5]]) for i in range(len(k))]) < 0.8] if len(k) else k
        if len(k) < 4:
            continue
        off = np.interp(s, s[k], (y - _look(land, a[:, 0], a[:, 1]))[k])
        sure = np.clip((24 - np.abs(s[:, None] - s[k][None]).min(1)) / 12, 0, 1)
        if cut is not None and (over := _look(cut, a[k, 0], a[k, 1]) > 0.01).any():
            # What a way is above a cutting it crosses says nothing about the ground it comes from: there the last place on firm ground counts, if any.
            own, firm = np.zeros(len(s), bool), k[~over]
            own[k] = True
            if len(firm):
                off = np.where(own, off, np.interp(s, s[firm], (y - _look(land, a[:, 0], a[:, 1]))[firm]))
                sure = np.where(own, sure, np.clip((24 - np.abs(s[:, None] - s[firm][None]).min(1)) / 12, 0, 1))
            else:
                sure = np.where(own, sure, 0)
        # Between measured places the ground may have been moved by what lies beside the way. Only what holds against the model as well is carried there, and the lesser of the two.
        was = np.full(len(s), np.nan) if cut is None else np.interp(s, s[k], (y - _look(model, a[:, 0], a[:, 1]))[k]) + _look(model, a[:, 0], a[:, 1]) - _look(land, a[:, 0], a[:, 1])
        off = np.where(np.isfinite(y) | ~np.isfinite(was), off, np.where(off * was > 0, np.sign(off) * np.minimum(np.abs(off), np.abs(was)), 0))
        # Small differences are the fall across the street: they stay as they are.
        sure = sure * ndimage.uniform_filter1d(np.clip((ndimage.maximum_filter1d(np.abs(off), 7) - 0.2) / 0.2, 0, 1), 5)
        out.append(np.column_stack([a, off, sure, np.full(len(s), wide / 2)]))
    return np.concatenate(out) if out else np.zeros((0, 5))


def _bridged(ways, p, up, land, model, decks):
    """Corrections like those of `_along`, for stretches of a way that nobody has measured between places that somebody has. `up` are points on bridges.

    Before a bridge: the ground there is as high as the deck begins, and falls from it evenly to where the way was measured last, or as a bank does.
    Between two places that lie well above the model, or well below, it is no hill or pit that the ground falls back to the model there, but want of points."""
    from scipy.spatial import cKDTree
    out, tree, deck = [], cKDTree(p[:, :2]), cKDTree(up[:, :2]) if len(up) else None
    for c, wide in ways:
        l = LineString(c)
        if l.length < 8:
            continue
        s = np.linspace(0, l.length, max(4, int(l.length / 2) + 1))
        a = shapely.get_coordinates(shapely.line_interpolate_point(l, s))
        if (np.abs(a) > HALF - 3).any():
            ok = (np.abs(a) < HALF - 3).all(1)
            s, a = s[ok], a[ok]
            if len(s) < 4:
                continue
        y, m = _look(land, a[:, 0], a[:, 1]), _look(model, a[:, 0], a[:, 1])
        ids = np.unique(np.concatenate([np.array(q, int) for q in tree.query_ball_point(a, wide / 2 + 0.3)]))
        at = shapely.line_locate_point(l, shapely.points(p[ids.astype(int), :2])) if len(ids) else np.zeros(0)
        held = np.abs(s[:, None] - at[None]).min(1) < 3 if len(at) else np.zeros(len(s), bool)
        new = y.copy()
        for flip in (False, True):
            t, h, k = (s[-1] - s[::-1], y[::-1], held[::-1]) if flip else (s, y, held)
            end = l.coords[-1 if flip else 0]
            if shapely.distance(decks, shapely.points(end)) > 1.5:
                continue
            q = deck.query_ball_point(end, 7) if deck is not None else []
            last = int(np.argmax(k)) if k.any() and t[int(np.argmax(k))] < 45 else None
            if len(q) and np.ptp(up[q, 2]) <= 1.2:
                top = float(np.median(up[q, 2]))
            elif not len(q) and last is not None and t[last] < 25:
                top = h[last]  # nobody has measured the deck either, but no road dips just before its bridge
            else:
                continue
            if not 0.4 < top - h[0] < 6 or k[0]:
                continue
            if last is not None and abs(top - h[last]) / t[last] < 0.13:
                line = np.interp(t, [0, t[last]], [top, h[last]])
                n = last
            else:
                line = top - 0.08 * t
                under = np.flatnonzero(line <= h)
                if not len(under) or t[under[0]] > 60 or k[:under[0]].any():
                    continue
                n = int(under[0])
            put = np.where(np.arange(len(t)) < n, np.maximum(line, h), h)
            new = np.where(flip, np.maximum(new, put[::-1]), np.maximum(new, put))
        off = y - m
        for sign in (1, -1):
            far = sign * off > 1.2
            i = 0
            while i < len(s):
                if far[i] or not i or not far[i - 1]:
                    i += 1
                    continue
                j = i + int(np.argmax(far[i:])) if far[i:].any() else 0
                if not j:
                    break
                b, e = i - 1, j
                # Its full height is reached a little further on: a correction fades out over some metres.
                b, e = max(0, b - 3) + int(np.argmax(sign * off[max(0, b - 3):b + 1])), e + int(np.argmax(sign * off[e:e + 4]))
                run = s[e] - s[b]
                line = np.interp(s, [s[b], s[e]], [y[b], y[e]])
                between = (s > s[b]) & (s < s[e])
                steep = np.abs(np.diff(y[b:e + 1])).max() / 2
                if run < 45 and abs(y[e] - y[b]) / run < 0.1 and steep > 0.15 and not (held & between & (np.abs(y - line) > 0.5)).any():
                    new[between] = line[between]
                i = j + 1
        sure = np.clip(np.abs(new - y) / 0.1, 0, 1)
        if (sure > 0).any():
            out.append(np.column_stack([a, new - y, sure, np.full(len(s), wide / 2)]))
    return np.concatenate(out) if out else np.zeros((0, 5))


def _laid(land, along, over=2.5):
    """The ground moved to the ways' own heights, over their width and a little more."""
    n = 2 * HALF
    much, weight, sure = (np.zeros((n, n), np.float32) for _ in range(3))
    for x, z, off, t, half in along[along[:, 3] > 0]:
        r, j, i = int(half + over + 1.5), int(z + HALF), int(x + HALF)
        part = np.s_[max(0, j - r):j + r + 1, max(0, i - r):i + r + 1]
        zz, xx = np.ogrid[part]
        d = np.hypot(xx + 0.5 - HALF - x, zz + 0.5 - HALF - z)[:n, :n]
        d = d[:much[part].shape[0], :much[part].shape[1]]
        on = np.clip((half + over - d) / over, 0, 1) * t
        w = on * (np.exp(-d * d / 8) + 1e-9)
        much[part] += w * off
        weight[part] += w
        sure[part] = np.maximum(sure[part], on)
    return land + np.where(weight > 0, much / np.maximum(weight, 1e-12), 0) * sure


def with_decks(flown, decks, say=print, fresh=True):
    """The survey with the bridges in it, as Helsinki's is: the national model has none, so the city's points on them are laid over it. What was measured below a bridge is left out."""
    p = np.vstack([surveyed(), surveyed(OVER)])
    p = p[(np.abs(p[:, 0]) < HALF - 3) & (np.abs(p[:, 1]) < HALF - 3)]
    shapely.prepare(decks)
    p = p[shapely.contains_xy(decks, p[:, 0], p[:, 1])]
    from scipy.spatial import cKDTree
    up = p[:, 2] - _look(flown, p[:, 0], p[:, 1])
    p, up = p[up > 0.45], up[up > 0.45]
    if not len(p):
        return flown
    # Where a bridge begins the model is nearly as high as its deck. But a little above the model may also be the road below, where a higher point is close by.
    near = cKDTree(p[:, :2]).query_ball_point(p[:, :2], 6)
    p = p[[u > 1.2 or p[q, 2].max() < h + 1.2 for u, h, q in zip(up, p[:, 2], near)]]
    # The top of a railing is measured too: about a metre above what lies round it on the same deck. Left in, it lifts the street where bridges meet.
    near = cKDTree(p[:, :2]).query_ball_point(p[:, :2], 5)
    rail = np.array([(low := p[q, 2] < h - 0.8).sum() >= max(4, 0.3 * len(q)) and h - np.median(p[q, 2][low]) < 1.7 for h, q in zip(p[:, 2], near)], bool)
    rail &= fresh
    p = p[~rail]
    k = np.arange(2 * HALF) - HALF + 0.5
    x, z = np.meshgrid(k, k)
    on = shapely.contains_xy(decks, x, z)
    d, i = cKDTree(p[:, :2]).query(np.column_stack([x[on], z[on]]), k=np.arange(1, min(4, len(p)) + 1), distance_upper_bound=4)
    known = np.isfinite(d[:, 0])
    w = np.where(np.isfinite(d), 1 / (np.where(np.isfinite(d), d, 1) + 0.3), 0)
    y = (w * np.append(p[:, 2], 0)[i]).sum(1) / np.maximum(w.sum(1), 1e-9)
    out = flown.copy()
    out[on] = np.where(known, np.maximum(y, flown[on]), flown[on])
    say("espoo: heights measured on bridges", len(p), "tops of railings left out", int(rail.sum()), "m2 of deck", int(known.sum()))
    return out


def _on_roofs(p, land, houses, up=2.5):
    """Which points were measured on a house: a garden on the roof of a shopping centre has paths of its own, which lie where the map has those of the storeys below."""
    high = np.flatnonzero(p[:, 2] - _look(land, p[:, 0], p[:, 1]) > up)
    on, tree = np.zeros(len(p), bool), shapely.STRtree([*(g for _, g in areas("GIS:Rakennukset")), *houses])
    if len(high) and len(tree):
        on[high[np.unique(tree.query(shapely.points(p[high, :2]), predicate="intersects")[0])]] = True
    return on


def _without_heaps(land, p, say):
    """Where an area's module says that the national model was flown over a heap or a pit of building works (STALE: outlines), the ground is spanned between what the city has measured there and the model round it."""
    from scipy.interpolate import LinearNDInterpolator
    from scipy.spatial import cKDTree
    from hand import given
    for ring in given("STALE"):
        g = shapely.Polygon(ring).intersection(shapely.box(3 - HALF, 3 - HALF, HALF - 3, HALF - 3))
        if g.geom_type != "Polygon" or g.is_empty:  # a smaller square, for a rehearsal
            continue
        rim = shapely.get_coordinates(shapely.line_interpolate_point(g.exterior, np.arange(0, g.exterior.length, 3.0)))
        q = p[shapely.contains_xy(g, p[:, 0], p[:, 1])]
        near = cKDTree(q[:, :2]).query_ball_point(q[:, :2], 25)
        q = q[[abs(np.median(q[k, 2]) - h) < 1.5 for h, k in zip(q[:, 2], near)]]  # some were measured on the heap itself
        x0, z0, x1, z1 = (int(math.floor(v)) for v in g.bounds)
        x, z = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
        part = land[z0 + HALF:z1 + HALF + 1, x0 + HALF:x1 + HALF + 1]
        put = LinearNDInterpolator(np.vstack([q[:, :2], rim]), np.r_[q[:, 2], _look(land, rim[:, 0], rim[:, 1])])(x, z)
        on = shapely.contains_xy(g, x, z) & np.isfinite(put)
        say("espoo: building works in the model, spanned between heights", len(q), "m2", int(on.sum()), "most", round(float(np.nanmax(np.abs(put - part)[on])), 1))
        part[on] = put[on]
    return land


def heights(dem, decks, say=print, ways=(), houses=(), lids=None, walls=(), fresh=True):
    """Fill what Helsinki's survey leaves unknown (below -50): the national model of 2 m, moved to the heights the city has measured on streets, paths and yards. `decks` are bridges: heights on them are no ground.
    `lids` are places about a covered road and the covered road itself: what was measured on top is the ground there, what was measured inside is not.
    `houses` are outlines the register of buildings may lack; `ways` (points, width) get their own heights first, whatever lies beside them: a yard on top of a garage says nothing about the street at its foot.
    `fresh` is False for sheets made before 30 December 2026 (underpass.FOUND): they keep the ground they were checked with."""
    n = 2 * HALF
    unknown, land = dem < -50, national.ground()
    if (none := (unknown & np.isnan(land)).sum() / (n * n)) > 0.02:  # no odd data but no ground at all: whatever is built on it is worth nothing
        raise RuntimeError(f"neither Helsinki's survey nor the national model has {none:.0%} of this square: does national.py list the sheets there?")
    model = land
    p = surveyed()
    p = p[(np.abs(p[:, 0]) < HALF - 1) & (np.abs(p[:, 1]) < HALF - 1)]
    land = _without_heaps(land, p, say)
    model = land
    shapely.prepare(decks)
    top = p[:0]
    if lids and not lids[0].is_empty and len(top := surveyed(OVER)):
        shapely.prepare(lids)
        top = top[(np.abs(top[:, :2]).max(1) < HALF - 1) & shapely.contains_xy(lids[0], top[:, 0], top[:, 1]) & ~shapely.contains_xy(decks.buffer(3), top[:, 0], top[:, 1])]
        if len(top):
            from scipy.spatial import cKDTree
            d, i = cKDTree(top[:, :2]).query(p[:, :2], distance_upper_bound=12)
            inside = np.isfinite(d) & (np.append(top[:, 2], 0)[i] - p[:, 2] > 2.2) & shapely.contains_xy(lids[1], p[:, 0], p[:, 1])
            # An open way with heights of its own far below a walkway leads beneath it: there the walkway is a roof, not the ground. (A street over a ramp stays: the ramp's mouth is drawn out to its edge.)
            walk = surveyed({"Kevyenliikenteenvayla": OVER["Kevyenliikenteenvayla"]})[:, :2]
            walk = cKDTree(walk).query(top[:, :2])[0] < 0.01 if len(walk) else np.zeros(len(top), bool)
            below = p[np.isfinite(d) & (np.append(top[:, 2], 0)[i] - p[:, 2] > 2.2) & (d < 8) & np.append(walk, False)[i] & ~shapely.contains_xy(lids[1], p[:, 0], p[:, 1])]
            if fresh and len(below) and len(ways):
                lines, at = [LineString(c) for c, _ in ways], shapely.points(below[:, :2])
                a, b = shapely.STRtree(at).query(lines, predicate="dwithin", distance=[w / 2 + 1.2 for _, w in ways])
                under = [lines[k].intersection(unary_union(shapely.buffer(at[b[a == k]], 14))).buffer(ways[k][1] / 2 + 1.5, cap_style="flat") for k in np.unique(a)]
                under = unary_union([g for g in under if not g.is_empty] or [Point()])
                shapely.prepare(under)
                roof = walk & shapely.contains_xy(under, top[:, 0], top[:, 1])
                say("espoo: open ways beneath decks", len(under.geoms) if hasattr(under, "geoms") else int(not under.is_empty), "heights of the decks left out", int(roof.sum()), top[roof, :2].round(-1).astype(int).tolist()[::5][:20])
                top, lids = top[~roof], [lids[0].difference(under), lids[1]]
                shapely.prepare(lids)
            top[:, 3] += p[:, 3].max() + 1
            p = p[~inside]
            if not fresh:
                p, top = np.vstack([p, top]), top[:0]
            say("espoo: heights measured on lids over covered roads", len(top), "left out beneath them", int(inside.sum()))
    on_deck = shapely.contains_xy(decks, p[:, 0], p[:, 1])
    up = p[on_deck & (p[:, 2] - _look(land, p[:, 0], p[:, 1]) > 0.45)]
    p = p[~on_deck]
    roofs_ = _on_roofs(p, land, houses)
    p = p[~roofs_]
    say("espoo: heights measured on roofs left out", int(roofs_.sum()))
    if len(p) < 16:  # out at sea or deep in the woods the city has measured nothing
        say("espoo: no heights measured here, so the national model is taken as it is")
        return np.where(unknown & np.isfinite(land), land, dem).astype(np.float32)
    off = p[:, 2] - ndimage.map_coordinates(land, [p[:, 1] + HALF - 0.5, p[:, 0] + HALF - 0.5], order=1)
    # One point that disagrees with those round it is on a wall, a stair or a mistake.
    from scipy.spatial import cKDTree
    apart, near = cKDTree(p[:, :2]).query(p[:, :2], k=16, distance_upper_bound=14)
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
    # So was a place whose measured heights agree with each other whatever the model says: a heap of the works is gone. Beside a wall or on a stair they do not.
    level = np.abs(np.append(p[:, 2], np.nan)[near] - p[:, 2:3]) <= 0.12 + 0.05 * np.where(near < len(p), apart, 0)
    there = near < len(p)
    firm = ~ok & (level.sum(1) >= 10) & (level.sum(1) >= 0.85 * there.sum(1)) & (np.abs(off) < 12)
    say("espoo: heights that agree with each other trusted against the model", int(firm.sum()), p[firm][:: max(1, int(firm.sum()) // 40), :2].round().astype(int).tolist())
    ok |= firm
    # One point with no other within 14 m only ever agrees with itself: where it is far from the model there is nothing to tell which of them is old.
    alone = fresh & ok & (there.sum(1) < 2) & (np.abs(off) > 1)
    ok &= ~alone
    say("espoo: lone heights far from the model left out", int(alone.sum()), p[alone, :2].round().astype(int).tolist()[:30])
    say("espoo: heights measured", len(p), "used", int(ok.sum()), "moved the ground by more than 0.3 m at", int((np.abs(off[ok]) > 0.3).sum()))
    # A street over an underpass is level with the ground on both sides of the cutting that the model shows: such heights lay the street itself, but do not raise the ground round it.
    cut = np.zeros((n, n), np.float32)
    if fresh and (not decks.is_empty or lids and not lids[0].is_empty):
        about = unary_union([decks.buffer(6), *(lids[:1] if lids else [])])
        shapely.prepare(about)
        level = ndimage.grey_closing(np.nan_to_num(model, nan=-50.0), size=(25, 25))
        across = ok & (off > 1) & (np.abs(_look(level, p[:, 0], p[:, 1]) - p[:, 2]) < 0.7)
        across[across] = shapely.contains_xy(about, p[across, 0], p[across, 1])
        cut[_marked(p[across], n)] = 1
        cut = ndimage.maximum_filter(cut, 7)
        ok &= ~across
        say("espoo: heights over cuttings that do not move the ground beside them", int(across.sum()))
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
        trust = np.clip(w * 2 * math.pi * size * size / 1.2, 0, 1)
        if size > 2:  # a large difference with points on one side only stops there: it is a bank or a wall
            down, right = np.gradient(np.log(np.maximum(w, 1e-9)))
            trust *= 1 - np.clip((size * np.hypot(down, right) - 0.5) / 0.7, 0, 1) * np.clip((np.abs(near_) - 0.4) / 0.6, 0, 1)
        trust *= 1 - sure
        move, sure = move + near_ * trust, sure + trust
    land = land + move
    if len(top):  # laid down as they are, before the ways are: as a correction of the model, 6 m at the edge of a lid would spread into the street beside it
        k = np.arange(n) - HALF + 0.5
        near = ndimage.distance_transform_edt(~_marked(top, n)) < 6
        z, x = (k[q] for q in np.nonzero(near))
        d, i = cKDTree(top[:, :2]).query(np.column_stack([x, z]), k=np.arange(1, min(5, len(top)) + 1), distance_upper_bound=5)
        w = np.where(np.isfinite(d), 1 / (np.where(np.isfinite(d), d, 1) + 0.3) ** 2, 0)
        y = (w * np.append(top[:, 2], 0)[i]).sum(1) / np.maximum(w.sum(1), 1e-9)
        # Only where the model has the covered road instead: up on the lid it is right already.
        low = np.isfinite(d[:, 0]) & (y - land[near] > 0.45) & shapely.contains_xy(lids[0], x, z)
        land[near] = np.where(low, y, land[near])
    land = _laid(land, _along(ways, np.vstack([p, top]), land, model, cut if fresh else None, walls))
    gaps = _bridged(ways, np.vstack([p, top]), up, land, model, decks)
    say("espoo: ways carried on where nobody measured, metres", 2 * int((gaps[:, 3] > 0).sum()))
    land = _laid(land, gaps)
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
    for name, (w, t) in national.sheets(4600).items():
        own = DIR / f"{name}.tif"
        if not own.exists() and name in national.KNOWN_SHEETS:
            continue
        a = tifffile.imread(own if own.exists() else national.sheet(name))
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
def border():
    """The city's outline (areas.json) in the map's metres. Beyond it, and in Kauniainen, the base map has no lines: all of Helsinki's part would be one patch, and whatever mark lies in it, a yard's for one, would pave it."""
    rings = [r for a in json.loads((Path(__file__).parent / "areas.json").read_text())["areas"] if a["town"] == "Espoo" for r in a["outline"]]
    return unary_union([affinity.translate(polygon(r), 25_493_300 - E0, N0 - 6_671_600) for r in rings]).buffer(1).buffer(-1)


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
    here = box(_x0, -HALF, _x1, HALF).intersection(border())
    faces = [f for f in polygonize(unary_union(drawn + [g.boundary for g in houses] + [here.boundary])) if f.area > 0.5]
    solid = unary_union(houses + [g for _, g in areas("GIS:Vesialueet")]).buffer(0.05)
    shapely.prepare(solid)
    inside = here.buffer(0.5)
    shapely.prepare(inside)
    faces = [f for f in faces if inside.contains(f) and not solid.contains(f)]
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
    out, all_, solid = [], Near(unary_union(faces)), Near(solid)
    x, z = x0 + (np.arange(w) + 0.5) / 2, z0 + (np.arange(n) + 0.5) / 2
    for k, name in enumerate(names):
        field = ndimage.gaussian_filter((who == k + 1).astype(np.float32), 0.8)
        points, offsets = contourpy.contour_generator(x, z, field, fill_type="OuterOffset").filled(0.5, 9)
        for p, o in zip(points, offsets):
            rings = [p[a:b] for a, b in zip(o, o[1:]) if b - a > 3]
            if rings:
                g = Polygon(rings[0], rings[1:]).buffer(0).simplify(0.2)
                g = g.buffer(0.3)
                out += [(name, q) for q in shapely.get_parts(g.intersection(all_.to(g)).difference(solid.to(g))) if q.geom_type == "Polygon" and q.area > 4]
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
    drives = Near(driven())
    own = list(register())
    taken = Near(unary_union([g.buffer(0) for _, g in own]))
    for kind, g in patches():
        if kind not in MADE:
            continue
        g = (g if g.is_valid else g.buffer(0)).difference(taken.to(g))
        g = g.buffer(-0.15).buffer(0.15)
        pieces = [(kind, g)]
        if kind == "asphalt" and drives.to(g).intersection(g).area > min(12, 0.2 * g.area):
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
        g = sound(sound(g.intersection(outline)).difference(seen))
        if g.area > 0.05:
            taken.append((y - base, g))
            seen = sound(seen.union(g.buffer(0.02)))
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
            q = sound(q)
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
