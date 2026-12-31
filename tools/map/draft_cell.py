"""One cell of the draft of Espoo (draft.py): from ground, ways, houses and woods of 2 km to the files of its blocks."""
import gzip
import resource
import sys
from collections import defaultdict

import numpy as np
import shapely
from shapely import contains_xy, prepare
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import draft_ground as ground
import draft_osm
import draft_things as things
from draft_area import CELL, GRID, RAW, TILE, border

WATER_ = draft_osm.WATER


def coarse(h):
    """A grid of 4 m filled in every metre, along the same triangles as the game's."""
    n = (h.shape[0] - 1) * GRID + 1
    z, x = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
    j, i = np.minimum(z // GRID, h.shape[0] - 2), np.minimum(x // GRID, h.shape[0] - 2)
    u, v = (x - i * GRID) / GRID, (z - j * GRID) / GRID
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(u > v, a + u * (b - a) + v * (d - b), a + v * (c - a) + u * (d - c))


def cell(job):
    """The blocks of one cell. Returns for each what merge.py's `write_block` takes, and the file it makes."""
    from merge import group, oriented, write_block  # which knows the form of a block's file
    x0, z0, here, own = job
    if not (RAW / "cover").is_dir():
        raise SystemExit(f"The downloads for the draft are not in {RAW}: connect that disk or set MAP_STORE, or fetch them again with draft_fetch.py.")
    E, W = ground.EDGE, ground.WIDE
    wide = box(x0 - E, z0 - E, x0 + CELL + E, z0 + CELL + E)
    H = ground.survey(x0, z0)
    H = np.where(np.isfinite(H), H, 0).astype(np.float32)
    c = ground.cover(x0, z0)
    n = W + 1
    laid, over = ground.strips(here["edges"], here["drawn"], wide)
    # What is only drawn lies below the ways proper: `strips` has it in the same order of classes.
    px, pz = np.meshgrid(x0 - E + np.arange(n), z0 - E + np.arange(n))
    kinds = ground.grown(c, x0, z0, here["soft"])
    H = ground.even(H, ground.paved(kinds, here["drawn"], x0, z0))
    apart = ground.lay(H, here["edges"], x0, z0, here["ends"]) if here["edges"] else np.full((n, n), 99, np.float32)
    ground.dig(H, here["edges"], x0, z0, apart)
    lakes = [(g, y) for g, y, _ in here["lakes"]]
    sea = here["sea"]
    before = H.copy()
    H = ground.wet(H.astype(np.float64), lakes, sea, x0, z0, apart < 0.6)
    H = np.where(apart < 0.6, before, H)
    nodes = np.round((H[::GRID, ::GRID] + 5) * 500).clip(0, 65535).astype(np.uint16)
    base = coarse(nodes / 500 - 5)
    off = H - base
    shore = np.zeros((n, n), bool)
    if lakes:
        rim = unary_union([g.boundary for g, _ in lakes]).buffer(2.5, quad_segs=1)
        prepare(rim)
        shore = contains_xy(rim, px, pz)
    # Every metre counts on ways and beside them; further off only where the coarse grid would miss a bank.
    bad = np.abs(off) > np.where(apart < 0.6, 0.02, np.where(apart < 8, 0.06, np.where(shore, 0.1, 0.25)))
    k = W // GRID
    rough = np.zeros((k, k), bool)
    for a in range(GRID + 1):
        for b in range(GRID + 1):
            rough |= bad[a:a + W - GRID + 1:GRID, b:b + W - GRID + 1:GRID]
    # The ground as the game has it: what blocks at the edge of finished sheets flow from.
    drawn = np.where(np.kron(rough, np.ones((GRID, GRID), bool)), H[:-1, :-1], base[:-1, :-1])
    drawn = np.pad(drawn, ((0, 1), (0, 1)), mode="edge").astype(np.float32)
    drawn[::GRID, ::GRID] = nodes / 500 - 5
    kinds = ground.banks(kinds, drawn)
    # Where trunks may stand: not on what is laid, nor in water or houses.
    free = apart[:-1, :-1] > 1.6
    solid = np.zeros((W, W), bool)
    qx, qz = px[:-1, :-1] + 0.5, pz[:-1, :-1] + 0.5
    for *_, b in here["houses"]:
        p = Polygon(b["p"], b.get("i", []))
        wall = p.buffer(2.0, quad_segs=1)
        a0, b0, a1, b1 = (int(v) for v in (wall.bounds[0] - x0 + E, wall.bounds[1] - z0 + E, wall.bounds[2] - x0 + E + 1, wall.bounds[3] - z0 + E + 1))
        cut = np.s_[max(0, b0):max(0, b1), max(0, a0):max(0, a1)]
        if qx[cut].size:
            solid[cut] |= contains_xy(p, qx[cut], qz[cut])
            free[cut] &= ~contains_xy(wall, qx[cut], qz[cut])
    if not over.is_empty:
        bare = over.buffer(0.7, quad_segs=1)
        for p in shapely.get_parts(shapely.get_parts(bare)):
            a0, b0, a1, b1 = (int(v) for v in (p.bounds[0] - x0 + E, p.bounds[1] - z0 + E, p.bounds[2] - x0 + E + 1, p.bounds[3] - z0 + E + 1))
            cut = np.s_[max(0, b0):max(0, b1), max(0, a0):max(0, a1)]
            if qx[cut].size:
                prepare(p)
                free[cut] &= ~contains_xy(p, qx[cut], qz[cut])
    for g in [g.buffer(1) for g, _ in lakes] + ([sea] if not sea.is_empty else []):
        prepare(g)
        free &= ~contains_xy(g, qx, qz)
    stand = defaultdict(list)
    for t in things.trees(c, x0, z0, E, free):
        stand[int((t[0] - x0) // TILE), int((t[1] - z0) // TILE)].append(t)
    built = defaultdict(list)
    for x, z, b in here["houses"]:
        built[int((x - x0) // TILE), int((z - z0) // TILE)].append(b)
    area = border()
    out = {}
    decks = [Polygon(b["o"]) for b in here["decks"]]
    for j in range(CELL // TILE):
        for i in range(CELL // TILE):
            bx, bz = x0 + i * TILE, z0 + j * TILE
            square = box(bx, bz, bx + TILE, bz + TILE)
            if not area.intersects(square):
                continue
            u, v = E + i * TILE, E + j * TILE
            wet = sea.intersection(square).area / TILE ** 2 if not sea.is_empty else 0
            if wet > 0.9999 and not any(d.distance(square) < 1 for d in decks):
                continue
            tris, grid = ground.surfaces(kinds[v // 2:(v + TILE) // 2, u // 2:(u + TILE) // 2], laid, over, ([g for g, _ in lakes], [sea] if not sea.is_empty else []), bx, bz)
            s = solid[v:v + TILE, u:u + TILE]
            grid[s & (grid != WATER_)] |= draft_osm.SOLID
            rows, blob = [], bytearray()
            for cls in sorted(tris):
                t = oriented(tris[cls])
                if len(t):
                    rows.append(group(cls, 0, t, bx, bz, blob))
            a, b = u // GRID, v // GRID
            K = TILE // GRID
            r = rough[b:b + K, a:a + K]
            beside = ~rough[b - 1:b + K + 1, a - 1:a + K + 1]
            g = (grid, nodes[b:b + K + 1, a:a + K + 1].astype("<u2"), r, off[v:v + TILE + 1, u:u + TILE + 1], base[v:v + TILE + 1, u:u + TILE + 1], {}, (rows, bytes(blob)), ([], b""))
            on = {"loose": 1, "flush": [[[bx - 20, bz - 20], [bx + TILE + 20, bz - 20], [bx + TILE + 20, bz + TILE + 20], [bx - 20, bz + TILE + 20]]]}
            if stand[i, j]:
                on["trees"] = stand[i, j]
            if built[i, j]:
                on["buildings"] = built[i, j]
            packed = gzip.compress(write_block(on, g, beside), 9, mtime=0)
            known = own.get((bx, bz))
            out[bx, bz] = packed, (on, g, beside, tris, drawn[v - 24:v + TILE + 25, u - 24:u + TILE + 25].copy()) if known else None
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (2 ** 30 if sys.platform == "darwin" else 2 ** 20)
    return x0, z0, out, peak
