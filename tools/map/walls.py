"""Retaining walls: where the 1 m survey drops at once, and how the ground meets them.

The survey has one height per square metre, so a wall in it is a bank. Here its line is found again (`seams`), laid through the 1 m cells
of the game's ground as one straight cut per cell (`trace`), and each side gets the heights of its own ground right up to the line (`Cuts`).
In the game the ground stops at the cut on both sides and an upright face joins them: see `cut` in src/world/terrain.ts.
"""
import math
from collections import defaultdict

import contourpy
import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString

from area import HOME

LEAST = 1.0  # metres a wall found in the survey is high
STEP = 0.5  # metres between the places where a line is examined


def sample(g, x, z, half):
    return ndimage.map_coordinates(g, [np.asarray(z) + half - 0.5, np.asarray(x) + half - 0.5], order=1, mode="nearest")


def runs(good, gap, least):
    """Stretches of True as [from, to), over breaks of up to `gap`, `least` long."""
    out = []
    for i in np.flatnonzero(good):
        if out and i - out[-1][1] <= gap:
            out[-1][1] = i + 1
        else:
            out.append([i, i + 1])
    return [(a, b) for a, b in out if b - a >= least]


def straighten(p, tol=0.6):
    """A wobbly line as few straight ones: corners from Douglas and Peucker, then each side laid through the middle of its own points."""
    line = shapely.get_coordinates(LineString(p).simplify(tol))
    at = [int(np.argmin(np.hypot(*(p - q).T))) for q in line]
    at[0], at[-1] = 0, len(p) - 1
    fits = []
    for a, b in zip(at, at[1:]):
        q = p[a:b + 1]
        if len(q) > 6:
            q = q[1:-1]  # the ends lean into the corner
        c = q.mean(0)
        d = np.linalg.svd(q - c)[2][0] if len(q) > 2 else (q[-1] - q[0]) / (np.linalg.norm(q[-1] - q[0]) or 1)
        fits.append((c, d))
    on = lambda f, v: f[0] + f[1] * np.dot(v - f[0], f[1])
    out = [on(fits[0], line[0])]
    for f, g, v in zip(fits, fits[1:], line[1:]):
        cross = f[1][0] * g[1][1] - f[1][1] * g[1][0]
        w = (on(f, v) + on(g, v)) / 2
        if abs(cross) > 0.3:
            t = ((g[0][0] - f[0][0]) * g[1][1] - (g[0][1] - f[0][1]) * g[1][0]) / cross
            meet = f[0] + f[1] * t
            if np.linalg.norm(meet - v) < 1.2:
                w = meet
        out.append(w)
    out.append(on(fits[-1], line[-1]))
    return np.array(out)


def along(p, step=STEP):
    """Points every `step` metres along a line, with its direction there."""
    line = LineString(p)
    n = max(2, int(line.length / step) + 1)
    s = np.linspace(0, line.length, n)
    q = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
    d = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + 0.2, line.length))) - shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(s - 0.2, 0)))
    return q, d / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]


def drop(raw, q, n, half):
    """Height just beyond the line on its two sides: towards `n`, and away from it."""
    at = lambda o: sample(raw, q[:, 0] + n[:, 0] * o, q[:, 1] + n[:, 1] * o, half)
    return (at(1.2) + at(1.9)) / 2, (at(-1.2) + at(-1.9)) / 2


def fitted(p, raw, half):
    """A mapped wall moved to where the survey has the step, side by side, by up to 2 m."""
    p = np.asarray(p, float)
    p = p[np.append(True, np.hypot(*np.diff(p, axis=0).T) > 0.05)]
    if len(p) < 2:
        return p
    o, moved = np.arange(-2.6, 2.61, 0.2), []
    for a, b in zip(p, p[1:]):
        q, d = along(np.array([a, b]))
        n = np.column_stack([-d[:, 1], d[:, 0]])
        y = sample(raw, (q[:, :1] + n[:, :1] * o).ravel(), (q[:, 1:] + n[:, 1:] * o).ravel(), half).reshape(len(q), len(o))
        lo, hi = y[:, :3].mean(1), y[:, -3:].mean(1)
        # Where the profile across the wall passes the middle between its two ends.
        up = np.sign(hi - lo)[:, None] * (y - ((lo + hi) / 2)[:, None])
        ok = np.abs(hi - lo) > 0.6
        k = np.array([o[np.argmax(u > 0)] - 0.1 for u in up])
        by = float(np.median(k[ok])) if ok.sum() > 3 and np.ptp(np.percentile(k[ok], [20, 80])) < 0.9 else 0.0
        moved.append(n[0] * (by if 0.25 < abs(by) <= 2 else 0))
    out = [p[0] + moved[0]]
    for i in range(1, len(p) - 1):
        u, v, a, b = p[i] - p[i - 1], p[i + 1] - p[i], p[i] + moved[i - 1], p[i] + moved[i]
        cross = u[0] * v[1] - u[1] * v[0]
        if abs(cross) < 0.3 * np.linalg.norm(u) * np.linalg.norm(v):
            out.append((a + b) / 2)
        else:
            out.append(a + u * (((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / cross))
    return np.array([*out, p[-1] + moved[-1]])


def grown(p, raw, solid, half, reach=5.0):
    """Lengthen a wall at both ends for as long as the survey steps down beside it, and up to a house."""
    for _ in range(2):
        p = p[::-1]
        d0 = p[-1] - p[-2]
        s, best = np.arange(0.5, reach + 0.1, 0.5)[:, None], (0, None)
        for turn in np.radians([0, 10, -10, 20, -20, 30, -30, 40, -40]):  # the end of a line is not sure of its way
            d = np.array([d0[0] * math.cos(turn) - d0[1] * math.sin(turn), d0[0] * math.sin(turn) + d0[1] * math.cos(turn)]) / (np.linalg.norm(d0) or 1)
            q, n = p[-1] + d * s, np.tile([-d[1], d[0]], (len(s), 1))
            a, b = drop(raw, q, n, half)
            sharp = np.abs(sample(raw, *(q + n * 0.8).T, half) - sample(raw, *(q - n * 0.8).T, half))
            ok = (np.abs(a - b) > 0.6 * LEAST) & (sharp > 0.5 * np.abs(a - b))
            house = solid[np.clip(np.floor(q[:, 1]).astype(int) + half, 0, 2 * half - 1), np.clip(np.floor(q[:, 0]).astype(int) + half, 0, 2 * half - 1)]
            k = 0
            while k < len(s) and (ok[k] or house[k]) and not house[max(0, k - 2):k].any():
                k += 1
            worth = k + (0.02 * float(sharp[:k].mean()) if k else 0) - abs(turn)
            if k and worth > best[0]:
                best = worth, q[k - 1]
        if best[1] is not None:
            # A slight turn is only the line finding its way; a sharper one is a corner.
            p = np.vstack([p, best[1]])
    return p


def cornered(p, short=2.2):
    """A corner that the survey shows rounded, as short pieces between two long sides, is a corner again."""
    p, i = [np.asarray(q) for q in p], 1
    while i < len(p) - 2:
        a, b, c, d = p[i - 1:i + 3]
        u, v = b - a, c - d
        cross = u[0] * v[1] - u[1] * v[0]
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        if np.linalg.norm(c - b) < short and min(lu, lv) > 0.8 and abs(cross) > 0.4 * lu * lv:
            w = d - a
            t, s = (w[0] * v[1] - w[1] * v[0]) / cross, (u[0] * w[1] - u[1] * w[0]) / cross
            meet = a + u * t
            if t >= 1 and s >= 1 and np.linalg.norm(meet - (b + c) / 2) < 1.6:
                p[i:i + 2] = [meet]
                i = max(1, i - 1)
                continue
        i += 1
    return np.array(p)


def joined(lines, first):
    """Walls found in pieces that end beside each other, a little out of line, meet: otherwise a step is left between them. The `first` lines are known and stay."""
    for i in range(first, len(lines)):
        for j in range(len(lines)):
            for a in (0, -1):
                for b in (0, -1):
                    if i == j or not 0.02 < np.linalg.norm(lines[i][a] - lines[j][b]) < 1.6:
                        continue
                    u, v = (q[k] - q[1 if k == 0 else -2] for q, k in ((lines[i], a), (lines[j], b)))
                    if u @ v < -0.94 * np.linalg.norm(u) * np.linalg.norm(v):
                        lines[i][a] = lines[j][b] = lines[j][b] if j < first else (lines[i][a] + lines[j][b]) / 2
    return lines


def seams(raw, mapped, may, solid, half):
    """Lines of walls, best known first: those on the map where the survey steps across them, then sharp steps between calm ground.

    `may` says for every square metre whether a wall may be there."""
    out = []
    free = lambda x, z: may[np.clip(np.floor(z).astype(int) + half, 0, 2 * half - 1), np.clip(np.floor(x).astype(int) + half, 0, 2 * half - 1)]
    for p in mapped:
        q, d = along(p)
        n = np.column_stack([-d[:, 1], d[:, 0]])
        a, b = drop(raw, q, n, half)
        s = ndimage.median_filter(a - b, size=min(5, len(a)), mode="nearest")
        line = LineString(p)
        for i, j in runs((np.abs(s) > 0.35) & free(q[:, 0], q[:, 1]), 4, 4):
            out.append(shapely.get_coordinates(shapely.ops.substring(line, i * line.length / (len(q) - 1), (j - 1) * line.length / (len(q) - 1))))
    known = shapely.union_all([LineString(p) for p in out]).buffer(1.8, cap_style="flat") if out else shapely.Polygon()
    shapely.prepare(known)
    # The line of a step is where the slope is steepest: where the second derivative along the slope is nought.
    g = ndimage.gaussian_filter(raw.astype(np.float64), 0.8)
    gz, gx = np.gradient(g)
    gzz, gzx = np.gradient(gz)
    _, gxx = np.gradient(gx)
    bend = gx * gx * gxx + 2 * gx * gz * gzx + gz * gz * gzz
    k = np.arange(2 * half) - half + 0.5
    steep = ndimage.maximum_filter(np.hypot(gx, gz), 5) > 0.3
    found = []
    for p in contourpy.contour_generator(k, k, np.ma.masked_array(bend, ~steep)).lines(0.0):
        if len(p) < 4 or LineString(p).length < 2.5:
            continue
        q, _ = along(p)
        n = np.column_stack([sample(gx, *q.T, half), sample(gz, *q.T, half)])
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
        at = lambda o: sample(raw, q[:, 0] + n[:, 0] * o, q[:, 1] + n[:, 1] * o, half)
        hi, lo = (at(1.5) + at(2.2)) / 2, (at(-1.5) + at(-2.2)) / 2
        step = hi - lo
        ok = (step > LEAST) & (at(1.0) - at(-1.0) > 0.78 * step) & (np.abs(at(3.2) - at(1.4)) < 0.40 * step) & (np.abs(at(-3.2) - at(-1.4)) < 0.40 * step)
        ok &= free(q[:, 0], q[:, 1]) & ~shapely.contains_xy(known, q)
        for i, j in runs(ok, 5, 8):
            found.append((float(np.median(step[i:j])) * (j - i), q[i:j]))
    for _, q in sorted(found, key=lambda f: -f[0]):
        out.append(cornered(grown(straighten(q), raw, solid, half)))
    return out if HOME else joined(out, len(out) - len(found)), len(out) - len(found)


def trace(p, half):
    """The cells a line passes, each with the places where it goes in and out, as (cell x, cell z, in, out, side of each corner).

    Places run round the cell from its north-west corner: 0 to 1 along the north side, then down the east, back along the south and up the west."""
    p = np.asarray(p, float) + half + (0.0137, 0.0091)  # never right through a corner
    cross = []
    for (ax, az), (bx, bz) in zip(p, p[1:]):
        here = []
        for v0, v1, kind in ((ax, bx, "v"), (az, bz, "h")):
            if abs(v1 - v0) > 1e-9:
                for k in range(math.floor(min(v0, v1)) + 1, math.floor(max(v0, v1)) + 1):
                    t = (k - v0) / (v1 - v0)
                    w = az + (bz - az) * t if kind == "v" else ax + (bx - ax) * t
                    here.append((t, (kind, k, math.floor(w)) if kind == "v" else (kind, math.floor(w), k), min(0.96, max(0.04, w - math.floor(w)))))
        for _, edge, f in sorted(here):
            if cross and cross[-1][0] == edge:
                cross.pop()  # out where it came in
            else:
                cross.append((edge, f))
    out = []
    for (e, f), (g, h) in zip(cross, cross[1:]):
        # The one cell that has both sides.
        cells = [{(i, j), (i - 1, j)} if kind == "v" else {(i, j), (i, j - 1)} for kind, i, j in (e, g)]
        both = cells[0] & cells[1]
        if len(both) != 1:
            out.append(None)
            continue
        i, j = both.pop()
        def place(edge, f):
            kind, a, b = edge
            return (1 + f if a > i else 4 - f) if kind == "v" else (3 - f if b > j else f)
        out.append((i, j, place(e, f), place(g, h), e, g))
    return out


CORNER = ((0, 0), (1, 0), (1, 1), (0, 1))  # north-west first, the way places run


def spot(i, j, s):
    k = int(s) % 4
    f = s - int(s)
    (ax, az), (bx, bz) = CORNER[k], CORNER[(k + 1) % 4]
    return i + ax + (bx - ax) * f, j + az + (bz - az) * f


class Cuts:
    """The cells that walls cut, by cell: [in, out, {corner: height as the ground on the other side would have it there}].

    Walking from in to out, corners that come between them on the way round are on the first side."""

    def __init__(self, lines, half, mapped=0):
        """The first `mapped` lines are walls on the map."""
        self.half, self.cells, chains = half, {}, []
        self.mapped = []
        for at, p in enumerate(lines):
            chain = []
            for c in [*trace(p, half), None]:
                if c is None or (c[0], c[1]) in self.cells or not (8 < c[0] < 2 * half - 8 and 8 < c[1] < 2 * half - 8):
                    if len(chain) > 1:
                        chains.append(chain)
                        self.mapped.append(at < mapped)
                    else:
                        for q in chain:
                            del self.cells[q[0], q[1]]
                    chain = []
                else:
                    chain.append(c)
                    self.cells[c[0], c[1]] = None
        self.chains = chains
        self.walls = np.array([[*spot(c[0], c[1], c[2]), *spot(c[0], c[1], c[3])] for ch in chains for c in ch]).reshape(-1, 4)
        self.bins = defaultdict(list)
        for k, (ax, az, bx, bz) in enumerate(self.walls):
            self.bins[int((ax + bx) / 2) // 4, int((az + bz) / 2) // 4].append(k)

    def near(self, x, z, reach=2):
        a, b = int(x) // 4, int(z) // 4
        k = [q for i in range(a - reach, a + reach + 1) for j in range(b - reach, b + reach + 1) for q in self.bins.get((i, j), ())]
        return self.walls[k] if k else self.walls[:0]

    @staticmethod
    def hidden(ox, oz, px, pz, w):
        """Which of the points cannot be reached straight from o without crossing a wall."""
        if not len(w):
            return np.zeros(len(px), bool)
        ax, az, bx, bz = w.T
        side = lambda ax, az, bx, bz, x, z: (bx - ax) * (z - az) - (bz - az) * (x - ax)
        so = side(ax, az, bx, bz, ox, oz)[:, None]
        sp = side(ax[:, None], az[:, None], bx[:, None], bz[:, None], px, pz)
        sa = side(ox, oz, px, pz, ax[:, None], az[:, None])
        sb = side(ox, oz, px, pz, bx[:, None], bz[:, None])
        return ((so * sp < 0) & (sa * sb <= 0)).any(0)

    def field(self, raw, x, z, ox, oz):
        """Height at node x, z of the ground that is seen from o: a plane laid through the square metres round it."""
        i, j = int(round(x)), int(round(z))
        jj, ii = np.mgrid[max(0, j - 4):j + 4, max(0, i - 4):i + 4]
        cx, cz, y = ii.ravel() + 0.5, jj.ravel() + 0.5, raw[jj, ii].ravel().astype(float)
        w = self.near(x, z)
        d = np.full(len(cx), 9.0)
        for ax, az, bx, bz in w:
            ux, uz = bx - ax, bz - az
            t = np.clip(((cx - ax) * ux + (cz - az) * uz) / (ux * ux + uz * uz + 1e-9), 0, 1)
            d = np.minimum(d, np.hypot(cx - ax - ux * t, cz - az - uz * t))
        # Square metres that the wall runs through have a bit of both sides.
        g = np.exp(-((cx - x) ** 2 + (cz - z) ** 2) / 2.4) * np.clip((d - 0.45) / 0.35, 0.002, 1) * ~self.hidden(ox, oz, cx, cz, w)
        if g.sum() < 1e-4:
            return None
        g /= g.sum()
        my = (g * y).sum()
        ux, uz = cx - x, cz - z
        mx, mz = (g * ux).sum(), (g * uz).sum()
        a = np.array([[(g * (ux - mx) ** 2).sum() + 0.35, (g * (ux - mx) * (uz - mz)).sum()], [0, (g * (uz - mz) ** 2).sum() + 0.35]])
        a[1, 0] = a[0, 1]
        s = np.linalg.solve(a, [(g * (ux - mx) * (y - my)).sum(), (g * (uz - mz) * (y - my)).sum()])
        return my - s[0] * mx - s[1] * mz

    def shape(self, raw, H):
        """Give the nodes beside walls the ground of their own side, in place, and work out what each side makes of the corners beyond."""
        half, own, self.plain = self.half, {}, {}
        for i, j in self.cells:
            for v in range(j - 2, j + 4):
                for u in range(i - 2, i + 4):
                    own[u, v] = None
        for u, v in own:
            w = self.near(u, v)
            ax, az, bx, bz = w.T
            t = np.clip(((u - ax) * (bx - ax) + (v - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 + 1e-9), 0, 1)
            d = np.hypot(u - ax - (bx - ax) * t, v - az - (bz - az) * t).min() if len(w) else 9
            k = np.clip((3.2 - d) / 1.7, 0, 1)
            y = self.field(raw, u, v, u, v) if k > 0 else None
            if y is not None:
                self.plain[u, v] = y
                own[u, v] = H[v, u] + (y - H[v, u]) * k * k * (3 - 2 * k)
        for (u, v), y in own.items():
            if y is not None:
                H[v, u] = y
        return self

    def meet(self, raw, H):
        """What each side makes of the corners beyond the wall, given the finished heights. Where a wall ends both sides agree."""
        rows = []
        for chain, known in zip(self.chains, self.mapped):
            seen, ends = defaultdict(list), set()
            for i, j, a, b, e, g in chain:
                (ax, az), (bx, bz) = spot(i, j, a), spot(i, j, b)
                mx, mz, l = (ax + bx) / 2, (az + bz) / 2, math.hypot(bx - ax, bz - az) or 1
                nx, nz = -(bz - az) / l * 0.12, (bx - ax) / l * 0.12
                for k, (cx, cz) in enumerate(CORNER):
                    # The view of the side this corner is not on.
                    far = 1 if (bx - ax) * (j + cz - az) - (bz - az) * (i + cx - ax) < 0 else -1
                    seen[i + cx, j + cz, far].append((mx + nx * far, mz + nz * far))
            for e in (chain[0][4], chain[-1][5]):
                if chain[0][4] != chain[-1][5]:
                    kind, i, j = e
                    ends |= {(i, j), (i, j + 1) if kind == "v" else (i + 1, j)}
            # Where the ground on a side was evened out after `shape`, its view of the other side follows.
            more = defaultdict(list)
            for i, j, a, b, *_ in chain:
                (ax, az), (bx, bz) = spot(i, j, a), spot(i, j, b)
                far = [1 if (bx - ax) * (j + cz - az) - (bz - az) * (i + cx - ax) < 0 else -1 for cx, cz in CORNER]
                gap = {s: [float(H[j + cz, i + cx]) - self.plain[i + cx, j + cz] for (cx, cz), f in zip(CORNER, far) if f == -s and (i + cx, j + cz) in self.plain] for s in (1, -1)}
                for (cx, cz), f in zip(CORNER, far):
                    more[i + cx, j + cz, f] += gap[f]
            ghost = {}
            for (u, v, far), views in seen.items():
                y = [q for q in (self.field(raw, u, v, *o) for o in views) if q is not None]
                ghost[u, v, far] = float(H[v, u]) if (u, v) in ends or not y else float(np.mean(y) + np.mean(more[u, v, far] or 0))
            for i, j, a, b, *_ in chain:
                (ax, az), (bx, bz) = spot(i, j, a), spot(i, j, b)
                rows.append((i, j, a, b, known, [ghost[i + cx, j + cz, 1 if (bx - ax) * (j + cz - az) - (bz - az) * (i + cx - ax) < 0 else -1] for cx, cz in CORNER]))
        return rows
