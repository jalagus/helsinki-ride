"""Corrects the national ground of the draft of Espoo where the city has measured something else since: new streets, new quarters.

The national model is older than many streets. The city's points (base map, CC BY 4.0) are fetched by `heights.py --fetch` and read by its `measured()`. Both are in N2000.
Only a group of points that agree with each other bends the ground, as a smooth surface of the differences that fades out within FAR metres. What lies on bridges says nothing about the ground.
Two tenths are left out on purpose: every tenth point (index % 10 == 0 in the order of `measured()`), which heights.py judges the draft by, and every tenth line (key % 10 == 0), since the neighbours of a single
point on a line give its height away. Only the lines tell how good this is where nobody has measured.

    uv run tools/map/draft_measured.py      # says how well it does at the points held back
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj", "tifffile", "imagecodecs"]
# ///
import os
import re

import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import Delaunay, cKDTree

import national
from draft_area import WORK

KEPT = WORK / "draft" / "measured"
KM, STEP, FAR = 1000, 2, 30.0  # metres of a tile, of its grid, and how far from a point the ground still follows it
NEAR, LEAST = 15.0, 4  # who counts as a neighbour, and how many must agree
CLOSE = 12.0  # as below, for gaps so narrow that the ground is taken to run straight from point to point, as a street does from kerb to kerb
DUG, WIDE = 1.5, 75.0  # a place dug out or filled in: how far off, and how wide a gap between points may be (radius of the circle through three of them)
RIM = 50 + 2 * int(WIDE)  # what lies this far round a tile has a say in it
WRONG = 0.25  # metres off before anything is changed; from 0.6 of it on the change grows in
BRIDGE, ROOF = 3, 9
USED, POINT, LINE = 0, 1, 2  # what a point is for: the ground, or one of the two checks


def prepare():
    """Every point with how far the national model is off there, a file for each km. Before any process asks for tiles."""
    if (KEPT / "ready").exists():
        return
    import heights
    if not any(heights.CACHE.glob("*_*.npz")):
        raise SystemExit(f"No measured heights in {heights.CACHE}: run `uv run tools/map/heights.py --fetch` first.")
    a = heights.measured()  # x, z in the world's metres, height, year, layer, code, line
    e, n = a[:, 0] + heights.E0, heights.N0 - a[:, 1]
    use = np.where(np.arange(len(a)) % 10 == 0, POINT, np.where(a[:, 6] % 10 == 0, LINE, USED))
    d = a[:, 2] - national.at(e, n)
    KEPT.mkdir(parents=True, exist_ok=True)
    d[np.abs(d) > 60] = np.nan  # a typing error: even the landfill has grown by 30 m only
    # A garden on a roof or a yard on top of a garage is measured too, but it is a house that stands there, not a hill.
    import draft_osm
    from draft_things import outlines
    q = np.flatnonzero(d > 2.5)
    houses = shapely.STRtree(outlines(draft_osm.Map()))
    x, y = a[q, 0] + 9600, a[q, 1] + 8400  # the metres of the draft
    roof = np.zeros(len(a), bool)
    roof[q[np.unique(houses.query(shapely.points(x, y), predicate="dwithin", distance=1.5)[0])]] = True
    print("points of the city", len(a), "on or at a house and far off the ground", int(roof.sum()))
    layer = np.where(roof, ROOF, a[:, 4])
    rows = np.column_stack([e, n, d, layer, use, a[:, 2]])
    km = np.floor(rows[:, :2] / KM).astype(int)
    order = np.lexsort((km[:, 1], km[:, 0]))
    rows, km = rows[order], km[order]
    for part in np.split(np.arange(len(rows)), np.flatnonzero(np.any(np.diff(km, axis=0), 1)) + 1):
        np.save(KEPT / f"p_{km[part[0], 0] * KM}_{km[part[0], 1] * KM}.npy", rows[part])
    (KEPT / "ready").write_text(str(len(rows)))


def around(e, n):
    """Points on the ground of a km and its surroundings: place, difference, what for, height."""
    files = [KEPT / f"p_{e + i * KM}_{n + j * KM}.npy" for i in (-1, 0, 1) for j in (-1, 0, 1)]
    p = np.concatenate([np.zeros((0, 6)), *(np.load(f) for f in files if f.exists())])
    p = p[(p[:, 0] > e - RIM) & (p[:, 0] < e + KM + RIM) & (p[:, 1] > n - RIM) & (p[:, 1] < n + KM + RIM) & (p[:, 3] != ROOF)]
    d, deck = p[:, 2], p[:, 3] == BRIDGE
    ok = np.isfinite(d) & ~deck
    if deck.any():  # streets run over bridges too: near one only what lies on the ground counts
        ok &= (cKDTree(p[deck, :2]).query(p[:, :2])[0] > 15) | (np.abs(d) < WRONG)
    return p[ok, :2], d[ok], p[ok, 4], p[ok, 5]


def everything():
    """East, north, height of all points that may be used, and whether each is on the edge of a bridge."""
    p = np.concatenate([np.load(f) for f in sorted(KEPT.glob("p_*.npy"))])
    p = p[(p[:, 4] == USED) & np.isfinite(p[:, 2]) & (p[:, 3] != ROOF)]
    return p[:, [0, 1, 5]], p[:, 3] == BRIDGE


def shared(v):
    """Of each row of heights (some missing) the level that most of them share, and how many do."""
    near = np.abs(v[:, :, None] - v[:, None, :]) < 0.15
    many = near.sum(2)
    best = many.argmax(1)
    row = np.arange(len(v))
    mine = np.where(near[row, best], v, np.nan)
    has = many[row, best] > 0
    out = np.full(len(v), np.nan)
    out[has] = np.nanmedian(mine[has], 1)
    return out, many[row, best]


def groups(p, d, h):
    """The points that bend the ground, and by how much. One that its neighbours contradict is a mistake, or lies on a wall."""
    k = min(9, len(p))
    far, at = cKDTree(p).query(p, k=k, distance_upper_bound=NEAR)
    far, at = far.reshape(len(p), -1), at.reshape(len(p), -1)
    v = np.where(np.isfinite(far), np.r_[d, np.nan][np.minimum(at, len(d))], np.nan)
    middle = np.nanmedian(v, 1)
    # Where a hillside was made level the differences go from plus to minus, but the heights agree.
    level = np.abs(h - np.nanmedian(np.where(np.isfinite(far), np.r_[h, np.nan][np.minimum(at, len(h))], np.nan), 1)) < 0.3
    many = np.isfinite(far).sum(1) > LEAST
    agree = np.abs(d - middle) < 0.3 + 0.25 * np.abs(middle)
    good = many & (agree | level) | (np.abs(d) < WRONG)
    middle = np.where(agree, middle, d)
    # On a heap or in a pit the points lie further apart and on slopes: there it is enough that three others say the same, and that one could walk from each to this one.
    big = np.flatnonzero((np.abs(d) > DUG) & ~(good & many))
    if len(big) and len(p) > 13:
        wide, by = cKDTree(p).query(p[big], k=13, distance_upper_bound=40)
        by = np.minimum(by, len(p) - 1)
        alike = np.isfinite(wide) & (np.sign(d[by]) == np.sign(d[big])[:, None]) & (np.abs(d[by]) > DUG / 2) & (np.abs(h[by] - h[big][:, None]) < 0.3 + 0.35 * np.where(np.isfinite(wide), wide, 0))
        big = big[alike.sum(1) > LEAST - 1]  # it is among them itself
        good[big], many[big], middle[big] = True, True, d[big]
    # Little differences are the noise of both and stay out; the change grows in, so that no step is left where it begins.
    t = np.where(many, np.clip((np.abs(middle) - 0.6 * WRONG) / (0.8 * WRONG), 0, 1), 0)
    return p[good], (d * t * t * (3 - 2 * t))[good]


def between(p, d):
    """Where all around has been dug out or filled in, the ground between the points has been too: more points there, on the plane through the three round each place. Else the old hill would stand on in the middle of the new yard.

    Only triangles that points further away than a tile's rim can have no part in, so that two tiles agree."""
    if (np.abs(d) > WRONG).sum() < 6:
        return np.zeros((0, 2)), np.zeros(0)
    _, one = np.unique(np.round(p * 2), axis=0, return_index=True)
    p, d = p[one], d[one]
    zero = p.min(0)
    net = Delaunay(p - zero)
    a, b, c = (p[net.simplices[:, k]] for k in range(3))
    sides = np.array([np.hypot(*(u - v).T) for u, v in ((a, b), (b, c), (c, a))])
    area = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]) / 2
    round_ = sides.prod(0) / np.maximum(4 * area, 1e-6)
    off = d[net.simplices]
    # What was filled in is mostly a road on a bank, with the old ground on both sides of it: there only narrow gaps are closed.
    near = (round_ < CLOSE) & (np.abs(off).max(1) > 2 * WRONG)
    dug = near | (round_ < WIDE) & (off.max(1) < -DUG) | (round_ < WIDE / 3) & (off.min(1) > DUG)
    if not dug.any():
        return np.zeros((0, 2)), np.zeros(0)
    low, high = p[net.simplices[dug]].min((0, 1)), p[net.simplices[dug]].max((0, 1))
    x, y = np.meshgrid(np.arange(np.ceil(low[0] / 4), high[0] / 4 + 1) * 4, np.arange(np.ceil(low[1] / 4), high[1] / 4 + 1) * 4)
    q = np.column_stack([x.ravel(), y.ravel()])
    t = net.find_simplex(q - zero)
    q, t = q[(t >= 0) & dug[t]], t[(t >= 0) & dug[t]]
    m = net.transform[t]
    u = np.einsum("ijk,ik->ij", m[:, :2], q - zero - m[:, 2])
    u = np.column_stack([u, 1 - u.sum(1)])
    corners = p[net.simplices[t]]
    level = national.at(corners[:, :, 0].ravel(), corners[:, :, 1].ravel()).reshape(-1, 3) + d[net.simplices[t]]
    more = (level * u).sum(1) - national.at(*q.T)
    # Only down into what was dug, or up onto what was filled in: a floor of its own that is lower still stays.
    ok = np.isfinite(more) & (near[t] | (np.sign(more) == np.sign(d[net.simplices[t][:, 0]])))
    return q[ok], more[ok]


def tile(e, n):
    """What to add to the national ground of a km, every STEP metres from its south-west corner; made once and kept."""
    f = KEPT / f"{e}_{n}.npy"
    if f.exists():
        return np.load(f)
    m, pad = KM // STEP + 1, 4
    out = np.zeros((m, m), np.float32)
    p, d, use, h = around(e, n)
    if (use == USED).any():
        p, d = groups(p[use == USED], d[use == USED], h[use == USED])
        more, by = between(p, d)
        p, d = np.concatenate([p, more]), np.concatenate([d, by])
        if (np.abs(d) > 0.02).any():
            k = STEP * np.arange(-pad, m + pad)
            y, x = np.meshgrid(n + k, e + k, indexing="ij")
            q = np.column_stack([x.ravel(), y.ravel()])
            far, at = cKDTree(p).query(q, k=min(12, len(p)), distance_upper_bound=FAR)
            far, at = far.reshape(len(q), -1), at.reshape(len(q), -1)
            w = np.where(np.isfinite(far), np.clip(1 - far / FAR, 0, 1) ** 2 / (far ** 2 + 1), 0)
            fade = np.clip(1.5 * (1 - np.minimum(far[:, 0], FAR) / FAR), 0, 1)
            # A bank beside a hill does not lift the hill, nor a cutting the valley next to it: no place is moved further than to the height of what was measured, but for what the ground between may rise.
            up = np.r_[national.at(*p.T) + d, np.nan][np.minimum(at, len(d))] - national.at(*q.T)[:, None]
            by, room = np.r_[d, 0][np.minimum(at, len(d))], 0.3 + 0.12 * np.where(np.isfinite(far), far, 0)
            by = np.where(by > 0, np.fmin(by, np.fmax(up + room, 0)), np.fmax(by, np.fmin(up - room, 0)))
            s = (w * by).sum(1) / np.maximum(w.sum(1), 1e-12) * fade * fade * (3 - 2 * fade)
            out = ndimage.gaussian_filter(s.reshape(len(k), -1), 1.0, truncate=pad)[pad:-pad, pad:-pad].astype(np.float32)
    part = KEPT / f"{e}_{n}.{os.getpid()}.part"
    with open(part, "wb") as g:
        np.save(g, out)
    part.rename(f)
    return out


def change(e, n):
    """What to add to the national ground at places in ETRS-GK25."""
    e, n = np.asarray(e, float), np.asarray(n, float)
    out = np.zeros(e.shape, np.float32)
    a, b = np.floor(e / KM).astype(int) * KM, np.floor(n / KM).astype(int) * KM
    for x, y in np.unique(np.column_stack([a.ravel(), b.ravel()]), axis=0):
        here = (a == x) & (b == y)
        out[here] = ndimage.map_coordinates(tile(int(x), int(y)), [(n[here] - y) / STEP, (e[here] - x) / STEP], order=1, mode="nearest")
    return out


def change_grid(west, north, size):
    """The same at every metre of a square, row by row from its north-west corner, whose place is in even metres."""
    m = (size - 1) // STEP + 2
    out = np.zeros((m, m), np.float32)
    for x in range(west // KM * KM, west + m * STEP, KM):
        for y in range((north - m * STEP) // KM * KM, north + KM, KM):
            t = tile(x, y)[::-1]  # from the north
            i, j = (x - west) // STEP, (north - y - KM) // STEP
            a, b, c, d = max(0, j), max(0, i), min(m, j + len(t)), min(m, i + len(t))
            if c > a and d > b:
                out[a:c, b:d] = t[a - j:c - j, b - i:d - i]
    fine = np.zeros((2 * m - 1, 2 * m - 1), np.float32)
    fine[::2, ::2] = out
    fine[1::2, ::2] = (out[1:] + out[:-1]) / 2
    fine[:, 1::2] = (fine[:, :-1:2] + fine[:, 2::2]) / 2
    return fine[:size, :size]


def at(e, n):
    """The ground of the draft: the national model, corrected."""
    return national.at(e, n) + change(e, n)


def check(key):
    p, d, use, _ = around(*key)
    ok = (use != USED) & np.all(np.floor(p / KM) * KM == key, axis=1)
    return np.column_stack([d[ok], d[ok] - change(*p[ok].T), use[ok]])


def main():
    from concurrent.futures import ProcessPoolExecutor
    prepare()
    keys = [tuple(map(int, f.stem.split("_")[1:])) for f in sorted(KEPT.glob("p_*.npy")) if re.fullmatch(r"p_\d+_\d+", f.stem)]
    with ProcessPoolExecutor(3) as pool:
        rows = np.concatenate(list(pool.map(check, keys)))
    for use, what in ((POINT, "single points held back"), (LINE, "whole lines held back")):
        r = np.abs(rows[rows[:, 2] == use])
        for name, d in (("national ", r[:, 0]), ("corrected", r[:, 1])):
            print(what, len(d), name, "off by m, half / 95 % / 99 %", *np.round(np.percentile(d, [50, 95, 99]), 2), "over 0.25 / 0.5 / 1 m, %", *(round(float((d > v).mean() * 100), 2) for v in (0.25, 0.5, 1)))
        print("   made worse by over 0.2 m, %", round(float((r[:, 1] > r[:, 0] + 0.2).mean() * 100), 2))


if __name__ == "__main__":
    main()
