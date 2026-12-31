"""Checks the draft of Espoo as the game reads it: its blocks and network in WORLD_OUT, against what draft.py meant.

    WORLD_OUT=folder uv run tools/map/draft_check.py

heights.py compares with what others measured; this one looks for faults of our own making: slopes, steps along ways and where they meet, ways under water, decks too low over what runs below, blocks that grew too large.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj"]
# ///
import gzip
import json
import os
import pickle
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree

import draft
from draft_area import TILE, WORK

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(os.environ.get("WORLD_OUT", ROOT / "public/world"))
KINDS = ["secondary", "tertiary", "residential", "unclassified", "living_street", "service", "pedestrian", "cycleway", "footway", "path", "track"]


def block(raw):
    """Heights of every metre as the game rides on them, and the kinds of ground, of one block; and its JSON."""
    b = gzip.decompress(raw)
    n, = struct.unpack("<I", b[:4])
    head, at = json.loads(b[4:4 + n]), 4 + n
    def take(kind, count):
        nonlocal at
        at += -at % 4
        a = np.frombuffer(b, kind, count, at)
        at += a.nbytes
        return a
    surface = take("u1", TILE * TILE).reshape(TILE, TILE)
    nodes = take("<u2", 51 * 51).reshape(51, 51) / 500 - 5
    which, fine = take("<u2", head["rough"]), take("<i2", head["rough"] * 25).reshape(-1, 5, 5)
    z, x = np.meshgrid(np.arange(TILE + 1), np.arange(TILE + 1), indexing="ij")
    j, i = np.minimum(z // 4, 49), np.minimum(x // 4, 49)
    u, v = (x - i * 4) / 4, (z - j * 4) / 4
    p, q, r, s = nodes[j, i], nodes[j, i + 1], nodes[j + 1, i], nodes[j + 1, i + 1]
    h = np.where(u > v, p + u * (q - p) + v * (s - q), p + v * (r - p) + u * (s - r))
    more = np.zeros_like(h)
    for k, f in zip(which.tolist(), fine):
        a, c = k // 50 * 4, k % 50 * 4
        more[a:a + 5, c:c + 5] = f / 100
    return head, h + more, surface


def between(h, x, z):
    """Heights at places in a grid of metres, along the triangles."""
    i, j = np.minimum(x.astype(int), TILE - 1), np.minimum(z.astype(int), TILE - 1)
    u, v = x - i, z - j
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(u > v, a + u * (b - a) + v * (d - b), a + v * (c - a) + u * (d - c))


def main():
    d = pickle.loads((WORK / "draft" / "city.pkl").read_bytes())
    edges = [e for e in d["edges"] if e["k"] != "rail"]
    many = np.array([len(e["s"]) for e in edges])
    of = np.repeat(np.arange(len(edges)), many)
    xy, y, s = (np.concatenate([e[k] for e in edges]) for k in ("xy", "y", "s"))
    up, down = (np.array([bool(e[k]) for e in edges]) for k in ("up", "down"))
    files = {tuple(map(int, f.name[:-7].split("_")[1:])): f for f in OUT.glob("blocks/espoo_*.bin.gz")}
    sizes = np.array([f.stat().st_size for f in files.values()]) / 1000
    print("blocks", len(files), "MB", round(sizes.sum() / 1000, 1), "kB each", round(sizes.mean(), 1), "95 %", round(np.percentile(sizes, 95), 1), "largest", round(sizes.max(), 1), "over 60 kB", int((sizes > 60).sum()))
    # The ground under every sample of every way.
    key = np.floor(xy / TILE).astype(int) * TILE
    order = np.lexsort((key[:, 1], key[:, 0]))
    cut = np.flatnonzero(np.any(np.diff(key[order], axis=0), 1)) + 1
    ground, wet = np.full(len(xy), np.nan), np.zeros(len(xy), bool)
    rims, worst = {}, 0.0
    cliffs = STRtree([e["line"].buffer(12) for e in d["edges"] if e["up"] or e["down"]])
    paving, steep, mounds = 0, 0, []
    where, taken = {}, draft.finished()  # of blocks at the edge only the part outside finished sheets is the draft's
    beyond = shapely.contains_xy(taken.buffer(14), *xy.T)
    for part in np.split(order, cut):
        where[tuple(key[part[0]].tolist())] = part
    for k, f in sorted(files.items()):
        _, h, surface = block(f.read_bytes())
        for side, line in (((k[0], k[1], 0), h[0]), ((k[0], k[1], 1), h[:, 0]), ((k[0], k[1] + TILE, 0), h[-1]), ((k[0] + TILE, k[1], 1), h[:, -1])):
            if side in rims:
                x, z, across = side
                on = shapely.contains_xy(taken.buffer(1), x + (0 if across else 1) * np.arange(TILE + 1), z + across * np.arange(TILE + 1))
                worst = max(worst, float(np.abs(rims.pop(side) - line)[~on].max(initial=0)))
            else:
                rims[side] = line.copy()
        # Paving is no hillside, but for the edges of decks and cuttings.
        flat = np.isin(surface & 127, (1, 3, 4, 13))
        gz, gx = (h[1:, :-1] - h[:-1, :-1]), (h[:-1, 1:] - h[:-1, :-1])
        m = flat & (np.hypot(gx, gz) > 0.2) & (surface < 128)
        paving += int(flat.sum())
        if m.any():
            j, i = np.nonzero(m)
            at = np.column_stack([i + k[0] + 0.5, j + k[1] + 0.5])
            at = np.delete(at, np.unique(cliffs.query(shapely.points(at), predicate="intersects")[0]), 0)
            steep += len(at)
            mounds.append((len(at), k))
        part = where.get(k)
        if part is not None:
            x, z = (xy[part] - k).T
            ground[part] = between(h, x, z)
            wet[part] = surface[np.minimum(z.astype(int), TILE - 1), np.minimum(x.astype(int), TILE - 1)] == 255
    print("paved square metres", paving, "steeper than 20 %, away from decks and cuttings", steep, "most in blocks", sorted(mounds, reverse=True)[:6])
    print("largest step between blocks, m", round(worst, 3))
    plain = ~(up | down)[of] & np.isfinite(ground) & ~beyond
    off = np.abs(ground - y)[plain]
    print("ground as drawn against the way's own height, m: half / 95 / 99 / 99.9 % / most", *np.round(np.percentile(off, [50, 95, 99, 99.9, 100]), 3))
    i = np.flatnonzero(plain)[np.argsort(-off)[:3000]]
    seen = []
    for k in i:
        if all(np.hypot(*(xy[k] - q)) > 60 for q, *_ in seen):
            seen.append((xy[k], round(float(ground[k] - y[k]), 2), edges[of[k]]["k"]))
        if len(seen) == 12:
            break
    print("  furthest off:", [(np.round(p).astype(int).tolist(), v, k) for p, v, k in seen])
    i = np.flatnonzero(wet & plain)
    lots = defaultdict(int)
    for k in i:
        lots[of[k]] += 1
    print("samples under water, not on a bridge", len(i), [(edges[e]["k"], np.round(edges[e]["xy"][len(edges[e]["xy"]) // 2]).astype(int).tolist(), n) for e, n in sorted(lots.items(), key=lambda q: -q[1])[:12]])
    # Slopes, of the ground where the way is on it and of the way itself on bridges.
    ride = np.where(plain, ground, y)
    inside = np.flatnonzero(of[1:] == of[:-1])
    step = s[inside + 1] - s[inside]
    slope = np.abs(ride[inside + 1] - ride[inside]) / np.maximum(step, 0.05) * 100
    kind = np.array([e["k"] for e in edges])[of[inside]]
    print("slope as ridden, %: kind, km, half / 95 / 99 / 99.9 % / most, km over 12 %")
    for k in KINDS:
        m = (kind == k) & (step > 0.5)
        if m.any():
            print(f"  {k:14}{step[m].sum() / 1000:8.1f} ", *np.round(np.percentile(slope[m], [50, 95, 99, 99.9, 100]), 1), " ", round(step[m & (slope > 12)].sum() / 1000, 2))
    hard = np.isin(kind, KINDS[:8]) & (step > 0.5)
    i = np.flatnonzero(hard)[np.argsort(-slope[hard])[:4000]]
    seen = []
    for k in i:
        p = xy[inside[k]]
        if all(np.hypot(*(p - q)) > 80 for q, *_ in seen):
            seen.append((p, round(float(slope[k])), kind[k]))
        if len(seen) == 20:
            break
    print("  steepest that are no paths:", [(np.round(p).astype(int).tolist(), v, k) for p, v, k in seen])
    # Bends: what a rider feels as a bump.
    j = inside[:-1][(np.diff(inside) == 1)]
    a, b = (ride[j + 1] - ride[j]) / np.maximum(s[j + 1] - s[j], 0.5), (ride[j + 2] - ride[j + 1]) / np.maximum(s[j + 2] - s[j + 1], 0.5)
    bend = np.abs(b - a) * 100
    m = np.isin(np.array([e["k"] for e in edges])[of[j]], KINDS[:8])
    print("change of slope from sample to sample, points of %: half / 95 / 99 / 99.9 %", *np.round(np.percentile(bend[m], [50, 95, 99, 99.9]), 1))
    # Where ways meet, all must be at one height.
    ends = defaultdict(list)
    first = np.r_[0, np.cumsum(many)]
    for n, e in enumerate(edges):
        ends[e["a"]].append(first[n])
        ends[e["b"]].append(first[n + 1] - 1)
    gap = [(float(np.ptp(y[v])), v[0]) for v in ends.values() if len(v) > 1]
    print("ways that meet at different heights, over 1 cm:", sum(g > 0.01 for g, _ in gap), "of", len(gap))
    # Who is on a bridge must be within its outline, or falls through.
    from shapely.geometry import Polygon
    decks, lost = [Polygon(b["o"]) for b in d["decks"]], []
    for e in edges:
        if e["up"]:
            out = ~shapely.contains_xy(decks[e["d"]].buffer(0.01), e["xy"]) if "d" in e else np.ones(len(e["s"]), bool)
            if out.any():
                lost.append((e["k"], np.round(e["xy"][out][0]).astype(int).tolist(), int(out.sum())))
    print("ways that stick out of their bridge", len(lost), lost[:10])
    # What passes below a deck.
    lines = [e["line"] for e in edges]
    a, b = STRtree(lines).query([lines[n] for n in np.flatnonzero(up)], predicate="crosses")
    low = []
    for n, m in zip(np.flatnonzero(up)[a], b):
        e, o = edges[n], edges[m]
        if up[m] or {e["a"], e["b"]} & {o["a"], o["b"]}:
            continue
        for p in shapely.get_parts(e["line"].intersection(o["line"])):
            if p.geom_type == "Point":
                low.append((float(np.interp(e["line"].project(p), e["s"], e["y"]) - np.interp(o["line"].project(p), o["s"], o["y"])), [round(p.x), round(p.y)], e["k"], o["k"]))
    v = np.array([q[0] for q in low])
    print("ways below decks", len(v), "room, m: least / 5 % / half", *np.round([v.min(), *np.percentile(v, [5, 50])], 2), "under 2.2 m", int((v < 2.2).sum()), sorted(low)[:15])


if __name__ == "__main__":
    main()
