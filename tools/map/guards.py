"""Rails where paving ends at a drop: on top of the walls that hold up a yard, a parking deck, a street or a path."""
import math

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring

from area import HALF
from kerbside import lines_of, square

PAVED = (1, 2, 3, 4, 13)  # road, path, setts, slabs, asphalt yard
SOLID, WATER = 128, 255
FALL = 0.95  # metres from which somebody would be hurt
REACH, STEP, OFF = 1.1, 0.6, 0.25  # how near a step counts, how high it must be, how far from it a rail stands
LOW = 0.15   # how far a wall with a rail on it stands above the paving


def sided(faces, H, clear=1.0):
    """Heights that belong to the side of a wall a point is on, as in the game: right beside one of `faces` the grid has something in between."""
    get, tree = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest"), STRtree(faces)

    def level(q):
        p = shapely.points(q)
        i, k = tree.query_nearest(p, max_distance=clear, all_matches=False)
        if len(i):
            foot = shapely.get_coordinates(shapely.line_interpolate_point(tree.geometries[k], shapely.line_locate_point(tree.geometries[k], p[i])))
            off = q[i] - foot
            far = np.hypot(*off.T)
            q = q.copy()
            q[i] = np.where((far > 0.02)[:, None], foot + off / np.maximum(far, 1e-6)[:, None] * clear, q[i])
        return get(q)
    return level


def hops(line, level, back=12.0, high=0.95, doubt=False):
    """Where the posts of a rail go down more steeply than anyone builds and up again within a few metres, or the other way round. Posts are 2.4 m apart and at every corner, and stand as in `standsAt` in props.ts; `rails.test.ts` counts the same."""
    c = shapely.get_coordinates(line)
    d = np.diff(c, axis=0)
    n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    m = np.vstack([n[:1], n[:-1] + n[1:], n[-1:]])
    long = np.hypot(*m.T)
    m = np.where(long[:, None] < 0.2, np.vstack([n[:1], n]), m / np.maximum(long, 1e-6)[:, None])
    q, across = [c[0]], [m[0]]
    for i in range(len(n)):
        k = max(1, int(np.floor(np.hypot(*d[i]) / 2.4 + 0.5)))
        q += [c[i] + d[i] * j / k for j in range(1, k + 1)]
        across += [n[i]] * (k - 1) + [m[i + 1]]
    q, across = np.array(q), np.array(across)

    def foot(shift=0.0, turn=0.0):
        n_ = across @ np.array([[math.cos(turn), math.sin(turn)], [-math.sin(turn), math.cos(turn)]])
        u, v, y = level(q + n_ * (shift + 0.6)), level(q + n_ * (shift - 0.6)), level(q + n_ * shift)
        return np.where((np.abs(u - v) > 0.5) & (np.abs(y - (u + v) / 2) > 0.35 * np.abs(u - v)), np.maximum(u, v), y)
    if doubt:  # whichever way a post on the very line of a wall is counted: there a centimetre decides, here as in the game
        y = np.array([foot(a, b) for a in (-0.25, -0.12, 0, 0.12, 0.25) for b in (-0.6, 0, 0.6)])
        lo, hi = y.min(0), y.max(0)
        fall, rise = hi[:-1] - lo[1:], hi[1:] - lo[:-1]
        d = np.where(fall > rise, -fall, rise)
        both = (fall >= high) & (rise >= high)
    else:
        y = foot()
        d, both = np.diff(y), np.zeros(len(q) - 1, bool)
    run, s = np.hypot(*np.diff(q, axis=0).T), np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    out, last = [], None
    for i in np.flatnonzero((np.abs(d) >= high) & (np.abs(d) >= 0.8 * run)):
        if last is not None and (d[last] * d[i] < 0 or both[i] or both[last]) and np.hypot(*(q[i + 1] - q[last + 1])) < back:
            out.append((s[last], s[i + 1]))
        last = i
    return out


def on_brink(barriers, level, room, keep, say, wide=2.4, high=1.0):
    """The same where the step is no wall in the data but a steep bank, a bridge's end or a wall the survey has only as a slope: whoever hops there is laid along the brink, a rail above it and a fence on the side where most of it stands."""
    where, left, ends = [], [], []
    for b in list(barriers):
        if b["k"] not in ("rail", "fence") or len(b["p"]) < 2 or keep(b):
            continue
        line = LineString(b["p"])
        if line.length < 1.5 or not (was := hops(line, level, doubt=True)):
            continue
        sure, new = bool(hops(line, level)), None
        q, n = square(line, 0.6)
        along = shapely.line_locate_point(line, shapely.points(q))
        near = np.any([(along > a - 6) & (along < e + 6) for a, e in was], axis=0)
        # A rail stays within reach of its drop if it can.
        for reach in (1.1, wide) if b["k"] == "rail" and sure else (1.1,) if b["k"] == "rail" else (wide,):
            offs = np.arange(-reach, reach + 0.1, 0.2)
            y = level((q[:, None] + n[:, None] * offs[None, :, None]).reshape(-1, 2)).reshape(len(q), -1)
            top, low, here = y.max(1), y.min(1), y[:, len(offs) // 2]
            steep = near & (top - low > high)
            if not steep.any():
                continue
            up = b["k"] == "rail" or (here > (top + low) / 2)[steep].mean() >= 0.5
            fits = (y > (top - 0.3)[:, None]) if up else (y < (low + 0.3)[:, None])
            firm = ndimage.minimum_filter1d(fits, 3, axis=1, mode="nearest")  # with a hand's breadth to either side
            fits = np.where(firm.any(1)[:, None], firm, fits)
            move = np.where(steep, np.where(fits, offs, np.inf)[np.arange(len(q)), np.where(fits, np.abs(offs), np.inf).argmin(1)], 0.0)
            move = ndimage.gaussian_filter1d(ndimage.median_filter(move, 5, mode="nearest"), 1.0, mode="nearest")
            to = LineString(q + n * move[:, None]).simplify(0.05)
            if to.is_simple and not hops(to, level) and len(hops(to, level, doubt=True)) < len(was) and to.intersection(room).length <= line.intersection(room).length + 0.3:
                new = to
                break
        if new is None:
            if not sure and b["k"] == "rail":
                continue
            # Nowhere to go beside it: then it ends on either side of the step, like one that runs across a wall.
            parts, from_ = [], 0.0
            for a, e in was:
                parts.append((from_, a))
                from_ = max(from_, e)
            parts = [substring(line, a, e) for a, e in [*parts, (from_, line.length)] if e - a > 1.5]
            parts = [q_ for q_ in parts if not hops(q_, level)]
            if not parts and line.length < 20:  # a scrap that would only go up and down
                barriers[:] = [q_ for q_ in barriers if q_ is not b]
            (ends if parts or line.length < 20 else left).append([round(float(v)) for v in line.interpolate(was[0][0]).coords[0]])
            for i, q_ in enumerate(parts):
                p = np.round(np.array(q_.coords), 2).tolist()
                if i:
                    barriers.append({**b, "p": p})
                else:
                    b["p"] = p
            continue
        b["p"] = np.round(np.array(new.coords), 2).tolist()
        where.append([round(float(v)) for v in line.interpolate(was[0][0]).coords[0]])
    say("rails and fences laid along a brink", len(where), where[:40], "ended at the step", ends[:40], "still hopping", left[:40])


def on_top(barriers, faces, H, room, keep, say):
    """Rails and fences that run along a step in the ground, but were surveyed now on one side of it and now on the other, would hop down the wall and up again.
    A rail belongs on top, a fence on the side where most of it stands. `faces` are the lines of the steps; `keep` tells which barriers stay as they are."""
    level = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest")
    faces = [f for f in faces if f.length > 1]
    tree, where = STRtree(faces), []
    for b in barriers:
        if b["k"] not in ("rail", "fence") or len(b["p"]) < 2 or keep(b):
            continue
        line = LineString(b["p"])
        if line.length < 1.5 or not len(tree.query(line, predicate="dwithin", distance=REACH)):
            continue
        q, along = square(line, 0.4)
        along = np.stack([-along[:, 1], along[:, 0]], 1)
        foot, up, side = q.copy(), np.zeros_like(q), np.full(len(q), np.nan)
        for i, c in enumerate(q):
            near = tree.query(Point(c), predicate="dwithin", distance=REACH)
            if not len(near):
                continue
            f = min((faces[k] for k in near), key=lambda g: g.distance(Point(c)))
            s = f.project(Point(c))
            a, e, m = (np.array(f.interpolate(min(f.length, max(0, v))).coords[0]) for v in (s - 0.4, s + 0.4, s))
            t = (e - a) / max(1e-6, np.hypot(*(e - a)))
            if abs(t @ along[i]) < 0.75:  # it crosses here
                continue
            n = np.array([-t[1], t[0]])
            high, low = level(np.array([m + n * 0.9, m - n * 0.9]))
            if abs(high - low) < STEP:
                continue
            n = n if high > low else -n
            foot[i], up[i], side[i] = m, n, (c - m) @ n
        runs, many = ndimage.label(ndimage.binary_closing(np.pad(np.isfinite(side), 3), iterations=2)[3:-3])
        new = q.copy()
        for k in range(1, many + 1):
            at = np.flatnonzero((runs == k) & np.isfinite(side))
            if len(at) < 4 or not (side[at] < OFF).any() or not (side[at] > -OFF).any():
                continue  # all of it on one side, clear of the step
            top = 1 if b["k"] == "rail" or (side[at] > 0).mean() >= 0.5 else -1
            wrong = at[side[at] * top < OFF]
            new[wrong] = foot[wrong] + up[wrong] * OFF * top
        if (new == q).all():
            continue
        moved = LineString(new).simplify(0.04)
        if moved.intersection(room).length > line.intersection(room).length + 0.3:
            continue
        b["p"] = np.round(np.array(moved.coords), 2).tolist()
        where.append(int(np.abs(new - q).sum(1).argmax()))
        where[-1] = [round(float(v)) for v in q[where[-1]]]
    say("rails and fences set on one side of a step", len(where), where[:40])
    on_brink(barriers, sided(faces, H), room, keep, say)
    # One that goes over a step ends there and another begins above: it is no ladder.
    out, split = [], []
    for b in barriers:
        line, holes = LineString(b["p"]) if len(b["p"]) > 1 else None, []
        if line is not None and b["k"] in ("rail", "fence") and not keep(b):
            for k in tree.query(line, predicate="intersects"):
                f = faces[k]
                for c in shapely.get_coordinates(line.intersection(f)):
                    s = f.project(Point(c))
                    a, e = (np.array(f.interpolate(min(f.length, max(0, v))).coords[0]) for v in (s - 0.4, s + 0.4))
                    n = np.array([a[1] - e[1], e[0] - a[0]]) / max(1e-6, np.hypot(*(e - a)))
                    high, low = level(np.array([c + n * 0.9, c - n * 0.9]))
                    if abs(high - low) > 0.9:
                        holes.append(Point(c).buffer(0.2))
        if not holes:
            out.append(b)
            continue
        split.append([round(float(v)) for v in holes[0].centroid.coords[0]])
        out += [{**b, "p": np.round(np.array(q.coords), 2).tolist()} for q in lines_of(line.difference(shapely.union_all(holes))) if q.length > 0.8]
    say("rails and fences that end at a step", len(split), split[:40])
    # Nobody puts up a crash barrier of one or two lengths alone.
    lines = STRtree([LineString(b["p"]) if len(b["p"]) > 1 else Point(b["p"][0]) for b in out])
    alone = [b.get("m") == "beam" and not keep(b) and lines.geometries[i].length < 4 and len(lines.query(lines.geometries[i], predicate="dwithin", distance=1.5)) < 2 for i, b in enumerate(out)]
    say("scraps of crash barrier taken away", sum(alone), [[round(v) for v in b["p"][0]] for b, a in zip(out, alone) if a])
    return [b for b, a in zip(out, alone) if not a]


def rails(barriers, drops, H, surface, room, say):
    """Rails for the stretches of walls (`barriers`) and of steps in the survey (`drops`) behind which paving lies `FALL` or more above the ground before them, unless something stands there already.
    `room` is what those who ride need: nothing new is closed there. A plain wall gives up its own top for the rail."""
    level = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest")
    kind = lambda q: surface[np.clip((q[:, 1] + HALF).astype(int), 0, 2 * HALF - 1), np.clip((q[:, 0] + HALF).astype(int), 0, 2 * HALF - 1)]
    tree = STRtree([LineString(b["p"]) for b in barriers if b["k"] in ("fence", "rail", "hedge") or b["k"] == "wall" and (b.get("h") or 0) > 1.4])
    out, metres = [], 0
    for b, p in [(b, b["p"]) for b in barriers if b["k"] == "wall" and (b.get("h") or 0) <= 1.4] + [(None, p) for p in drops]:
        line = LineString(p)
        if line.length < 2:
            continue
        q, n = square(line, 0.5)
        n = n * np.where(level(q + n * 1.2) > level(q - n * 1.2), 1, -1)[:, None]  # towards the upper side
        need = (level(q + n) - level(q - n) > FALL) & (level(q + n * 0.7) - level(q - n * 0.7) > 0.8 * FALL)
        need &= np.isin(kind(q + n * 0.9), PAVED) | np.isin(kind(q + n * 1.7), PAVED)
        need &= (kind(q - n * 0.9) < SOLID) & (kind(q + n * 0.9) < SOLID)
        need &= np.array([not len(tree.query(Point(c), predicate="dwithin", distance=1.2)) for c in q])
        need = ndimage.binary_closing(np.pad(need, 3), iterations=3)[3:-3]  # over a tree pit or a notch it runs on
        label, many = ndimage.label(need)
        got = 0
        for k in range(1, many + 1):
            at = np.flatnonzero(label == k) * line.length / (len(q) - 1)
            piece = substring(line, max(0, at[0] - 0.3), min(line.length, at[-1] + 0.3))
            for r in lines_of(piece if b is not None else piece.difference(room)) if piece.length > 2 else []:  # on a wall it closes nothing that was open
                if r.length > 1.8:
                    out.append({"k": "rail", "p": np.round(np.array(r.coords), 2).tolist(), "h": 1})
                    got += r.length
        metres += got
        if b is not None and got > 0.6 * line.length and b.get("m") != "stone":
            b["h"] = LOW
    say("rails above drops beside paving", len(out), "m", round(metres))
    return out
