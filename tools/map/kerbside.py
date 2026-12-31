"""What stands beside ways: barriers kept out of the lanes, walls that hold up ground, and drives that lie level with their yard."""
from collections import Counter

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from area import HALF
from nearby import Near

ON_FOOT = ("cycleway", "path", "footway", "pedestrian", "track", "steps", "tram")


def lines_of(g):
    g = shapely.line_merge(g) if g.geom_type != "LineString" else g
    return [p for p in shapely.get_parts(g) if p.geom_type == "LineString" and p.length > 0.05]


def square(line, step):
    """Points along a line, and the direction across it at each."""
    p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, max(2, int(line.length / step)) + 1)))
    d = np.gradient(p, axis=0)
    return p, np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]


def lanes(edges):
    """What cars take of each road, without the strip along its edge where rails and fences may stand."""
    return unary_union([LineString(e["p"]).buffer(e["w"] / 2 - 0.5, cap_style="flat") for e in edges if "d" not in e and not e.get("t") and e["w"] > 3.4 and e["k"] not in ON_FOOT])


def holding(lines, H):
    """Where these walls hold up ground, by the finished heights `H`. Only the wall stops people there (`drops` has just the walls no map knows), so it must stay where the ground is cut."""
    get, out = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest"), []
    for line in lines:
        if len(line) > 1:
            p, n = square(LineString(line), 0.5)
            out += [Point(q).buffer(0.75) for q in p[np.abs(get(p + n * 0.9) - get(p - n * 0.9)) > 0.4]]
    return unary_union(out) if out else Polygon()


def aside(line, shut, most):
    """The line with whatever lies in `shut` swung out to the nearest free ground on one side, up to `most` metres. Where there is none it stays."""
    p, n = square(line, 2)
    bad, tries, best = shapely.contains_xy(shut, *p.T), np.arange(0.25, most + 0.1, 0.25), None
    for side in (1, -1):
        clear = np.array([~shapely.contains_xy(shut, *(p + n * o * side).T) for o in tries])
        need = np.where(bad, np.where(clear.any(0), tries[clear.argmax(0)], np.nan), 0)
        cost = np.where(np.isnan(need), 2 * most, need).sum()
        if best is None or cost < best[0]:
            best = cost, side, np.nan_to_num(need)
    _, side, need = best
    if not need.any():
        return line
    need = ndimage.maximum_filter1d(need, 3)  # neighbours come along, so that it bends softly
    return LineString(p + n * (need * side)[:, None]).simplify(0.05)


def clear(barriers, asphalt, room, fixed, taken, held, say):
    """Fences, hedges and walls are drawn by eye: one that lies along a street in its asphalt swings out beside it, and what still reaches into a street, a drive or a path is cut off.
    What stands in the asphalt with no free ground near, as a rail between two carriageways, stays unless someone rides (`room`) or drives (`taken`) there. So does a wall that holds up ground (`held`)."""
    soft, out, swung, moved, had, left = unary_union([room, taken]), [], 0, [], Counter(), Counter()
    shut = unary_union([asphalt.buffer(0.3), soft])
    shapely.prepare(shut)
    near = [Near(g) for g in (soft, room, room.buffer(-0.6), shut, held)]
    for b in barriers:
        line, pieces = LineString(b["p"]), None
        had[b["k"]] += line.length
        if b["k"] == "gate" or not shut.intersects(line):
            out.append(b)
            continue
        soft, room, core, shut_, held = (g.to(line.buffer(6)) for g in near)  # a line swings out by 4 m at most
        if any(b is f for f in fixed):  # set by hand: only an opening for those who ride through
            pieces = [q for q in lines_of(line.difference(room)) if q.length > 0.3]
        else:
            pieces = [q for q in lines_of(line.intersection(held)) if q.length > 1] if b["k"] == "wall" else []
            for k, q in enumerate(pieces):  # it may still be drawn a metre or two off, in the middle of a pavement
                if q.intersection(core).length > max(3, 0.6 * q.length):  # not where it only crosses one: the step in the ground stays where it is
                    pieces[k] = aside(q, room, 2.5)
                    moved.append([round(v) for v in q.centroid.coords[0]])
            for part in lines_of(line.difference(held)) if pieces else [line]:
                if part.length > 4 and any(q.length > max(4, 0.12 * part.length) for q in lines_of(part.intersection(shut_))):
                    new = aside(part, shut_, 4)
                    part, swung = new, swung + (new is not part)
                stays = [q for q in lines_of(part.intersection(shut_).difference(soft)) if q.length > 8]
                pieces += [q for q in lines_of(unary_union([part.difference(shut_), *stays])) if q.length > min(3.0, 0.6 * part.length)]  # no stubs
        out += [{**b, "p": np.round(shapely.get_coordinates(q), 2).tolist()} for q in pieces]
    for b in out:
        left[b["k"]] += LineString(b["p"]).length
    if moved:
        say("walls that hold up ground moved off a way", moved)
    say("barriers swung out of the road", swung, "metres before and after", {k: (round(v), round(left[k])) for k, v in had.items()})
    return out


def open_steps(barriers, drops, flights, say):
    """Fences, walls and the tops of drops let people through where a flight of steps crosses them. One that runs beside the flight stays: it is there so that nobody falls off."""
    middle = [LineString(f["p"]) for f in flights]
    # A little further than the ends, since the wall often stands right at the top step.
    long = [LineString([a + (a - b) / max(np.hypot(*(a - b)), 1e-6) * 0.6, *q[1:-1], c + (c - d) / max(np.hypot(*(c - d)), 1e-6) * 0.6]) for q in map(shapely.get_coordinates, middle) for a, b, c, d in [(q[0], q[1], q[-1], q[-2])]]
    wide, tree = [q.buffer(f["w"] / 2 + 0.3, cap_style="flat") for q, f in zip(long, flights)], shapely.STRtree(long)

    def gap(p):
        line = LineString(p)
        return unary_union([wide[k] for k in tree.query(line, predicate="intersects")] or [Polygon()])

    def cut(p, least):
        """The pieces left, or None where nothing crosses."""
        g = gap(p) if len(p) > 1 and len(flights) else Polygon()
        if g.is_empty:
            return None
        line = LineString(p)
        # Of what lies within the flight's width, only the stretch that crosses it.
        out = unary_union([q for q in lines_of(line.intersection(g)) if len(tree.query(q, predicate="intersects"))] or [Polygon()])
        return [np.round(shapely.get_coordinates(q), 2).tolist() for q in lines_of(line.difference(out.buffer(0.01))) if q.length > least]

    fences = [(b, None if b["k"] == "gate" else cut(b["p"], 0.4)) for b in barriers]
    tops = [(p, cut(p, 0.2)) for p in drops]
    say("barriers and drops opened for steps", sum(c is not None for _, c in fences), sum(c is not None for _, c in tops))
    return [q for b, c in fences for q in ([b] if c is None else [{**b, "p": p} for p in c])], [q for p, c in tops for q in ([p] if c is None else c)]


def yard_drives(edges, register, yard, say):
    """Drives the street register does not have, in a yard that is all asphalt: on the ground nothing parts the two, so no kerb does here. Outlines for `flush`."""
    streets, yard, out = Near(unary_union([g for _, g in register]).buffer(0.4)), Near(yard), []
    for e in edges:
        if e["k"] != "service" or e.get("d") is not None or e.get("t"):
            continue
        line = LineString(e["p"])
        for q in lines_of(line.difference(streets.to(line))):
            beside = q.buffer(e["w"] / 2 + 1, cap_style="flat").difference(q.buffer(e["w"] / 2 + 0.2, cap_style="flat"))
            if q.length > 4 and beside.intersection(yard.to(beside)).area > 0.5 * beside.area:
                out.append(np.round(q.buffer(e["w"] / 2 + 2, cap_style="flat").simplify(0.4).exterior.coords[:-1], 1).tolist())
    say("drives level with their yard", len(out))
    return out
