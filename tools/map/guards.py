"""Rails where paving ends at a drop: on top of the walls that hold up a yard, a parking deck, a street or a path."""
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
