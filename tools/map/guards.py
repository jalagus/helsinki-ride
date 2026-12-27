"""Rails where paving ends at a drop: on top of the walls that hold up a yard, a parking deck, a street or a path."""
import numpy as np
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring

from area import HALF
from kerbside import lines_of, square

PAVED = (1, 2, 3, 4, 13)  # road, path, setts, slabs, asphalt yard
SOLID, WATER = 128, 255
FALL = 0.95  # metres from which somebody would be hurt
LOW = 0.15   # how far a wall with a rail on it stands above the paving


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
