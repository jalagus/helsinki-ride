"""What registers drawn by different hands leave where they meet: trunks on steps and in fences, rails that guard nothing, and slivers of green between a wall and the paving. Also roofs one can walk on."""
import math
from collections import Counter

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

from area import HALF
from kerbside import lines_of, square

YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, PLANTS, KERB, YARD_ASPHALT, PAINT = 0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 16
FIRM = (PATH, COBBLE, PAVER, YARD_ASPHALT)  # paving a tree may stand in
LAID = (*FIRM, ROAD, KERB, PAINT)
GREEN = (YARD, LAWN, MEADOW, FOREST)  # beds of `PLANTS` are drawn on purpose, however narrow
SOLID, WATER = 128, 255
SLIVER, BY_STEPS = 1.0, 1.6  # metres: green narrower than this between a wall, or steps, and paving is a gap between two drawings
LOW = ("bush", "log")


def parts(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]


def only_polygons(g):
    return shapely.union_all([p for q in getattr(g, "geoms", [g]) for p in parts(q)])


def treads(flights, more=0.0):
    """Outlines of flights: those mapped as lines (`steps`) and those with a model (`stairs`)."""
    lines = [(LineString(f["p"]), f["w"]) if "p" in f else (LineString([f["a"][:2], f["b"][:2]]), f["w"]) for f in flights]
    return [g.buffer(w / 2 + more, cap_style="flat") for g, w in lines if g.length > 0.1]


def cells(surface, x, z):
    return surface[np.clip((np.asarray(z) + HALF).astype(int), 0, 2 * HALF - 1), np.clip((np.asarray(x) + HALF).astype(int), 0, 2 * HALF - 1)]


def slivers(layers, houses, walls, flights, off, say):
    """Green less than `SLIVER` wide (`BY_STEPS` beside steps) between the wall of a house, a garden wall or steps on one side and paving or another of them on the other becomes paving, of the kind it touches most.
    `layers` lie on each other in their order, so each place is worked out from the top down."""
    geoms = [g for _, g in layers]
    tree, out = STRtree(geoms), []
    solids = [(g, 0) for g in houses] + [(w.buffer(0.12, cap_style="flat"), 1) for w in walls] + [(g, 2) for g in flights]
    solids = [(q, k) for g, k in solids if not (q := only_polygons(g)).is_empty]
    known = STRtree([g for g, _ in solids])
    shapely.prepare(off)
    for i, (solid, kind) in enumerate(solids):
        wide = BY_STEPS if kind == 2 else SLIVER
        zone = solid.buffer(wide + 0.3, join_style="mitre")
        ids = sorted(tree.query(zone, predicate="intersects"), reverse=True)
        if not any(layers[k][0] in FIRM for k in ids) and kind != 2:
            continue
        left, firm, green = zone.difference(solid), [], []
        for k in ids:
            if left.is_empty:
                break
            c, here = layers[k][0], only_polygons(shapely.make_valid(geoms[k]).intersection(left))
            if not here.is_empty:
                left = only_polygons(left.difference(here))
                (green if c in GREEN else firm if c in LAID else []).append((c, here))
        if not green:
            continue
        others = [only_polygons(solids[k][0].intersection(zone)) for k in known.query(zone, predicate="intersects") if k != i]
        paved = shapely.union_all([g for _, g in firm], grid_size=0.01)
        hard = shapely.union_all([paved, solid.intersection(zone), *others], grid_size=0.01)
        half = wide / 2
        gap = hard.buffer(half, join_style="mitre").buffer(-half - 0.01, join_style="mitre").difference(hard).intersection(shapely.union_all([g for _, g in green], grid_size=0.01))
        for p in parts(gap):
            if p.area < 0.15 or p.buffer(-0.05).is_empty or p.distance(solid) > 0.05 or p.intersects(off):
                continue
            rim = p.buffer(0.06)
            # A corner where they only touch is no strip between them.
            if rim.intersection(solid.boundary).length < 0.5 or max([rim.intersection(g.boundary).length for g in [paved, *others] if not g.is_empty], default=0) < 0.5:
                continue
            beside = Counter()
            for c, g in firm:
                beside[c if c in FIRM else PATH] += rim.intersection(g).area
            if not beside and kind != 2:
                continue  # between two walls, with no paving in sight
            # Walls are moved later to where the ground steps, so what lies under one goes with the strip beside it.
            under = [solids[k][0].intersection(p.buffer(0.3)) for k in known.query(p, predicate="dwithin", distance=0.05) if solids[k][1] == 1]
            out += [(beside.most_common(1)[0][0] if beside else PAVER, q) for q in parts(shapely.union_all([p, *under]).buffer(0.02, join_style="mitre"))]
    say("slivers of green beside walls and steps paved", len(out), "m2", round(sum(p.area for _, p in out)), [[round(v) for v in p.representative_point().coords[0]] for _, p in sorted(out, key=lambda e: -e[1].area)[:12]])
    first = next((i for i, (c, _) in enumerate(layers) if c in (KERB, PAINT)), len(layers))
    return layers[:first] + out + layers[first:]


def specks(layers, off, say):
    """Specks of green in the middle of a path or a yard, where several drawings of paving do not quite meet. Islands in a carriageway and beds drawn as such stay."""
    firm = [(c, g) for c, g in layers if c in FIRM]
    tree, beds, streets = STRtree([g for _, g in firm]), STRtree([g for c, g in layers if c in (PLANTS, KERB)] or [Polygon()]), STRtree([g for c, g in layers if c == ROAD] or [Polygon()])
    out = []
    for p in parts(shapely.union_all([g for c, g in layers if c in (*FIRM, ROAD)], grid_size=0.01)):
        for ring in p.interiors:
            h = Polygon(ring)
            if h.area > 4 and not h.buffer(-0.5).is_empty or h.area < 0.05 or h.intersects(off) or len(beds.query(h, predicate="intersects")) or len(streets.query(h, predicate="dwithin", distance=0.1)):
                continue
            rim, beside = h.buffer(0.1), Counter()
            for k in tree.query(rim, predicate="intersects"):
                beside[firm[k][0]] += rim.intersection(firm[k][1]).area
            if beside:
                out.append((beside.most_common(1)[0][0], h.buffer(0.02, join_style="mitre")))
    say("specks of green in paving", len(out), "m2", round(sum(p.area for _, p in out)), [[round(v) for v in p.representative_point().coords[0]] for _, p in sorted(out, key=lambda e: -e[1].area)[:12]])
    first = next((i for i, (c, _) in enumerate(layers) if c in (KERB, PAINT)), len(layers))
    return layers[:first] + out + layers[first:]


def rails(barriers, flights, H, surface, houses, by_hand, say):
    """Fences and rails that guard nothing: those within 3 m of a house with paving on both sides and no drop, and those mapped beside a flight of steps, which gets a rail of its own instead."""
    level = lambda q: ndimage.map_coordinates(H, [q[:, 1] + HALF, q[:, 0] + HALF], order=1, mode="nearest")
    own = [i for i, f in enumerate(flights) if "p" in f]
    homes, steps, out, idle, twice = STRtree(houses), [(LineString(flights[i]["p"]), flights[i]["w"]) for i in own], [], [], []
    tree = STRtree([g for g, _ in steps])
    for b in barriers:
        line = LineString(b["p"])
        if b["k"] not in ("fence", "rail") or any(b is f for f in by_hand) or line.length < 0.3:
            out.append(b)
            continue
        p, n = square(line, 0.5)
        fall = np.abs(level(p + n * 0.9) - level(p - n * 0.9))
        firm = np.isin(cells(surface, *(p + n * 0.9).T), (ROAD, *FIRM)) & np.isin(cells(surface, *(p - n * 0.9).T), (ROAD, *FIRM))
        if line.length < 15 and fall.max() < 0.35 and firm.mean() > 0.8 and np.mean([len(homes.query(Point(q), predicate="dwithin", distance=3)) > 0 for q in p]) > 0.7:
            idle.append(line)
            continue
        pieces = [line]
        for k in tree.query(line.buffer(3), predicate="intersects"):
            g, w = steps[k]
            a, c = np.array(g.coords[0]), np.array(g.coords[-1])
            along = (c - a) / max(np.hypot(*(c - a)), 1e-6)
            # A handrail (no fence) counts from further off too, if nothing but green lies between: it was drawn by eye.
            reach = 1.2
            if b["k"] == "rail" and g.distance(line) < w / 2 + 2.8:
                s, _ = square(line, 0.5)
                mid = np.array([(np.array(g.interpolate(g.project(Point(q))).coords[0]) * (w / 2 + 0.6) + q * max(0.0, g.distance(Point(q)) - w / 2 - 0.6)) / max(g.distance(Point(q)), w / 2 + 0.6) for q in s])
                reach = 2.8 if np.isin(cells(surface, *mid.T), (ROAD, *FIRM)).mean() < 0.5 else 1.2
            beside = LineString([a - along, *g.coords[1:-1], c + along]).buffer(w / 2 + reach, cap_style="flat")
            kept = []
            for q in pieces:
                near = max(lines_of(q.intersection(beside)), key=lambda e: e.length, default=None)
                if near is None or near.length < 0.5 * g.length:
                    kept.append(q)
                    continue
                e = np.array(near.coords[-1]) - np.array(near.coords[0])
                s, m = square(near, 0.5)
                # One that runs across is opened by `kerbside.open_steps`; one at the top of a wall beside the steps stays.
                if abs(e @ along) < 0.9 * np.hypot(*e) or np.median(np.abs(level(s + m * 0.9) - level(s - m * 0.9))) > 0.7:
                    kept.append(q)
                    continue
                twice.append(near)
                flights[own[k]]["r"] = 1
                kept += [r for r in lines_of(q.difference(beside)) if r.length > 2.5]  # what is left of it only started there
            pieces = kept
        out += [b] if pieces == [line] else [{**b, "p": np.round(shapely.get_coordinates(q), 2).tolist()} for q in pieces]
    at = lambda l: [[round(v) for v in q.interpolate(0.5, normalized=True).coords[0]] for q in l[:12]]
    say("rails that guarded nothing", len(idle), at(idle), "beside steps that have their own", len(twice), at(twice))
    return out


def trees(trees, barriers, drops, flights, surface, houses, ways, hand_set, crown, say):
    """Nothing grows on steps or in a fence: it moves aside to the nearest soil, or goes. `crown(x, z)` asks a photo taken in leaf whether a trunk on paving is still there."""
    steps, lines, homes = STRtree(treads(flights) or [Polygon()]), STRtree([LineString(b["p"]) for b in barriers if b["k"] != "gate" and len(b["p"]) > 1] + [LineString(p) for p in drops if len(p) > 1] or [LineString()]), STRtree(houses)
    room = lambda t: (0.45, 0.45) if t[2] == "bush" else (max(0.4, t[3] / 2),) * 2 if t[2] == "log" else (0.5, 0.35)
    shapely.prepare(ways)
    clear = lambda t, x, z: not len(steps.query(Point(x, z), predicate="dwithin", distance=room(t)[0])) and (t[2] in LOW or not len(lines.query(Point(x, z), predicate="dwithin", distance=room(t)[1])))
    out, told = [], Counter()
    for t in trees:
        x, z = t[0], t[1]
        if (x, z) in hand_set:
            out.append(t)
            continue
        here = int(cells(surface, x, z))
        if crown and t[2] not in LOW and here in FIRM and crown(x, z) is False:
            told["gone in the photo"] += 1
            continue
        if clear(t, x, z):
            out.append(t)
            continue
        for r, k in ((r, k) for r in (0.3, 0.5, 0.8, 1.2, 1.7) for k in range(12)):
            u, v = round(x + r * math.cos(k * math.pi / 6), 1), round(z + r * math.sin(k * math.pi / 6), 1)
            soil = int(cells(surface, u, v))
            if (soil < SOLID and soil not in LAID or soil == here and here in FIRM) and clear(t, u, v) and not shapely.contains_xy(ways, u, v) and not len(homes.query(Point(u, v), predicate="dwithin", distance=0.8)):
                out.append([u, v, *t[2:]])
                told["moved"] += 1
                break
        else:
            told["left out"] += 1
    say("trees and bushes on steps or in fences", dict(told))
    return out


def lamps(lamps, flights, say):
    """Lamp posts drawn in the middle of mapped steps go to the nearer side. Each is [x, z, …]."""
    moved, out = 0, []
    steps = [(LineString(f["p"]), f["w"]) for f in flights if "p" in f]
    tree = STRtree([g.buffer(w / 2 + 0.15, cap_style="flat") for g, w in steps] or [Polygon()])
    for lamp in lamps:
        p = Point(lamp[0], lamp[1])
        for k in tree.query(p, predicate="intersects"):
            g, w = steps[k]
            on = g.interpolate(g.project(p))
            a, b = g.interpolate(max(0, g.project(p) - 0.3)), g.interpolate(min(g.length, g.project(p) + 0.3))
            nx, nz, l = b.y - a.y, a.x - b.x, max(a.distance(b), 1e-6)
            side = 1 if (p.x - on.x) * nx + (p.y - on.y) * nz >= 0 else -1
            r = side * (w / 2 + 0.35) / l
            lamp, moved = [round(on.x + nx * r, 1), round(on.y + nz * r, 1), *lamp[2:]], moved + 1
            break
        out.append(lamp)
    say("lamps moved off steps", moved)
    return out


def in_leaf(pick):
    """Asks the photo about a trunk: False if there is bright bare ground all round it, None if it lies in shade."""
    u, v = (a.ravel() for a in np.meshgrid(np.arange(-2.4, 2.41, 0.3), np.arange(-2.4, 2.41, 0.3)))
    inside = np.hypot(u, v) < 2.45
    u, v = u[inside], v[inside]

    def crown(x, z):
        q = pick(x + u, z + v)
        s = np.maximum(q.sum(1), 0.05)
        if (s < 0.66).mean() > 0.3:
            return None
        return bool(((2 * q[:, 1] - q[:, 0] - q[:, 2] > 0.03 * s) | (q[:, 0] + q[:, 1] - 2 * q[:, 2] > 0.12 * s)).mean() > 0.13)
    return crown


def apart(bldg, say=print):
    """Parts of a house that share ground at the same height draw their roofs in one plane, which flickers: the one that hangs higher above the ground gives way."""
    shapes = [Polygon(b["p"]).buffer(0) for b in bldg]
    n, tree = 0, STRtree(shapes)
    for i, g in enumerate(shapes):
        for j in tree.query(g):
            if j <= i or abs(bldg[i]["h"] - bldg[j]["h"]) > 0.04 or shapes[i].intersection(shapes[j]).area < 0.8:
                continue
            a, b = (i, j) if (bldg[i].get("lo") or 0, -shapes[i].area) >= (bldg[j].get("lo") or 0, -shapes[j].area) else (j, i)
            if bldg[a].get("r") != "flat" or bldg[a].get("e"):
                continue
            left = max(parts(shapes[a].difference(shapes[b].buffer(0.01, join_style=2)).buffer(-0.1, join_style=2).buffer(0.1, join_style=2)), key=lambda p: p.area, default=None)
            if left is not None and left.area > 4 and not left.interiors:
                shapes[a], n = left, n + 1
                bldg[a]["p"] = [[round(x, 2), round(z, 2)] for x, z in left.exterior.coords[:-1]]
    say("houses set apart", n)


def ways_up(specs):
    """The flights up to the terraces below, as in `stairs`."""
    return [{"a": list(a), "b": list(b), "w": w, "n": n} for s in specs for a, b, w, n in s.get("flights", [])]


def terraces(specs, bldg, surface, barriers, drops):
    """Roofs that people walk on, from an area's `TERRACES` ({"o": outline, "y": height, "flights": [(foot, top, width, steps)], "rails": lines}, all heights given). They are cut out of the house, which would stop everybody at its outline.
    Returns floors, barriers, drops and lines that stop people."""
    floors, block = [], []
    for s in specs:
        o = Polygon(s["o"])
        for b in bldg:
            house = Polygon(b["p"], b.get("i", []))
            if b.get("lo") or not house.intersects(o) or house.intersection(o).area < 1:
                continue
            rest, *more = sorted(parts(house.buffer(0).difference(o.buffer(0.02, join_style="mitre"))), key=lambda p: -p.area)
            # A piece that hung on by the terrace alone still belongs to the model of the whole house: its walls stop people all the same.
            block += [np.round(p.exterior.coords, 2).tolist() for p in more if p.area > 1]
            b["p"] = np.round(rest.exterior.coords[:-1], 2).tolist()
            if rest.interiors:
                b["i"] = [np.round(r.coords[:-1], 2).tolist() for r in rest.interiors]
        x0, z0, x1, z1 = (int(math.floor(v)) for v in o.bounds)
        px, pz = np.meshgrid(np.arange(x0, x1 + 1), np.arange(z0, z1 + 1))
        hit = shapely.contains_xy(o, px + 0.5, pz + 0.5) & (surface[z0 + HALF:z1 + 1 + HALF, x0 + HALF:x1 + 1 + HALF] != WATER)
        surface[z0 + HALF:z1 + 1 + HALF, x0 + HALF:x1 + 1 + HALF][hit] = PAVER
        up = ways_up([s])
        shut = shapely.union_all([o.buffer(-1), *treads(up, 0.3)])
        floors.append({"o": [list(p) for p in s["o"]], "y": s["y"], "holes": [], "up": 1, **({"f": up} if s.get("drawn", True) else {})})
        cut = lambda p: [np.round(shapely.get_coordinates(q), 2).tolist() for q in lines_of(LineString(p).difference(shut)) if q.length > 0.4]
        barriers = [q for b in barriers for q in ([b] if len(b["p"]) < 2 or not LineString(b["p"]).intersects(shut) else [{**b, "p": p} for p in cut(b["p"])])]
        drops = [q for p in drops for q in ([p] if len(p) < 2 or not LineString(p).intersects(shut) else cut(p))]
        barriers += [{"k": "rail", "p": [list(p) for p in line], "h": 1.1} for line in s.get("rails", [])]
    return floors, barriers, drops, block
