"""The ground of one cell (2 km) of the draft of Espoo: heights every metre with the ways laid into them, surfaces, and both cut into blocks.

A way's surface is level across and lies at the height that draft_ways.py found; beside it the ground goes back to the survey's within a few metres. The 4 m grid is enough nearly everywhere, as the
strip beside a way is kept level where the ground allows it: squares of 1 m (`rough`) are only for ways, their banks and shores where that grid would be off.
"""
import math

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import draft_measured
import national
import ponds
from draft_area import CELL, E0, N0, RAW, TILE
from draft_osm import COBBLE, FOREST, GRAVEL, LAWN, MEADOW, PATH, PAVER, ROAD, ROCK, WATER, WOOD, YARD_ASPHALT

EDGE = 40       # metres around a cell that its ground is worked out for as well
WIDE = CELL + 2 * EDGE
BANKS = 0.2  # steeper than this is no paving but a bank
BANK, SHELF = 7.0, 2.5   # how far the ground beside a way is shaped at most, and how much of that is level on flat ground
ORDER = [GRAVEL, PATH, COBBLE, PAVER, WOOD, ROAD]  # of ways that cross: the last one lies on top
COVER = ["low", "bare", "field", "rock", "t2", "t10", "t15", "t20", "hard", "wet"]


def survey(x0, z0):
    """Heights at every metre of a cell and its margin."""
    n = WIDE + 1
    from pyproj import Transformer
    k = np.arange(0, n + 40, 40)
    e, no = Transformer.from_crs(3879, 3067, always_xy=True).transform(*np.meshgrid(E0 + x0 - EDGE + k, N0 - z0 + EDGE - k))
    j, i = np.meshgrid(np.arange(n) / 40, np.arange(n) / 40, indexing="ij")
    H = national.at3067(*(ndimage.map_coordinates(g, [j, i], order=1) for g in (e, no)))
    return H + draft_measured.change_grid(E0 + x0 - EDGE, N0 - z0 + EDGE, n)


def cover(x0, z0):
    """HSY's land cover every 2 m, as shares from 0 to 1."""
    from PIL import Image
    big = 4000
    n, out = WIDE // 2, {}
    for k in COVER:
        a = np.zeros((n, n), np.float32)
        for bx in range((x0 - EDGE + 15000) // big * big - 15000, x0 + CELL + EDGE, big):
            for bz in range((z0 - EDGE + 15000) // big * big - 15000, z0 + CELL + EDGE, big):
                f = RAW / "cover" / f"{k}_{bx}_{bz}.png"
                if not f.exists():
                    continue
                p = np.asarray(Image.open(f).convert("RGBA"))[..., 3] / 255
                i, j = (bx - x0 + EDGE) // 2, (bz - z0 + EDGE) // 2
                u0, v0, u1, v1 = max(0, i), max(0, j), min(n, i + big // 2), min(n, j + big // 2)
                if u1 > u0 and v1 > v0:
                    a[v0:v1, u0:u1] = p[v0 - j:v1 - j, u0 - i:u1 - i]
        out[k] = a
    return out


def lay(H, edges, x0, z0, ends):
    """Lay the ways into the heights. `ends` are the junctions where a bridge begins: the bank ends there. Returns how far every metre is from the edge of the nearest way."""
    n = WIDE + 1
    apart = np.full((n, n), 99, np.float32)
    seg = [(np.column_stack([e["xy"][:-1], e["xy"][1:], e["y"][:-1], e["y"][1:]]), i, e) for i, e in enumerate(edges) if not e["up"]]
    if not seg:
        return apart
    s = np.concatenate([a for a, *_ in seg])
    of = np.repeat([i for _, i, _ in seg], [len(a) for a, *_ in seg])
    half = np.repeat([e["w"] / 2 for *_, e in seg], [len(a) for a, *_ in seg])
    # Where a bank ends: a point, and which way is out from there. All pieces near it must know, or a wide road reaches round its own end and fills what is below the bridge.
    stops = np.full((2, len(s), 4), np.nan)
    k = 0
    for a, _, e in seg:
        along = np.r_[0, np.cumsum(np.hypot(*(a[:, 2:4] - a[:, :2]).T))]
        for side, v, q, r, off in ((0, e["a"], a[0, :2], a[0, 2:4], along[:-1]), (1, e["b"], a[-1, 2:4], a[-1, :2], along[-1] - along[1:])):
            if v in ends:
                u = (q - r) / max(np.hypot(*(q - r)), 1e-6)
                stops[side, k:k + len(a)][off < e["w"] / 2 + 4] = [q[0] - x0 + EDGE, q[1] - z0 + EDGE, *u]
        k += len(a)
    s[:, [0, 2]] -= x0 - EDGE
    s[:, [1, 3]] -= z0 - EDGE
    reach = np.ceil(half + BANK + 2.5).astype(int)
    mid = np.round((s[:, :2] + s[:, 2:4]) / 2).astype(int)
    here = ((mid > -reach[:, None]) & (mid < n + reach[:, None])).all(1)
    at, own, far, high = [], [], [], []
    for r in np.unique(reach[here]):
        g = np.stack(np.meshgrid(np.arange(-r, r + 1), np.arange(-r, r + 1)), -1).reshape(-1, 2)
        for part in np.array_split(np.flatnonzero(here & (reach == r)), max(1, int((here & (reach == r)).sum() * len(g) / 6e6))):
            if not len(part):
                continue
            p = mid[part][:, None] + g[None]
            a, d = s[part][:, None, :2], (s[part][:, 2:4] - s[part][:, :2])[:, None]
            l = np.maximum((d ** 2).sum(-1), 1e-9)
            t = ((p - a) * d).sum(-1) / l
            c = np.clip(t, 0, 1)
            off = np.hypot(*np.moveaxis(p - a - c[..., None] * d, -1, 0))
            e = off - half[part][:, None]
            for q in stops[:, part]:
                past = (p[..., 0] - q[:, None, 0]) * q[:, None, 2] + (p[..., 1] - q[:, None, 1]) * q[:, None, 3]
                e = np.where(past > 0, np.maximum(e, past), e)  # false where there is no such end
            ok = (e < BANK) & (p >= 0).all(-1) & (p < n).all(-1)
            y = s[part][:, 4:5] + c * (s[part][:, 5:6] - s[part][:, 4:5])
            at.append((p[..., 1] * n + p[..., 0])[ok])
            own.append(np.broadcast_to(of[part][:, None], e.shape)[ok])
            far.append(e[ok].astype(np.float32))
            high.append(y[ok].astype(np.float32))
    if not at:
        return apart
    at, own, far, high = (np.concatenate(v) for v in (at, own, far, high))
    if not len(at):
        return apart
    # Of each way only its nearest piece counts.
    order = np.lexsort((far, own, at))
    at, own, far, high = at[order], own[order], far[order], high[order]
    first = np.r_[True, (np.diff(at) != 0) | (np.diff(own) != 0)]
    at, own, far, high = at[first], own[first], far[first], high[first]
    w = np.array([e["w"] for e in edges])[own]
    on = np.where(far < 0.6, (0.6 - far) ** 2 * w, 0)
    by = 1 / np.maximum(far + 0.3, 0.3) ** 3
    size = n * n
    total, near = np.bincount(at, on, size), np.bincount(at, by, size)
    inside = np.bincount(at, on * high, size) / np.maximum(total, 1e-12)
    beside = np.bincount(at, by * high, size) / np.maximum(near, 1e-12)
    least = np.full(size, 99, np.float32)
    np.minimum.at(least, at, far)
    G = H.ravel()
    rise = np.abs(beside - G)
    level = 0.5 + SHELF * np.clip(1 - rise / 0.6, 0, 1)
    t = np.clip((least - level) / np.clip(1.2 + 1.8 * rise, 2.5, BANK - level), 0, 1)
    t = t * t * (3 - 2 * t)
    out = np.where(total > 1e-9, inside, np.where(near > 0, beside + (G - beside) * t, G))
    H[:] = out.reshape(n, n)
    return least.reshape(n, n)


def dig(H, edges, x0, z0, apart):
    """Nothing pokes through a bridge: rock and banks beneath it lie lower than its deck, and beside it they rise no faster than a slope. Where a way runs on the ground that is as it should be."""
    n = WIDE + 1
    x, z = np.meshgrid(np.arange(n), np.arange(n))
    for e in edges:
        if not e["up"]:
            continue
        m, long = e["w"] / 2 + 6, e["line"].length
        cut = rows_in(e["line"].buffer(m), x0 - EDGE, z0 - EDGE, n)
        if not x[cut].size:
            continue
        p = shapely.points(x[cut] + x0 - EDGE, z[cut] + z0 - EDGE)
        far, s = shapely.distance(e["line"], p) - e["w"] / 2, shapely.line_locate_point(e["line"], p)
        # At its ends it meets the ground.
        top = np.interp(s, np.linspace(0, long, len(e["y"])), e["y"]) - 0.3 * np.clip(np.minimum(s, long - s) / 2, 0, 1) + np.maximum(far - 0.8, 0) * 0.8
        H[cut] = np.where((far < 6) & (apart[cut] > 0.6) & (s > 0.05) & (s < long - 0.05), np.minimum(H[cut], top), H[cut])


def rows_in(g, x0, z0, n):
    """The part of a grid of metres, from x0, z0, in which an outline lies."""
    a, b, u, v = (int(math.floor(q)) for q in (g.bounds[0] - x0, g.bounds[1] - z0, g.bounds[2] - x0 + 2, g.bounds[3] - z0 + 2))
    return np.s_[max(0, b):min(n, max(0, v)), max(0, a):min(n, max(0, u))]


def paved(k, drawn, x0, z0):
    """Which metres of a cell are yards, car parks and squares: from the land cover (`k`, every 2 m) and from the map."""
    n = WIDE + 1
    on = np.zeros((n, n), bool)
    on[:-1, :-1] = np.kron(k == YARD_ASPHALT, np.ones((2, 2), bool))
    x, z = np.meshgrid(x0 - EDGE + np.arange(n), z0 - EDGE + np.arange(n))
    for c, g in drawn:
        if c in (YARD_ASPHALT, PAVER, COBBLE, ROAD):
            cut = rows_in(g, x0 - EDGE, z0 - EDGE, n)
            if x[cut].size:
                shapely.prepare(g)
                on[cut] |= shapely.contains_xy(g, x[cut], z[cut])
    return on


def even(H, on):
    """Paving is flat: heaps, cars and pits narrower than 9 m go, and the rest is smoothed over some 6 m, but not across a bank or a wall."""
    if not on.any():
        return H
    flat = ndimage.grey_closing(ndimage.grey_opening(H, 9), 9)
    flat = np.where(np.abs(flat - H) < 2.5, flat, H)
    soft = ndimage.gaussian_filter(flat, 1.5)
    gz, gx = np.gradient(soft)
    good = (on & (np.hypot(gx, gz) < BANKS)).astype(np.float32)
    w = ndimage.gaussian_filter(good, 2.5)
    s = ndimage.gaussian_filter(good * flat, 2.5) / np.maximum(w, 1e-6)
    t = np.clip(ndimage.distance_transform_edt(good > 0) / 3, 0, 1)
    return np.where(good > 0, H + (s - H) * t, H).astype(H.dtype)


def banks(k, H):
    """Where the land cover says asphalt but the ground is as steep as a bank there is grass: nobody paves that."""
    gz, gx = np.gradient(ndimage.gaussian_filter(H, 0.8))
    steep = (np.hypot(gx, gz) > BANKS)[:-1, :-1].reshape(len(k), 2, len(k), 2).mean((1, 3))
    k[(k == YARD_ASPHALT) & (ndimage.gaussian_filter(steep, 0.7) > 0.3)] = LAWN
    return k


def wet(H, lakes, sea, x0, z0, hard):
    """Beds of lakes, and the shore of the sea. Works in metres from the middle of the cell, as ponds.py wants it."""
    half, cx, cz = WIDE // 2, x0 + CELL // 2, z0 + CELL // 2
    here = [(shapely.transform(g, lambda c: c - [cx, cz]), y, "pond", None) for g, y in lakes if g.intersects(box(x0 - EDGE + 2, z0 - EDGE + 2, x0 + CELL + EDGE - 2, z0 + CELL + EDGE - 2))]
    if here:
        ponds.shape(H, here, half, hard)
    if not sea.is_empty:
        g = shapely.transform(sea, lambda c: c - [cx, cz])
        shapely.prepare(g)
        x, z = np.meshgrid(np.arange(-half, half + 1), np.arange(-half, half + 1))
        on = shapely.contains_xy(g, x, z)
        if on.any():
            out, into = ndimage.distance_transform_edt(~on), ndimage.distance_transform_edt(on)
            H[on] = -np.minimum(1.6, 0.14 * into[on])
            low = ~on & ~hard
            H[low] = np.maximum(H[low], np.minimum(0.35, 0.05 + 0.06 * out[low]))
    return H


def grown(c, x0, z0, soft=()):
    """The class of every 2 m where nothing is built: woods, fields, rock, lawns, yards."""
    tall = c["t2"] * 0.7 + c["t10"] + c["t15"] + c["t20"]
    much = lambda a, s: ndimage.uniform_filter(a, s)
    k = np.full(tall.shape, MEADOW, np.uint8)
    k[much(c["hard"], 5) > 0.45] = YARD_ASPHALT
    k[much(c["bare"], 5) > 0.5] = GRAVEL
    if soft:
        n = len(k)
        x, z = np.meshgrid(x0 - EDGE + 1 + 2 * np.arange(n), z0 - EDGE + 1 + 2 * np.arange(n))
        for v, g in soft:
            a, b, u, w = (int(q) for q in ((g.bounds[0] - x0 + EDGE) / 2, (g.bounds[1] - z0 + EDGE) / 2, (g.bounds[2] - x0 + EDGE) / 2 + 1, (g.bounds[3] - z0 + EDGE) / 2 + 1))
            cut = np.s_[max(0, b):max(0, w), max(0, a):max(0, u)]
            if x[cut].size:
                shapely.prepare(g)
                k[cut][shapely.contains_xy(g, x[cut], z[cut]) & (k[cut] == MEADOW)] = v
    k[much(tall, 11) > 0.42] = FOREST
    k[much(c["field"], 3) > 0.5] = MEADOW
    k[much(c["rock"], 3) > 0.55] = ROCK
    return k


def smoothed(k, calm=3.0, speck=60):
    """Outlines of the classes in a square of 200 m, which fit each other and are straight along its sides: [(class, polygon)] in metres from its corner."""
    k = k.copy()
    small = np.zeros(k.shape, bool)
    for v in np.unique(k):
        mark, m = ndimage.label(k == v)
        small |= np.r_[False, np.bincount(mark.ravel(), minlength=m + 1)[1:] < speck / 4][mark]
    if small.any() and not small.all():
        k[small] = k[tuple(ndimage.distance_transform_edt(small, return_distances=False, return_indices=True))][small]
    kinds, shapes = [], []
    for v in np.unique(k):
        z, x = np.nonzero(k == v)
        first = np.nonzero(np.r_[True, (np.diff(z) != 0) | (np.diff(x) != 1)])[0]
        last = np.r_[first[1:] - 1, len(z) - 1]
        for p in shapely.get_parts(unary_union(shapely.box(x[first] * 2, z[first] * 2, x[last] * 2 + 2, z[last] * 2 + 2))):
            kinds.append(int(v))
            shapes.append(p)
    if len(shapes) > 1:
        shapes = shapely.coverage_simplify(shapely.segmentize(np.array(shapes, dtype=object), 2), calm, simplify_boundary=False)
    return list(zip(kinds, shapes))


def polys(g):
    return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == "Polygon" and p.area > 0.02]


def minus(a, b):
    try:
        return a.difference(b)
    except shapely.GEOSException:
        return shapely.difference(shapely.make_valid(a), shapely.make_valid(b), grid_size=1e-4)


def triangles(g):
    out = []
    for p in polys(g):
        try:
            t = shapely.constrained_delaunay_triangles(p)
        except shapely.errors.GEOSException:
            t = unary_union([shapely.constrained_delaunay_triangles(q) for q in polys(shapely.make_valid(p.buffer(-0.01).buffer(0)))])
        c = shapely.get_coordinates(shapely.get_parts(t)).reshape(-1, 4, 2)[:, :3]
        if len(c):
            out.append(c)
    return np.concatenate(out) if out else np.zeros((0, 3, 2))


def strips(edges, extra, area):
    """What is laid: outlines by class, the ones on top cut out of those below. `extra` are ways and places that are only drawn."""
    of = {}
    for c, g in extra:
        of.setdefault(c, []).append(g)
    for e in edges:
        if not e["up"]:
            of.setdefault(e["c"], []).append(e["line"].buffer(e["w"] / 2, quad_segs=3, cap_style="round" if not e["down"] else "flat"))
    out, over = {}, Polygon()
    for c in sorted(of, key=lambda c: ORDER.index(c) if c in ORDER else -1, reverse=True):
        g = unary_union(of[c]).intersection(area)
        if c == ROAD:  # corners where streets meet are round
            g = g.union(g.buffer(4, quad_segs=3).buffer(-4.02, quad_segs=3)).buffer(0)
        g = g.simplify(0.06)
        out[c] = minus(g, over) if not over.is_empty else g
        over = over.union(g)
    return out, over


def surfaces(k, laid, over, water, x0, z0):
    """Outlines by class in one block, and the class of each of its square metres."""
    area = box(x0, z0, x0 + TILE, z0 + TILE)
    here = {c: shapely.clip_by_rect(g, *area.bounds) for c, g in laid.items()}
    here = {c: g for c, g in here.items() if not g.is_empty}
    top = shapely.clip_by_rect(over, *area.bounds) if here else Polygon()
    lakes, sea = (unary_union([shapely.make_valid(g.intersection(area)) for g in l if g.intersects(area)]) for l in water)
    parts = {}
    if not lakes.is_empty:
        parts[GRAVEL] = [minus(lakes, top)]
    for c, g in here.items():
        parts.setdefault(c, []).append(minus(g, sea) if not sea.is_empty else g)
    off = unary_union([g for g in (top, lakes, sea) if not g.is_empty])
    for c, g in smoothed(k):
        g = shapely.transform(g, lambda q: q + [x0, z0])
        parts.setdefault(c, []).append(minus(g, off) if not off.is_empty else g)
    grid = np.full((TILE, TILE), WATER, np.uint8)
    px, pz = np.meshgrid(x0 + np.arange(TILE) + 0.5, z0 + np.arange(TILE) + 0.5)
    for c, l in parts.items():
        for g in l:
            for p in polys(g):
                a, b, u, v = (int(math.floor(q)) for q in (p.bounds[0] - x0, p.bounds[1] - z0, p.bounds[2] - x0 + 1, p.bounds[3] - z0 + 1))
                a, b, cut = max(0, a), max(0, b), None
                cut = np.s_[b:v, a:u]
                if u - a < 1 or v - b < 1:
                    continue
                shapely.prepare(p)
                grid[cut][shapely.contains_xy(p, px[cut], pz[cut])] = c
    # Points on a border belong to nobody.
    gap = grid == WATER
    if gap.any() and not gap.all():
        dry = gap & ~shapely.contains_xy(sea, px, pz) if not sea.is_empty else gap
        if dry.any():
            grid[dry] = grid[tuple(ndimage.distance_transform_edt(gap, return_distances=False, return_indices=True))][dry]
    if not lakes.is_empty:
        rest = minus(lakes, top)
        shapely.prepare(rest)
        grid[shapely.contains_xy(rest, px, pz)] = WATER
    tris = {c: t for c, l in parts.items() if len(t := np.concatenate([triangles(g) for g in l]))}
    return tris, grid
