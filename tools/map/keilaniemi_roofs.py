"""Writes src/world/keilaniemi/measured.ts: the roofs of the offices of Keilaniemi as the city measured them, and of their walls the parts that can be seen.

uv run --with shapely python -I tools/map/keilaniemi_roofs.py <bldg_building_lod2.xml>

Source: City of Espoo, city model, bldg:building_lod2 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx). Positions are metres on Otaniemi's map, heights metres above the sea.
"""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

E0, N0 = 25490400, 6674300
# Name in landmarks.ts -> points near the middles of the city's buildings it is made of.
PLACES = {
    "Keilaranta 1, torni": [(201, 627)], "Keilaranta 1, siipi": [(238, 608)], "Keilaranta 3": [(301, 580)], "Keilaranta 5": [(347, 555)], "Keilaranta 7": [(406, 538)], "Keilaranta 9": [(502, 572)],
    "Keilaranta 4": [(304, 456)], "Keilaranta 6": [(355, 436)], "Keilaranta 8": [(402, 416)], "Keilaranta 10": [(391, 294)], "Keilaranta 12": [(368, 310)],
    "Keilaranta 14": [(309, 374)], "Keilaranta 14, pohjoinen": [(324, 330)], "Keilaranta 16": [(248, 393)], "Keilaranta 16, itäinen": [(282, 363)], "Keilaranta 18": [(216, 421)], "Keilaniementie 10": [(121, 519)],
    "Keilaranta 13": [(518, 376)], "Keilaranta 15": [(515, 335)], "Keilaranta 17": [(513, 290)], "Keilaranta 19": [(512, 254)], "Keilaranta 21": [(556, 238)], "Keilaranta 23": [(593, 233)], "Keilaranta 11": [(493, 426)],
    "Miestentie 5": [(186, 302)], "Miestentie 7": [(213, 298)], "Miestentie 9": [(254, 261)], "Miestentie 3": [(112, 326)],
    "Keilaniemen metroasema, etelä": [(86, 722)], "Keilaniemen metroasema, pohjoinen": [(129, 623)], "Keilaterassi, länsi": [(134, 771)], "Keilaterassi, itä": [(168, 718)],
    "Keilalahdentie 2": [(51, 1129)], "Keilalahdentie 4": [(95, 1249)], "Keilalahdentie 6": [(-14, 1258)], "Keilaranta 10, kansi": [(414, 306)], "Keilaranta 12, kansi": [(327, 387)],
}


def tag(e):
    return e.tag.split("}")[1]


def solids(path):
    for b in ET.parse(path).iter():
        if tag(b) != "Building":
            continue
        faces = []
        for s in b.iter():
            if tag(s) != "RoofSurface":
                continue
            for r in s.iter():
                if tag(r) == "exterior":
                    q = [float(v) for p in r.iter() if tag(p) in ("pos", "posList") for v in p.text.split()]
                    v = [(q[i] - E0, N0 - q[i + 1], q[i + 2]) for i in range(0, len(q) - 2, 3)]
                    g = Polygon([p[:2] for p in v]).buffer(0) if len(v) > 3 else Polygon()
                    if g.area > 0.5:
                        faces.append((g, v))
        if faces:
            pts = [p for _, v in faces for p in v]
            yield (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)), faces


def plane(v):
    """a, b, c of y = a x + b z + c through the points of a face."""
    import numpy as np
    m = np.array([(x, z, 1) for x, z, _ in v])
    return np.linalg.lstsq(m, np.array([p[2] for p in v]), rcond=None)[0]


def parts(faces):
    """Level faces of about the same height as one; sloping ones as they are. (outline, height at a point, sloping)"""
    level, out = [], []
    for g, v in faces:
        hs = [p[2] for p in v]
        if max(hs) - min(hs) < 0.7:
            level.append((sum(hs) / len(hs), g))
        elif g.area > 6:
            a, b, c = plane(v)
            out.append((g, lambda x, z, a=a, b=b, c=c: a * x + b * z + c, True))
    level.sort(key=lambda p: -p[0])
    groups = []
    for h, g in level:
        if groups and abs(groups[-1][0] - h) < 0.45:
            groups[-1][1].append(g)
        else:
            groups.append((h, [g]))
    over = Polygon()
    for h, gs in groups:
        g = unary_union(gs).buffer(0.12, join_style=2).buffer(-0.12, join_style=2).difference(over)
        for p in getattr(g, "geoms", [g]):
            if p.area > 7:
                out.append((p.simplify(0.3), lambda x, z, h=h: h, False))
        over = unary_union([over, g])
    return out


def pieces(own, everything):
    for g, top, slope in own:
        others = [p for p in everything if p[0] is not g and p[0].distance(g) < 1]
        g = g.simplify(0.15)
        g = Polygon(g.exterior, [i for i in g.interiors if Polygon(i).area > 4])
        walls = []
        for ring in [g.exterior, *g.interiors]:
            pts = list(ring.coords)
            if ring.is_ccw == (ring is g.exterior):  # walk with the building on one side: outside is to the left, seen with north up
                pts.reverse()
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                n = math.hypot(bx - ax, bz - az)
                if n < 0.05:
                    continue
                ux, uz = (bx - ax) / n, (bz - az) / n
                k = max(1, round(n / 0.8))

                def foot(u):
                    for o in (0.45, -0.45):
                        q = Point(ax + ux * u - uz * o, az + uz * u + ux * o)
                        if g.contains(q):
                            continue
                        return max((t(q.x, q.y) for p, t, _ in others if p.contains(q)), default=None)
                    return None
                runs = []
                for i in range(k):
                    y = foot(n * (i + 0.5) / k)
                    if runs and (runs[-1][1] is None) == (y is None) and (y is None or abs(runs[-1][1] - y) < 0.5):
                        runs[-1][2] = i + 1
                    else:
                        runs.append([i, y, i + 1])
                for i, y, j in runs:
                    p, q = [(ax + ux * n * c / k, az + uz * n * c / k) for c in (i, j)]
                    a, b = top(*p), top(*q)
                    if y is None or max(a, b) > y + 0.35:
                        walls.append([round(v, 2) for v in (*p, a, *q, b)] + ([] if y is None else [round(y, 2)]))
        rings = [[[round(x, 2), round(z, 2), round(top(x, z), 2)] for x, z in list(r.coords)[:-1]] for r in [g.exterior, *g.interiors]]
        yield {"r": rings, "w": walls, **({"s": 1} if slope else {})}


def once(parts):
    """Roofs of the model overlap, and each brought the same wall with it: two walls in one plane flicker in the game, windows and all. The highest stays, of the others only what it leaves uncovered."""
    flat = [Polygon([q[:2] for q in p["r"][0]]).buffer(0) for p in parts]
    high = [sum(q[2] for q in p["r"][0]) / len(p["r"][0]) for p in parts]
    whole = []  # the same roof twice becomes one with the walls of both
    for i, p in enumerate(parts):
        same = next((k for k, j in whole if abs(high[i] - high[j]) < 0.5 and flat[i].intersection(flat[j]).area > 0.9 * max(flat[i].area, flat[j].area)), None)
        if same is None:
            whole.append((len(whole), i))
        else:
            j = whole[same][1]
            parts[j] = {**parts[j], "w": parts[j]["w"] + p["w"]}
    if len(whole) < len(parts):
        print(f"   roofs listed twice: {len(parts)} -> {len(whole)}")
    parts = [parts[i] for _, i in whole]
    walls = sorted(((max(w[2], w[5]), i, w) for i, p in enumerate(parts) for w in p["w"]), key=lambda e: -e[0])
    kept, before = [], len(walls)
    for _, i, w in walls:
        todo = [w]
        for _, k in kept:
            (ax, az, ah, bx, bz, bh), foot = k[:6], k[6] if len(k) > 6 else None
            n = math.hypot(bx - ax, bz - az)
            ux, uz = (bx - ax) / n, (bz - az) / n
            rest = []
            for j in todo:
                p, q, lj = (j[0], j[1]), (j[3], j[4]), math.hypot(j[3] - j[0], j[4] - j[1])
                u0, u1 = [(x - ax) * ux + (z - az) * uz for x, z in (p, q)]
                away = max(abs((x - ax) * uz - (z - az) * ux) for x, z in (p, q))
                lo, hi = max(0, min(u0, u1)), min(n, max(u0, u1))
                if lj < 0.02 or away > 0.12 or abs(u1 - u0) < 0.97 * lj or hi - lo < 0.08:
                    rest.append(j)
                    continue
                at = lambda u: (u - u0) / (u1 - u0)  # share along j
                top = lambda s: j[2] + (j[5] - j[2]) * s
                s0, s1 = sorted((at(lo), at(hi)))
                over = min(ah, bh)
                if foot is not None and max(top(s0), top(s1)) <= foot + 0.1 or max(top(s0) , top(s1)) > max(ah, bh) + 0.1 or (min(ah, bh) < max(ah, bh) - 0.1 and max(abs(top(at(u)) - (ah + (bh - ah) * u / n)) for u in (lo, hi)) > 0.1 and max(top(s0), top(s1)) > over):
                    rest.append(j)  # one stands on the other, or they cross
                    continue
                cut = lambda s, e, h=None: [round(v, 2) for v in (p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, top(s) if h is None else h, p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, top(e) if h is None else h)] + j[6:]
                rest += [cut(a, b) for a, b in ((0, s0), (s1, 1)) if (b - a) * lj > 0.08]
                if foot is not None and foot - (j[6] if len(j) > 6 else -1e9) > 0.35:
                    rest.append(cut(s0, s1, min(foot, top(s0), top(s1))))
            todo = rest
        kept += [(i, j) for j in todo]
    out = [{**p, "w": [w for i, w in kept if i == n]} for n, p in enumerate(parts)]
    if sum(len(p["w"]) for p in out) != before:
        print(f"   walls listed twice: {before} -> {len(kept)}")
    return out


def main():
    all_solids = list(solids(sys.argv[1]))
    out, found = {}, {}
    for name, places in PLACES.items():
        faces = []
        for x, z in places:
            (cx, cz), f = min(all_solids, key=lambda s: math.hypot(s[0][0] - x, s[0][1] - z))
            assert math.hypot(cx - x, cz - z) < 6, (name, cx, cz)
            faces += f
        found[name] = parts(faces)
    everything = [p for ps in found.values() for p in ps]
    for name, own in found.items():
        out[name] = once(list(pieces(own, everything)))
        print(f"{name:36s} {len(out[name]):3d} parts, {sum(len(p['w']) for p in out[name]):3d} walls, top {max(p[2] for q in out[name] for p in q['r'][0]):.1f}, in it {[round(v, 1) for v in max(own, key=lambda p: p[0].area)[0].representative_point().coords[0]]}")
    head = '''// The offices of Keilaniemi as the city measured them. Written by tools/map/keilaniemi_roofs.py: do not edit.
// Source: City of Espoo, city model, bldg:building_lod2 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx).

/** `r`: outline and holes of a stretch of roof as [x, z, height above the sea]. `w`: its walls as [x, z, top, x, z, top], and where a lower roof meets the wall the height of that. `s`: it slopes. */
export interface Part { r: number[][][]; w: number[][]; s?: number }
export const MEASURED: Record<string, Part[]> = {
'''
    body = "".join(f"  {json.dumps(n, ensure_ascii=False)}: {json.dumps(p, separators=(',', ':'))},\n" for n, p in out.items())
    Path(__file__).parents[2].joinpath("src/world/keilaniemi/measured.ts").write_text(head + body + "};\n")


if __name__ == "__main__":
    main()
