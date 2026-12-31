"""Puts the finished sheets (one map per run of build.py) together into the one world the game knows, cut into blocks.

    node tools/settle.mjs && uv run tools/map/merge.py                 # public/map/... -> public/world/
    SHEETS=folder WORLD_OUT=folder uv run tools/map/merge.py

world.json.gz                   what is needed everywhere: names in the world's metres, and for each sheet where it lies, its blocks, and the few things that reach far (stairs, tracks ...).
ways.bin.gz                     the same as numbers: the network of ways, parked cars, shores and bridges (ways_file.py).
blocks/<sheet>_<x>_<z>.bin.gz   200 m square, named by its north-west corner. A JSON list of what stands on it, then its ground as numbers; see `write_block`.

The world's metres are Lauttasaari's. A block keeps the metres of its sheet, so that rock, which has its shape from its place, and models by hand stay as they are: the game only has to put it where `at` says.
Which sheet a place is taken from is said by SEAMS in src/world/plane.ts.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1"]
# ///
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import struct
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapely
import shapely.ops
import draft_join
import ways_file
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from tiles import from_afar

ROOT = Path(__file__).resolve().parents[2]
SHEETS, OUT = Path(os.environ.get("SHEETS", ROOT / "public/map")), Path(os.environ.get("WORLD_OUT", ROOT / "public/world"))
GRID, TILE = 4, 200
FOLDERS = {"lauttasaari": "", "kuusisaari": "kuusisaari/", "munkkiniemi": "munkkiniemi/", "otaniemi": "otaniemi/", "leppavaara": "leppavaara/", "tapiola": "tapiola/"}
FOLDERS = {k: v for k, v in FOLDERS.items() if (SHEETS / v / "world.json.gz").exists()}  # those that have been built
WATER, SOLID, SOFT = 255, 128, 12.0
# Things that belong to the block their middle is in, and those that the game needs as a whole.
POINTS = ["hands", "stones", "posts", "trees", "lamps", "benches", "bins", "shelters", "cars", "stacks", "doors", "venues"]
RINGS = ["rubble", "piers", "lines", "stony", "block", "drops", "flush"]
SHAPES = ["buildings", "barriers", "steps", "roofs", "racks", "hung", "masts", "lights", "signs", "walls"]
# Few, and wide, or asked for by their number: these stay together. What lies beyond a seam is left out of those named first.
FEW, WHOLE = ["yards", "platforms", "turf", "ponds", "rails"], ["stairs", "floors", "under", "upper", "brook"]


def places():
    """Offsets and seams as the game has them: from Lauttasaari's metres into the world's."""
    text = (ROOT / "src/world/crossings.ts").read_text()
    off = {k: (float(x), float(z)) for k, x, z in re.findall(r"(\w+): \[(-?\d+), (-?\d+)\]", re.search(r"OFFSET.*?= \{(.*?)\};", text, re.DOTALL)[1])}
    text = (ROOT / "src/world/plane.ts").read_text()
    seams = [(a, b, [(float(x), float(z)) for x, z in re.findall(r"\[(-?\d+), (-?\d+)\]", line)])
             for a, b, line in re.findall(r"left: '(\w+)', right: '(\w+)'.*?line: \[(.*?)\] \}", text) if a in FOLDERS and b in FOLDERS]
    return {k: (-x, -z) for k, (x, z) in off.items() if k in FOLDERS}, seams


def taken():
    """The ground that finished sheets have against the draft of Espoo (draft.py), in the world's metres."""
    return unary_union([*draft_join.known(places()[0]).values()])


def sides(line, area):
    """The part of an area left of a line that goes on for ever at both ends, and the rest. Left as in plane.ts: `dx (az - z) + dz (x - ax) > 0`, with z to the south."""
    p = np.array(line, float)
    a, b = p[0] - p[1], p[-1] - p[-2]
    long = LineString([p[0] + a / np.hypot(*a) * 1e5, *p[1:-1], p[-1] + b / np.hypot(*b) * 1e5]) if len(p) > 2 else LineString([p[0] + a / np.hypot(*a) * 1e5, p[-1] + b / np.hypot(*b) * 1e5])
    left = []
    for q in shapely.get_parts(shapely.ops.split(area, long)):
        c = q.representative_point()
        s = long.project(c)
        u, v = long.interpolate(max(0, s - 0.01)), long.interpolate(s + 0.01)
        if (v.x - u.x) * (u.y - c.y) + (v.y - u.y) * (c.x - u.x) > 0:
            left.append(q)
    left = unary_union(left)
    return left, area.difference(left)


def regions(at, half, seams):
    """Which ground is whose."""
    square = {k: box(at[k][0] - half[k], at[k][1] - half[k], at[k][0] + half[k], at[k][1] + half[k]) for k in at}
    own = dict(square)
    for a, b, line in seams:
        both = square[a].intersection(square[b])
        left, right = sides(line, both)
        own[a], own[b] = own[a].difference(right), own[b].difference(left)
    names, taken = list(own), Polygon()
    for k in names:  # where no seam says anything the first one has it, as in ownerAt
        own[k] = own[k].difference(taken)
        taken = taken.union(own[k])
    return own, square


class Sheet:
    def __init__(self, name, at):
        folder = SHEETS / FOLDERS[name]
        self.name, self.at, self.folder = name, at, folder
        self.world = json.loads(gzip.decompress((folder / "world.json.gz").read_bytes()))
        raw = gzip.decompress((folder / "ground.bin.gz").read_bytes())
        w = self.world
        # What tools/settle.mjs has found places for: it is newer than the map's own lists, or it is not to be trusted.
        done = folder / "settled.json.gz"
        if not done.exists() or done.stat().st_mtime < (folder / "world.json.gz").stat().st_mtime:
            raise SystemExit(f"{done} is missing or older than its map: run node tools/settle.mjs {name}")
        w.update(json.loads(gzip.decompress(done.read_bytes())))
        for rail, kept in zip(w.get("rails") or [], w.pop("tracks", [])):
            rail.update(kept)
        self.half = h = w["half"]
        size, = struct.unpack("<I", raw[:4])
        self.size, self.heights = size, np.frombuffer(raw, "<u2", size * size, 8).reshape(size, size) / 500 - 5
        o = 8 + size * size * 2
        o += -o % 4
        self.surface = np.frombuffer(raw, np.uint8, (2 * h) ** 2, o).reshape(2 * h, 2 * h)
        o += (2 * h) ** 2
        n, = struct.unpack("<I", raw[o:o + 4])
        which = np.frombuffer(raw, "<u4", n, o + 4)
        parts = np.frombuffer(raw, "<i2", n * 16, o + 4 + n * 4).reshape(n, 4, 4)
        o += 4 + n * 4 + n * 32
        m = 2 * h + 1
        self.rough = np.zeros((size - 1, size - 1), bool)
        self.rough[which // (size - 1), which % (size - 1)] = True
        fine = np.zeros((m, m), np.float32)
        zz, xx = np.meshgrid(np.arange(4), np.arange(4), indexing="ij")
        fine[(which // (size - 1) * 4)[:, None, None] + zz, (which % (size - 1) * 4)[:, None, None] + xx] = parts / 100
        # The ground as it is, every metre. Whether a metre's height counts is said by the square it belongs to; along the edge of rough ground they are 0.
        self.high = coarse(self.heights) + fine
        k, = struct.unpack("<I", raw[o:o + 4])
        self.cell = np.frombuffer(raw, "<u4", k, o + 4)
        self.line = np.frombuffer(raw, "<u2", k * 2, o + 4 + k * 4).reshape(k, 2)
        self.far = np.frombuffer(raw, "<i2", k * 4, o + 4 + k * 8).reshape(k, 4) / 100
        # Heights on the other side of a wall, as they are.
        base = coarse(self.heights)
        i, j = self.cell % m, self.cell // m
        self.far = self.far + np.stack([base[j, i], base[j, i + 1], base[j + 1, i + 1], base[j + 1, i]], 1)


def coarse(h, step=4):
    """A grid of 4 m filled in every metre, along the same triangles as the game's."""
    n = (h.shape[0] - 1) * step + 1, (h.shape[1] - 1) * step + 1
    z, x = np.meshgrid(np.arange(n[0]), np.arange(n[1]), indexing="ij")
    j, i = np.minimum(z // step, h.shape[0] - 2), np.minimum(x // step, h.shape[1] - 2)
    fu, fv = (x - i * step) / step, (z - j * step) / step
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(fu > fv, a + fu * (b - a) + fv * (d - b), a + fv * (c - a) + fu * (d - c)).astype(np.float32)


# ---- ground ------------------------------------------------------------------------
S = {}


def start(sheets, own, square, kept):
    S.update(sheets=sheets, own=own, square=square, kept=kept)


def window(a, x0, z0, wide, sheet, fill):
    """A part of a sheet's grid of metres, `wide` numbers each way from a place in the world's metres."""
    i, j = int(round(x0 - sheet.at[0] + sheet.half)), int(round(z0 - sheet.at[1] + sheet.half))
    out = np.full((wide, wide), fill, a.dtype)
    p, q, r, s = max(0, -j), max(0, -i), min(wide, a.shape[0] - j), min(wide, a.shape[1] - i)
    if r > p and s > q:
        out[p:r, q:s] = a[j + p:j + r, i + q:i + s]
    return out


def heights_of(x0, z0, wide=TILE + 1, pad=16):
    """Every metre of a block, from whoever owns it, and one into the other over a few metres along a seam."""
    n = wide + 2 * pad
    x, z = np.meshgrid(x0 - pad + np.arange(n), z0 - pad + np.arange(n))
    total, weight, area = np.zeros((n, n)), np.zeros((n, n)), box(x0 - pad, z0 - pad, x0 + wide + pad, z0 + wide + pad)
    for k, s in S["sheets"].items():
        if not s.square.intersects(area):
            continue
        if (rough := isinstance(s, draft_join.City)):
            high, known = s.window(x0 - pad, z0 - pad, n)
        else:
            high, known = None, window(np.ones_like(s.high, bool), x0 - pad, z0 - pad, n, s, False)
        mine = known & shapely.intersects_xy(S["own"][k].buffer(0.01), x, z)
        if not mine.any() and shapely.distance(S["own"][k], area) > SOFT:
            continue
        inside, outside = ndimage.distance_transform_edt(np.pad(mine, 1, mode="edge"))[1:-1, 1:-1], ndimage.distance_transform_edt(~np.pad(mine, 1, mode="edge"))[1:-1, 1:-1]
        t = np.clip(0.5 + (np.where(mine, inside, -outside)) / SOFT, 0, 1) if (~mine).any() else np.ones((n, n))
        w = np.where(known, t * t * (3 - 2 * t) + 1e-6 * known, 0)
        total += w * (high if rough else window(s.high, x0 - pad, z0 - pad, n, s, 0)).astype(float)
        weight += w
    return np.where(weight > 0, total / np.maximum(weight, 1e-9), -5)[pad:-pad, pad:-pad]


def triangles_of(sheet, x0, z0):
    """All triangles of a sheet's exact ground that reach into a block, by class and level, in the world's metres."""
    out = {}
    for x, z, _ in sheet.world["tiles"]:
        u, v = x + sheet.at[0], z + sheet.at[1]
        if u >= x0 + TILE or z0 + TILE <= v or u + TILE <= x0 or v + TILE <= z0:
            continue
        raw = gzip.decompress((sheet.folder / f"tiles/{x}_{z}.bin.gz").read_bytes())
        n, = struct.unpack("<I", raw[:4])
        for cls, points, corners, at, big, up in np.frombuffer(raw, "<u4", n * 6, 4).reshape(n, 6).tolist():
            at += 4 + n * 24
            p = np.frombuffer(raw, "<u2", points * 2, at).reshape(-1, 2) / 65535 * TILE + [u, v]
            t = p[np.frombuffer(raw, "<u4" if big else "<u2", corners, at + points * 4).reshape(-1, 3)]
            t = t[(t[:, :, 0].max(1) > x0) & (t[:, :, 0].min(1) < x0 + TILE) & (t[:, :, 1].max(1) > z0) & (t[:, :, 1].min(1) < z0 + TILE)]
            if len(t):
                out.setdefault((cls, up), []).append(t)
    return {k: np.concatenate(v) for k, v in out.items()}


def fans(pieces):
    """Convex pieces as triangles; others as whatever triangles they need."""
    out = []
    for p in pieces:
        c = shapely.get_coordinates(p)[:-1]
        if len(c) == 3:
            out.append(c[None])
        else:
            out.append(shapely.get_coordinates(shapely.get_parts(shapely.constrained_delaunay_triangles(p))).reshape(-1, 4, 2)[:, :3])
    return out


def clip(tris, area):
    """Triangles cut to an area."""
    shapes = shapely.polygons(tris)
    shapely.prepare(area)
    whole = shapely.covers(area, shapes)
    rest = shapes[~whole & shapely.intersects(area, shapes)]
    cut = shapely.get_parts(shapely.intersection(rest, area)) if len(rest) else np.array([], dtype=object)
    cut = cut[(shapely.get_type_id(cut) == 3) & (shapely.area(cut) > 2e-5)] if len(cut) else cut
    return np.concatenate([tris[whole], *fans(cut)]) if len(cut) else tris[whole]


def oriented(c):
    """Counter-clockwise seen from above (y up, z south), as build.py has them."""
    a = (c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 2, 0] - c[:, 0, 0]) * (c[:, 1, 1] - c[:, 0, 1])
    return np.where((a > 0)[:, None, None], c[:, ::-1], c)[np.abs(a) > 2e-5]


def group(cls, up, tris, x0, z0, blob):
    q = np.round((tris.reshape(-1, 2) - [x0, z0]) / TILE * 65535).clip(0, 65535).astype("<u2")
    v, idx = np.unique(q, axis=0, return_inverse=True)
    idx = idx.reshape(-1, 3)
    idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])].reshape(-1)
    big = int(len(v) > 65535)
    row = [int(cls), len(v), len(idx), len(blob), big, int(up)]
    blob += v.tobytes() + idx.astype("<u4" if big else "<u2").tobytes()
    blob += b"\0" * (-len(blob) % 4)
    return row


def ground_of(job):
    """The ground of one block, as far as it is its sheet's, or None where there is only sea."""
    name, x0, z0 = job
    s = S["sheets"][name]
    x0, z0 = x0 + s.at[0], z0 + s.at[1]
    area, tris = box(x0, z0, x0 + TILE, z0 + TILE), {}
    surface = np.full((TILE, TILE), WATER, np.uint8)
    px, pz = np.meshgrid(x0 + np.arange(TILE) + 0.5, z0 + np.arange(TILE) + 0.5)
    cuts = {}
    part = S["own"][name].intersection(area)
    mine = shapely.contains_xy(S["own"][name], px, pz)
    surface[mine] = window(s.surface, x0, z0, TILE, s, WATER)[mine]
    for (cls, up), t in triangles_of(s, x0, z0).items():
        t = t if part.area > area.area - 1e-6 else clip(t, part)
        if len(t):
            tris.setdefault((cls, up), []).append(t)
    old = window(np.kron(s.rough, np.ones((GRID, GRID), bool)), x0, z0, TILE, s, False)[::GRID, ::GRID]
    m = 2 * s.half + 1
    i, j = s.cell % m + s.at[0] - s.half - x0, s.cell // m + s.at[1] - s.half - z0
    for q in np.nonzero((i >= 0) & (i < TILE) & (j >= 0) & (j < TILE))[0]:
        a, b = int(i[q]), int(j[q])
        if mine[b, a]:
            cuts[b * TILE + a] = (s.line[q], s.far[q])
    bare = not tris and (surface == WATER).all()
    if bare and job not in S["kept"]:
        return None
    high = heights_of(x0, z0)
    nodes = np.round((high[::GRID, ::GRID] + 5) * 500).clip(0, 65535).astype("<u2")
    base = coarse(nodes / 500 - 5)
    off = high - base
    # Ground is rough where the 4 m grid is off by more than a finger's breadth, and wherever it was.
    k = TILE // GRID
    worst = np.zeros((k, k))
    for a in range(GRID + 1):
        for b in range(GRID + 1):
            worst = np.maximum(worst, np.abs(off[a:a + TILE - GRID + 1:GRID, b:b + TILE - GRID + 1:GRID]))
    rough = old | (worst > 0.025)
    for c in cuts:
        rough[c // TILE // GRID, c % TILE // GRID] = True
    rows, blob = [], bytearray()
    for (cls, up), t in sorted(tris.items()):
        t = oriented(np.concatenate(t))
        if len(t):
            rows.append(group(cls, up, t, x0, z0, blob))
    far, small = [], bytearray()
    for cls, up, v, idx in from_afar((bytes(blob), rows)) if rows else ():
        far.append([cls, len(v), len(idx), len(small), 0, up])
        small += v.tobytes() + idx.tobytes()
        small += b"\0" * (-len(small) % 4)
    return surface, nodes, rough, off, base, cuts, (rows, bytes(blob)), (far, bytes(small))


# ---- things ------------------------------------------------------------------------
def moved(v, dx, dz):
    return [round(v[0] + dx, 2), round(v[1] + dz, 2), *v[2:]]


def line(p, dx, dz):
    return [moved(q, dx, dz) for q in p]


def land_within(rings):
    """The land that outlines enclose. One that lies within another is water there, and land again within that."""
    out = Polygon()
    for p in sorted((Polygon(r).buffer(0) for r in rings), key=lambda p: -p.area):
        out = out.symmetric_difference(p)
    return out


def middle(p):
    return sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)


def place(kind, o):
    """The place that says which block a thing belongs to, in the metres of its sheet."""
    if kind in POINTS:
        return o[0], o[1]
    if kind == "walls":
        return (o[0] + o[2]) / 2, (o[1] + o[3]) / 2
    if "x" in o:
        return o["x"], o["z"]
    p = o["p"] if "p" in o else o.get("o", o) if isinstance(o, dict) else o
    if kind in ("steps", "barriers", "rails") and len(p) > 1:
        c = LineString([q[:2] for q in p]).interpolate(0.5, normalized=True)
        return c.x, c.y
    return middle(p)


def lanes(l, a, b):
    """The numbers of `l` (even steps along a way) for the part of it from a to b, 0 to 1."""
    out = []
    for v in l:
        if not v:
            out.append(v)
            continue
        n = max(2, round((len(v) - 1) * (b - a)) + 1)
        out.append([round(float(q)) for q in np.interp(np.linspace(a, b, n) * (len(v) - 1), np.arange(len(v)), v)])
    return out


def cut_off(o, away):
    """What a fence or the like leaves outside an area, in as many pieces as that makes: it ends at the edge instead of going with its middle."""
    p = o["p"] if isinstance(o, dict) else o
    if len(p) < 2 or not (l := LineString([q[:2] for q in p])).intersects(away):
        return [o]
    if isinstance(o, dict) and o["k"] == "gate":  # stands or falls as a whole
        return [o]
    out = [[[round(x, 2), round(z, 2)] for x, z in q.coords] for q in shapely.get_parts(shapely.line_merge(l.difference(away))) if q.length > 0.5]
    return [{**o, "p": q} for q in out] if isinstance(o, dict) else out


def network(sheets, own, say):
    """The ways of all sheets as one network: each cut at the seam, and its ends there tied to those of the same way on the other side."""
    nodes, out, bridges, loose, know = [], {"edges": [], "drives": []}, [], [], {}

    def node(k, x, z):
        if k not in know:
            know[k] = len(nodes)
            nodes.append([round(x, 2), round(z, 2)])
        return know[k]

    # A bridge may be on two sheets: it is taken from the one its middle is on, and the ways of both run over that.
    deck = {}
    for n, (name, s) in enumerate(sheets.items()):
        for k, b in enumerate(s.world["bridges"]):
            o = line(b["o"], *s.at)
            c, r = Point(middle(o)), Polygon(o).buffer(0)
            twin = next((i for i, q in enumerate(bridges) if q[0] != n and r.intersection(q[2]).area > 0.4 * min(r.area, q[2].area)), None)
            if twin is not None and not own[name].covers(c):
                deck[n, k] = twin
            elif twin is not None:
                bridges[twin], deck[n, k] = (n, b, r), twin
            elif own[name].intersects(r):
                deck[n, k] = len(bridges)
                bridges.append((n, b, r))
    for n, (name, s) in enumerate(sheets.items()):
        mine = own[name].buffer(0.005)
        shapely.prepare(mine)
        inner = shapely.union_all(list(own.values())).boundary  # the outer edge of everything: nothing goes on there
        for kind in out:
            for e in s.world.get(kind, []):
                p = line(e["p"], *s.at)
                l = LineString(p)
                whole = mine.covers(l)
                if whole:
                    parts = [l]
                elif not mine.intersects(l):
                    continue
                else:
                    parts = [q for q in shapely.get_parts(l.intersection(mine)) if q.geom_type == "LineString" and q.length > 0.5]
                for q in parts:
                    c, r = [[round(x, 2), round(z, 2)] for x, z in q.coords], {k: v for k, v in e.items() if k not in "abpld"}
                    a, b = (0, 1) if whole else (l.project(Point(c[0])) / l.length, l.project(Point(c[-1])) / l.length)  # a loop ends where it begins
                    # A junction is known by its number on the sheet, not by its place: ways are drawn up to some centimetres short of it. A cut makes a new one.
                    ends = [node((n, e[v]), *moved(s.world["nodes"][e[v]], *s.at)) if own_end else node(tuple(at), *at) for v, own_end, at in (("a", a <= 1e-4, c[0]), ("b", b >= 1 - 1e-4, c[-1]))]
                    if a > 1e-4 and inner.distance(Point(c[0])) > 0.1:
                        loose.append((ends[0], name, kind, e["k"], c[0]))
                    if b < 1 - 1e-4 and inner.distance(Point(c[-1])) > 0.1:
                        loose.append((ends[1], name, kind, e["k"], c[-1]))
                    r = {"a": ends[0], "b": ends[1], "p": c, **r}
                    if "d" in e:
                        r["d"] = deck[n, e["d"]]
                    if "l" in e:
                        r["l"] = lanes(e["l"], a, b)
                    out[kind].append(r)
    # Tie the ends on both sides of a seam together, nearest first.
    pairs = sorted((math.dist(a[4], b[4]), i, j) for i, a in enumerate(loose) for j, b in enumerate(loose[:i]) if a[1] != b[1] and a[2] == b[2] and math.dist(a[4], b[4]) < 6)
    tied, same = set(), {}
    for _, i, j in pairs:
        if i not in tied and j not in tied:
            tied |= {i, j}
            same[loose[i][0]] = loose[j][0]
    for kind in out:
        for e in out[kind]:
            for end, at in (("a", 0), ("b", -1)):
                if e[end] in same:
                    e[end] = same[e[end]]
                    e["p"][at] = list(nodes[e[end]])
    # A sheet leaves out ways that run over its edge. Where a deck leads on from a loose end, it is laid to the nearest end of a way on the other side.
    laid = 0
    for i, (n, name, kind, k, c) in enumerate(loose):
        d = next((j for j, b in enumerate(bridges) if b[2].buffer(1).covers(Point(c))), None)
        if i in tied or d is None or kind != "edges":
            continue
        deck_, mine = bridges[d][2].buffer(3), next(e for e in out[kind] if n in (e["a"], e["b"]))
        ends = {q for e in out[kind] for q in (e["a"], e["b"]) if not own[name].covers(Point(nodes[q])) and deck_.covers(LineString([c, nodes[q]]))}
        if ends:
            q = max(ends, key=lambda q: math.dist(nodes[q], c))
            out[kind].append({"a": n, "b": q, "p": [list(nodes[n]), list(nodes[q])], **{v: mine[v] for v in ("k", "w", "n") if v in mine}, "d": d})
            tied.add(i)
            laid += 1
    say("ways", len(out["edges"]), "drives", len(out["drives"]), "tied across seams", (len(tied) - laid) // 2, "laid over bridges", laid, "left loose", [(loose[i][1], loose[i][3], loose[i][4]) for i in range(len(loose)) if i not in tied][:12])
    used = sorted({e[k] for kind in out for e in out[kind] for k in "ab"})
    new = {k: i for i, k in enumerate(used)}
    for kind in out:
        for e in out[kind]:
            e["a"], e["b"] = new[e["a"]], new[e["b"]]
    # The game counts bridges sheet by sheet.
    order = sorted(range(len(bridges)), key=lambda i: bridges[i][0])
    for kind in out:
        for e in out[kind]:
            if "d" in e:
                e["d"] = order.index(e["d"])
    return [nodes[k] for k in used], out, [bridges[i] for i in order]


def write_block(things, g, beside):
    """A length and that many bytes of JSON: the things, `parts` and `far` (class, points, corners, offset, wide numbers, level of each surface, exact and as seen from afar), and how many rough squares and walls there are. Then, each on a multiple of four bytes:
    surface (200 x 200 bytes), heights (51 x 51 numbers of 16 bits, a five-hundredth of a metre from -5), rough squares (their numbers in the block, then 25 heights each in cm above the coarse grid),
    walls (number of the square metre, two places on its border, four heights in cm above the coarse grid), exact shapes, shapes for afar."""
    surface, nodes, rough, off, base, cuts, (rows, blob), (far, small) = g
    # The squares of the eight blocks around count too: `beside` is where they are not rough.
    which = np.nonzero(rough.ravel())[0].astype("<u2")
    k = TILE // GRID
    # A square that is not rough has straight sides, and its neighbours must keep to them.
    keep = np.zeros((TILE + 1, TILE + 1), bool)
    for j, i in np.argwhere(beside):
        a, b = (j - 1) * GRID, (i - 1) * GRID
        keep[max(0, a):a + GRID + 1, max(0, b):b + GRID + 1] = True
    off = np.where(keep, 0, off)
    off[::GRID, ::GRID] = 0
    cm = np.round(off * 100).clip(-32767, 32767).astype("<i2")
    fine = np.stack([cm[q // k * GRID:q // k * GRID + 5, q % k * GRID:q % k * GRID + 5] for q in which]) if len(which) else np.zeros((0, 5, 5), "<i2")
    cells = np.array(sorted(cuts), "<u2")
    lines = np.array([cuts[int(c)][0] for c in cells], "<u2").reshape(-1, 2)
    other = np.array([[cuts[int(c)][1][n] - base[c // TILE + b, c % TILE + a] for n, (a, b) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])] for c in cells]).reshape(-1, 4)
    head = json.dumps({**things, "parts": rows, "far": far, "rough": len(which), "walls": len(cells), "bytes": len(blob)}, separators=(",", ":"), ensure_ascii=False, default=float).encode()
    out = bytearray(struct.pack("<I", len(head)) + head)
    for a in (surface, nodes, which, fine, cells, lines, np.round(other * 100).astype("<i2"), blob, small):
        out += b"\0" * (-len(out) % 4)
        out += a if isinstance(a, bytes) else a.tobytes()
    return bytes(out)


def main():
    t0 = time.time()

    def say(*a):
        print(f"{time.time() - t0:6.1f}", *a, flush=True)

    at, seams = places()
    sheets = {k: Sheet(k, at[k]) for k in FOLDERS}
    own, square = regions(at, {k: s.half for k, s in sheets.items()}, seams)
    for k, s in sheets.items():
        s.square = square[k]
    # The draft of Espoo lies round the finished sheets: a file of its own for each block, but for those at their edge.
    if (draft_join.DRAFT / "city.pkl").exists() and not os.environ.get("NO_DRAFT"):
        draft_join.fresh(at, say)
    city = draft_join.City(at, say) if (draft_join.DRAFT / "city.pkl").exists() and not os.environ.get("NO_DRAFT") else None
    if city:
        own = city.leave(own)
    around = {**sheets, city.name: city.light()} if city else sheets
    ground = {**own, city.name: city.region} if city else own
    say("sheets", {k: round(own[k].area / 1e6, 2) for k in own}, "square km")
    nodes, ways, bridges = network(sheets, own, say)
    if city:
        city.join(nodes, ways, bridges, len(sheets), say)
    blocks, lost, few = {}, 0, {k: {} for k in sheets}
    for name, s in sheets.items():
        shapely.prepare(own[name])
        for kind in POINTS + RINGS + SHAPES + FEW:
            of = {}  # parts of one building share floors and looks, so they stay together: where the largest is
            if kind == "buildings":
                for o in sorted((o for o in s.world[kind] if "g" in o), key=lambda o: Polygon(o["p"]).area):
                    of[o["g"]] = place(kind, o)
            all_ = s.world.get(kind) or []
            if city and kind in ("barriers", "drops", "block"):
                away = shapely.transform(city.region, lambda c, a=s.at: c - np.array(a)).intersection(box(-s.half, -s.half, s.half, s.half))
                shapely.prepare(away)
                all_ = [q for o in all_ for q in cut_off(o, away)]
            for o in all_:
                x, z = of[o["g"]] if kind == "buildings" and "g" in o else place(kind, o)
                if not shapely.intersects_xy(own[name], x + s.at[0], z + s.at[1]):
                    lost += 1
                elif kind in FEW:
                    few[name].setdefault(kind, []).append(o)
                else:
                    blocks.setdefault((name, math.floor(x / TILE) * TILE, math.floor(z / TILE) * TILE), {}).setdefault(kind, []).append(o)
        few[name].update({k: s.world[k] for k in WHOLE if s.world.get(k)})
    say("things on", len(blocks), "blocks; left to the sheet next door", lost)
    shore = [p for p in shapely.get_parts(unary_union([land_within([line(r, *s.at) for r in s.world["shore"] if len(r) > 3]).intersection(own[k]).buffer(0.02, join_style="mitre") for k, s in sheets.items()] + ([city.ground().buffer(0.02, join_style="mitre")] if city else [])).buffer(-0.02, join_style="mitre")) if p.geom_type == "Polygon" and p.area > 1]
    rings = [[[round(x, 2), round(z, 2)] for x, z in r.coords] for p in shore for r in (p.exterior, *p.interiors)]
    seen, names = set(), []
    for k, s in sheets.items():
        for p in s.world["places"]:
            x, z = round(p["x"] + s.at[0], 1), round(p["z"] + s.at[1], 1)
            key = p["n"], round(x / 400), round(z / 400)
            if shapely.intersects_xy(own[k], x, z) and key not in seen:
                seen.add(key)
                names.append({"n": p["n"], "x": x, "z": z, "k": p["k"]})
    for p in city.places if city else ():
        x, z = round(p["x"] + city.at[0], 1), round(p["z"] + city.at[1], 1)
        key = p["n"], round(x / 400), round(z / 400)
        if shapely.intersects_xy(city.region, x, z) and key not in seen:
            seen.add(key)
            names.append({"n": p["n"], "x": x, "z": z, "k": p["k"]})
    jobs = [(k, x, z) for k, s in sheets.items() for x in range(-s.half, s.half, TILE) for z in range(-s.half, s.half, TILE) if own[k].intersection(box(x + s.at[0], z + s.at[1], x + s.at[0] + TILE, z + s.at[1] + TILE)).area > 1]
    folder, stamp, total, most = OUT / "blocks.new", hashlib.sha256(), 0, 0
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    # A long fence may have its middle over water: then it goes to a block with ground that it reaches.
    solid = {k: s.surface for k, s in sheets.items()}

    def dry(name, x, z):
        h = sheets[name].half
        return (solid[name][max(0, z + h):z + h + TILE, max(0, x + h):x + h + TILE] != WATER).any()

    for key in [k for k in blocks if not dry(*k)]:
        for kind in ("barriers", "drops", "block", "steps"):
            for o in list(blocks[key].get(kind, [])):
                for q in (o["p"] if isinstance(o, dict) else o):
                    to = key[0], math.floor(q[0] / TILE) * TILE, math.floor(q[1] / TILE) * TILE
                    if to != key and dry(*to) and shapely.intersects_xy(own[key[0]], q[0] + at[key[0]][0], q[1] + at[key[0]][1]):
                        blocks[key][kind].remove(o)
                        blocks.setdefault(to, {}).setdefault(kind, []).append(o)
                        break
    # On open water stand lamps on bridges and piers. What else a sheet has there lies where it has data but no ground.
    kept, standing = set(), {"lamps", "barriers", "benches", "bins"}
    for name, x, z in jobs:
        here = box(x + at[name][0], z + at[name][1], x + at[name][0] + TILE, z + at[name][1] + TILE)
        if "piers" in blocks.get((name, x, z), {}) or any(r.distance(here) < 1 for _, _, r in bridges):
            kept.add((name, x, z))
    made, flat = {}, np.ones((TILE // GRID, TILE // GRID), bool)
    with ProcessPoolExecutor(6, initializer=start, initargs=(around, ground, square, kept)) as pool:
        for job, g in zip(jobs, pool.map(ground_of, jobs)):
            things = blocks.pop(job, {})
            if g is None:
                continue
            if (g[0] == WATER).all():
                things = {k: v for k, v in things.items() if k == "piers" or k in standing}
            made[job] = things, g
            if len(made) % 100 == 0:
                say(len(made), "blocks")

    def finish(job):
        around = np.block([[~made[q][1][2] if (q := (job[0], job[1] + i * TILE, job[2] + j * TILE)) in made else ~flat for i in (-1, 0, 1)] for j in (-1, 0, 1)])
        n = TILE // GRID
        b = write_block(*made[job], around[n - 1:2 * n + 1, n - 1:2 * n + 1])
        packed = gzip.compress(b, 9, mtime=0)
        (folder / f"{job[0]}_{job[1]}_{job[2]}.bin.gz").write_bytes(packed)
        return hashlib.sha256(b).digest(), len(packed)

    with ThreadPoolExecutor(6) as pool:  # gzip lets the others run meanwhile
        for digest, size in pool.map(finish, made):
            stamp.update(digest)
            total, most = total + size, max(most, size)
    if city:
        start(around, ground, square, kept)
        city.cut(heights_of, coarse, clip, group, oriented, write_block)
        rough = 0
        for (x, z), packed in sorted(city.files.items()):
            (folder / f"{city.name}_{x}_{z}.bin.gz").write_bytes(packed)
            stamp.update(hashlib.sha256(packed).digest())
            rough += len(packed)
        say("draft: blocks", len(city.files), "kB", rough // 1024, "each kB", round(rough / 1024 / len(city.files), 1), "largest", max(map(len, city.files.values())) // 1024)
    if blocks:
        say("LOST: things outside all blocks", {k: {q: len(v) for q, v in t.items()} for k, t in blocks.items()})
    world = {"tile": TILE, "grid": GRID, "rules": min(s.world.get("rules", 0) for s in sheets.values()), "stamp": stamp.hexdigest()[:10], "nodes": nodes, **ways, "places": names, "shore": rings,
             # Those who ride keep clear of parked cars and of tracks, and plan further ahead than the blocks that are here.
             "cars": [[round(c[0] + s.at[0], 2), round(c[1] + s.at[1], 2), *c[2:]] for k, s in sheets.items() for c in s.world["cars"] if shapely.intersects_xy(own[k], c[0] + s.at[0], c[1] + s.at[1])],
             "rails": [{"p": line(t["p"], *s.at), **{v: q for v, q in t.items() if v != "p"}} for k, s in sheets.items() for t in few[k].get("rails", [])],
             "sheets": [{"area": k, "at": [int(v) for v in s.at], "half": s.half, "blocks": [list(j[1:]) for j in made if j[0] == k], "bridges": [b for i, b, _ in bridges if i == n], **few[k]} for n, (k, s) in enumerate(sheets.items())]
             + ([{"area": city.name, "at": list(city.at), "half": city.half, "blocks": [list(k) for k in sorted(city.files)], "bridges": [b for i, b, _ in bridges if i == len(sheets)], "ponds": city.ponds()}] if city else [])}
    old = OUT / "blocks"
    shutil.rmtree(old, ignore_errors=True)
    folder.rename(old)
    sizes = ways_file.write(OUT, world)
    say("blocks", len(made), "kB", total // 1024, "largest", most // 1024, *(f"{k} kB {v // 1024}" for k, v in sizes.items()))


if __name__ == "__main__":
    main()
