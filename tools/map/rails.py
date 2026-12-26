"""Tram and light rail tracks, by rule from OpenStreetMap: one line per track in the direction it is run, and its stops. src/world/rails.ts draws them and src/world/trams.ts runs on them."""
import math

import numpy as np
import shapely
from scipy import ndimage
from shapely import STRtree
from shapely.geometry import LineString

KINDS = {"tram", "light_rail"}
OWN = {"separate", "curb", "divider"}  # not shared with cars: `tram:segregation:physical`
CLEAR = 1.75   # metres to each side of the middle that a tram and its mirrors take
SHORTEST = 400  # metres: trams.ts runs none on less, and rails without trams look forgotten
BED = 1.3      # half the width of a track's own bed


def straightest(p, options):
    """Where a tram goes on at a set of points: the way that turns least."""
    a = p[-1] - p[-2]
    turn = lambda q: abs(math.atan2(a[0] * (q[1] - q[0])[1] - a[1] * (q[1] - q[0])[0], float(np.dot(a, q[1] - q[0]))))
    return min(options, key=lambda k: turn(k[1]))


def even(p):
    """Tracks bend evenly, however few points they were drawn with. Ends stay where they are."""
    line = LineString(p)
    n = max(2, round(line.length))
    q = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, n + 1)))
    pad = np.vstack([2 * q[0] - q[8:0:-1], q, 2 * q[-1] - q[-2:-10:-1]]) if n > 9 else q
    s = ndimage.gaussian_filter1d(pad, 2.2, axis=0, mode="nearest")
    s = s[8:-8] if n > 9 else s
    s[0], s[-1] = q[0], q[-1]
    return shapely.get_coordinates(LineString(s).simplify(0.015))


def collect(ways, nodes, area, say):
    """`rails` for the map file, the beds of tracks that have their own, and the room trams need."""
    legs = [(w, np.asarray(w["pts"], float)) for w in ways if w["t"].get("railway") in KINDS and w["t"].get("service") not in ("yard", "siding") and w["t"].get("tunnel") in (None, "no")]
    if not legs:
        return {}, [], shapely.Polygon()
    legs = [(w, p[::-1] if w["t"].get("oneway") == "-1" else p) for w, p in legs]
    key = lambda p: (round(float(p[0]), 1), round(float(p[1]), 1))
    out, into = {}, {}
    for k, (_, p) in enumerate(legs):
        out.setdefault(key(p[0]), []).append((k, p))
        into.setdefault(key(p[-1]), []).append(k)
    used, runs = set(), []
    # Runs begin where nothing leads in; what is left after them are rings.
    for k in sorted(range(len(legs)), key=lambda k: key(legs[k][1][0]) in into):
        if k in used:
            continue
        used.add(k)
        run = [legs[k][1]]
        while True:
            options = [o for o in out.get(key(run[-1][-1]), []) if o[0] not in used]
            if not options:
                break
            j, p = straightest(run[-1], options)
            used.add(j)
            run.append(p)
        runs.append(np.vstack([run[0]] + [p[1:] for p in run[1:]]))
    # Where tracks join, the longer run goes on and the shorter one ends: a siding does not take over the line it feeds.
    size = lambda p: float(np.hypot(*np.diff(p, axis=0).T).sum()) if len(p) > 1 else 0.0
    for a in range(len(runs)):
        for b in range(len(runs)):
            at = [k for k in range(1, len(runs[b]) - 1) if key(runs[b][k]) == key(runs[a][-1])] if a != b else []
            if at and size(runs[a]) > size(runs[b][:at[0] + 1]):
                runs[a], runs[b] = np.vstack([runs[a], runs[b][at[0] + 1:]]), runs[b][:at[0] + 1]
    inside = area.buffer(-1.5)
    lines = [LineString(even(shapely.get_coordinates(q))) for r in runs for q in shapely.get_parts(LineString(r).intersection(inside)) if q.length > 25]
    if not lines or max(q.length for q in lines) < SHORTEST:
        say("tram tracks left out: too short for a tram to run on", [round(q.length) for q in lines])
        return {}, [], shapely.Polygon()
    tree, stops = STRtree(lines), [[] for _ in lines]
    for t, p in nodes:
        if t.get("railway") == "tram_stop" and inside.contains(p):
            k = int(tree.nearest(p))
            if lines[k].distance(p) < 7:  # often mapped on the platform
                stops[k].append([round(float(lines[k].project(p)), 1), t.get("name", "")])
    # Where only the station is mapped, between its platforms, every track that passes it stops there.
    for t, p in nodes:
        if t.get("railway") == "station" and "yes" in (t.get("light_rail"), t.get("tram")) and inside.contains(p):
            for q, known in zip(lines, stops):
                at = float(q.project(p))
                if q.distance(p) < 16 and 20 < at < q.length - 20 and all(abs(at - s) > 60 for s, _ in known):
                    known.append([round(at, 1), t.get("name", "").removesuffix(" (M)")])
    own = [LineString(p).buffer(BED, cap_style="flat") for w, p in legs if w["t"].get("tram:segregation:physical") in OWN and w["t"].get("bridge") in (None, "no")]
    say("tram tracks m", round(sum(q.length for q in lines)), "runs", len(lines), "stops", sum(map(len, stops)))
    rails = [{"p": np.round(shapely.get_coordinates(q), 2).tolist(), "s": sorted(s)} for q, s in zip(lines, stops)]
    return {"rails": rails}, own, shapely.union_all([q.buffer(CLEAR) for q in lines])


def lamps(track, streets, known):
    """One lamp about every 28 m over tram streets that would be dark, also where the tracks lie between two carriageways."""
    wires = shapely.union_all([LineString(r["p"]) for r in track["rails"]])
    shapely.prepare(wires)
    out, lit = [], [(p.x, p.y) for p in known]
    for q in streets:
        for d in np.arange(2, q.length, 4):
            p = q.interpolate(d)
            if wires.dwithin(p, 17) and all(math.dist(l, (p.x, p.y)) > 28 for l in lit):
                out.append(p)
                lit.append((p.x, p.y))
    return out
