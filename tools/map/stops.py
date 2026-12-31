# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj"]
# ///
"""Raised platforms of trams and light rail with their long shelters, by rule from OpenStreetMap: `world.platforms`, drawn by src/world/platforms.ts.

    AREA=otaniemi uv run tools/map/stops.py     # puts new ones into an existing map in a few seconds

Only stops whose platform is mapped as an area get one. Trams in a street stop at its pavement and keep the ordinary shelter.
"""
import gzip
import json
import math

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

from area import CACHE, E0, HALF, N0, OUT
from hand import given

ROOM = 1.34      # metres from the middle of a track to the edge of its platform: a tram is 2.4 m wide
FAR = 6          # a track further off than this belongs to another platform
NARROWEST = 2.2  # room for a shelter and to walk past it
SHORTEST = 15    # what a crossing way leaves of a platform must be this long
SHELTER, SMALL = 10, 6  # length of a shelter where nobody has measured it; the second where several stand in a row
_gk = Transformer.from_crs(4326, 3879, always_xy=True)


def local(points):
    e, n = _gk.transform([p["lon"] for p in points], [p["lat"] for p in points])
    return np.column_stack([np.asarray(e) - E0, N0 - np.asarray(n)])


def mapped():
    """Outlines of platforms above ground, and their names. Halves that touch are one."""
    found = []
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t = e.get("tags") or {}
        if t.get("railway") != "platform" or t.get("subway") == "yes" or str(t.get("layer", "0")).startswith("-") or t.get("tunnel") or len(e.get("geometry") or []) < 4:
            continue
        p = Polygon(local(e["geometry"]))
        if p.is_valid and max(map(abs, p.bounds)) < HALF - 5:
            found.append((p, t))
    whole = unary_union([p.buffer(0.05) for p, _ in found])
    for p in getattr(whole, "geoms", [whole]) if found else []:
        t = next(t for q, t in found if q.intersects(p))
        yield p, t.get("name", ""), t.get("name:sv", "")


def behind(world, face, back, half, rel, place, surface, road):
    """Where the back of a platform with one track must be: the map's outline often holds the cycle path or the lane behind it as well. All is measured towards the track, `face` its edge there.
    `surface` is the ground of the whole map and `road` its classes for that: a street's width is a guess, its ground is not."""
    ends = [back]
    room = Polygon([(-half, back - 6), (half, back - 6), (half, face), (-half, face)])
    for e in world["edges"] + (world.get("drives") or []):
        if "d" in e:
            continue
        part = LineString(rel(e["p"])).intersection(room)
        for l in getattr(part, "geoms", [part]):
            if l.geom_type == "LineString" and l.length > 8 and l.bounds[2] - l.bounds[0] > 3 * (l.bounds[3] - l.bounds[1]):  # one that crosses is cut out of its length instead
                ends.append(l.bounds[3] + (e["w"] / 2 if e["k"] in ("cycleway", "footway", "path", "pedestrian", "service") else 0) + 0.15)
    if surface is not None:
        across = np.arange(back, face, 0.25)
        for v in np.arange(-half, half, 0.5):
            q = np.clip((place(v, across) + HALF).astype(int), 0, 2 * HALF - 1)
            on = np.isin(surface[q[:, 1], q[:, 0]], road)
            if on.any():
                ends.append(across[np.flatnonzero(on)[-1]] + 0.6)
    return max(ends)


def find(world, say=print, surface=None, road=()):
    tracks, out, old = [LineString(r["p"]) for r in world.get("rails") or []], [], world.get("platforms") or []
    shelters, bins, lamps, barriers = (list(world[k]) for k in ("shelters", "bins", "lamps", "barriers"))
    for o in old:  # run again on a map that has them: its shelters are asked for once more
        s, c = math.sin(o["a"]), math.cos(o["a"])
        shelters += [[o["x"] + s * v, o["z"] + c * v, 0] for v, _ in o["s"]]
    for outline, name, other in mapped():
        box = np.array(outline.minimum_rotated_rectangle.exterior.coords)
        sides = np.hypot(*(box[1:3] - box[:2]).T)
        near = [t for t in tracks if t.distance(outline) < FAR]
        if not near:
            continue
        i = int(np.argmax(sides))
        o, half = np.array(outline.minimum_rotated_rectangle.centroid.coords[0]), sides[i] / 2
        # It lies along its track, whatever the outline in the map does.
        t = min(near, key=lambda t: t.distance(Point(o)))
        d = [np.array(t.interpolate(t.project(Point(o + (box[i + 1] - box[i]) / sides[i] * k * half))).coords[0]) for k in (-0.9, 0.9)]
        ax = (d[1] - d[0]) / np.hypot(*(d[1] - d[0]))
        right = np.array([ax[1], -ax[0]])  # the way the game counts: along (sin a, cos a), to the right (cos a, -sin a)
        rel = lambda p: np.array(p) @ np.column_stack([ax, right]) - np.array([o @ ax, o @ right])
        across = [float(rel(p)[1]) for p in outline.exterior.coords]
        edge = {1: max(across), -1: -min(across)}
        faces = []
        for side in (1, -1):
            gaps = []
            for v in np.linspace(-half, half, 40):
                p = o + ax * v
                hits = [t.intersection(LineString([p, p + right * side * (FAR + 3)])) for t in near]
                gaps += [min(Point(p).distance(h) for h in hits if not h.is_empty)] if any(not h.is_empty for h in hits) else []
            if gaps and min(gaps) - edge[side] < 2.4:
                edge[side] = min(gaps) - ROOM
                faces.append(side)
        if not faces:
            continue
        # Railings on it stand along its back: they become its own, and it ends just behind them.
        rails, rest = [], []
        for b in barriers:
            q = rel(b["p"])
            if b["k"] in ("rail", "fence", "guard") and len(faces) == 1 and np.abs(q[:, 0]).max() < half + 3 and all(edge[-faces[0]] - 1.6 < v < edge[-faces[0]] + 0.9 for v in -q[:, 1] * faces[0]):
                rails.append((q[:, 0].min(), q[:, 0].max(), float(np.median(-q[:, 1] * faces[0]))))
            else:
                rest.append(b)
        barriers, all_ = rest, barriers
        if rails:
            edge[-faces[0]] = max(r[2] for r in rails) + 0.22
        if len(faces) == 1:
            f = faces[0]
            back = behind(world, edge[f], -edge[-f], half, lambda p: rel(p) * [1, f], lambda v, t: o + ax * v + np.outer(t, right * f), surface, road)
            if back > -edge[-f] and edge[f] - back < NARROWEST:
                say(f"a tram platform reaches {back + edge[-f]:.1f} m into the way behind it, but would be {edge[f] - back:.1f} m wide without that: {name}, {o.round().astype(int).tolist()}")
                back = min(back, max(edge[f] - NARROWEST, -edge[-f]))
            if rails and back > -edge[-f] + 0.4:  # they hold those on the way behind it, not those who wait
                barriers, rails = all_, []
            edge[-f] = -back
        # Ways across it stay level: what they take is cut off.
        free = LineString([(-half, 0), (half, 0)])
        for e in world["edges"] + (world.get("drives") or []):
            if "d" in e:
                continue
            q = LineString(rel(e["p"])).buffer(e["w"] / 2 + 0.3, cap_style="flat").intersection(Polygon([(-half, -edge[-1]), (half, -edge[-1]), (half, edge[1]), (-half, edge[1])]))
            for part in getattr(q, "geoms", [q]):
                if part.is_empty or part.area < 0.1:
                    continue
                y0, y1 = part.bounds[1] + edge[-1], edge[1] - part.bounds[3]
                if min(y0, y1) < 0.6 and part.bounds[3] - part.bounds[1] > 0.6 * (edge[1] + edge[-1]) or min(y0, y1) > 0.3:
                    free = free.difference(LineString([(part.bounds[0], 0), (part.bounds[2], 0)]))
        first = len(out)
        measured = [(float(rel(c[:2])[0]), c[2]) for c in given("CANOPIES") if outline.distance(Point(c[:2])) < 2]
        for part in free.geoms if isinstance(free, MultiLineString) else [free]:
            v0, v1 = part.bounds[0], part.bounds[2]
            if v1 - v0 < SHORTEST:
                continue
            mid = o + ax * (v0 + v1) / 2 + right * (edge[1] - edge[-1]) / 2
            here = [float(rel(s[:2])[0]) for s in shelters if outline.distance(Point(s[:2])) < 1.5]
            stand = [m for m in measured if v0 < m[0] < v1] or [(v, SMALL if len(here) > 1 else SHELTER) for v in here if v0 < v < v1] or [(0, SHELTER)]
            c, w = (v0 + v1) / 2, edge[1] + edge[-1]
            p = {"x": round(float(mid[0]), 2), "z": round(float(mid[1]), 2), "a": round(math.atan2(ax[0], ax[1]), 4), "l": round(v1 - v0, 2), "w": round(w, 2), "t": faces, "n": name, "s": [[round(v - c, 2), l] for v, l in sorted(stand)]}
            if other and other != name:
                p["o"] = other
            r = [[round(max(a, v0) - c, 2), round(min(b, v1) - c, 2)] for a, b, _ in sorted(rails) if min(b, v1) - max(a, v0) > 1]
            if not r:
                r = next((q.get("r") for q in old if math.hypot(q["x"] - p["x"], q["z"] - p["z"]) < 3), None)
            if r:
                p["r"] = r
            out.append(p)
        shelters = [s for s in shelters if outline.distance(Point(s[:2])) > 1.5]
        bins = [b for b in bins if outline.distance(Point(b)) > 1]
        # Lamps stand along the back, or in the middle between two tracks, and beside a shelter, not in it.
        for k, l in enumerate(lamps):
            v, u = rel(l[:2])
            on = next((p for p in out[first:] if outline.distance(Point(l[:2])) < 1 and abs(v - rel([p["x"], p["z"]])[0]) < p["l"] / 2), None)
            if on is None:
                continue
            c = rel([on["x"], on["z"]])
            v -= c[0]
            for at, length in on["s"]:
                if abs(v - at) < length / 2 + 1.2:
                    v = at + math.copysign(length / 2 + 1.7, v - at)
            u = 0 if len(faces) > 1 else -faces[0] * (on["w"] / 2 - 0.32)
            q = np.array([on["x"], on["z"]]) + ax * v + right * u
            lamps[k] = [round(float(q[0]), 1), round(float(q[1]), 1), *l[2:]]
    if out:
        say(f"tram platforms: {len(out)}, with {sum(len(p['s']) for p in out)} shelters")
    return {"platforms": out, "shelters": shelters, "bins": bins, "lamps": lamps, "barriers": barriers} if out else {"platforms": []}


if __name__ == "__main__":
    path = OUT / "world.json.gz"
    world = json.loads(gzip.decompress(path.read_bytes()))
    import compare
    surface = compare.ground(gzip.decompress((OUT / "ground.bin.gz").read_bytes()), HALF)["surface"]
    world.update(find(world, surface=surface, road=(1, 16)))  # ROAD and PAINT in build.py
    path.write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False).encode(), 9))
    print("put into", path)
