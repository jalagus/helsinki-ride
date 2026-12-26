"""Pictures of the walls of Espoo's buildings, from the textures of the city model, to read colours and windows from. For looking and measuring only: all that reaches the game is one mean colour for each ordinary house.

    AREA=otaniemi uv run tools/map/espoo_walls.py            # fetch the largest walls of every building and write what colour they are: cache/<area>/espoo/walls.json, read by espoo.py
    AREA=otaniemi uv run tools/map/espoo_walls.py 82 -549 out.jpg    # one sheet with the walls of the building at a point, each with its length, height and the way it faces

City of Espoo, city model, bldg:building_lod3 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pillow", "pyproj", "contourpy"]
# ///
import json
import math
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import MultiPoint, Point

import espoo

DIR = espoo.DIR / "walls"
PER = 3  # walls fetched of each building


def walls():
    """Of each building: its number and outline, and its walls as (length, height, way it faces, middle, address of the picture), largest first."""
    for _, e in ET.iterparse(espoo.DIR / "bldg_building_lod3.xml"):
        if espoo._name(e) != "Building":
            continue
        n = next(((c[0].text or "").strip() for c in e if c.get("name") == "rakennustunnus"), None)
        at, res, all_ = {}, [], []
        for t in e.iter():
            if espoo._name(t) == "ParameterizedTexture":
                uri = next((c.text for c in t if espoo._name(c) == "imageURI"), "")
                for c in t:
                    if espoo._name(c) == "target":
                        at[c.get("uri", "").lstrip("#")] = uri
        for s in e.iter():
            if espoo._name(s) != "WallSurface":
                continue
            for p in s.iter():
                if espoo._name(p) != "Polygon":
                    continue
                uri, q = at.get(p.get("{http://www.opengis.net/gml}id"), ""), espoo._points(p)
                if len(q) < 3:
                    continue
                a, b = max(((a, b) for a in q for b in q), key=lambda s: math.dist(s[0][:2], s[1][:2]))
                l, h = math.dist(a[:2], b[:2]), max(v[2] for v in q) - min(v[2] for v in q)
                all_ += [v[:2] for v in q]
                if l < 1 or "Building_" in uri or not uri.startswith("https://kartat.espoo.fi/"):
                    continue
                r = np.array([(v[0], -v[1], v[2]) for v in q])
                nrm = sum(np.cross(r[i], r[(i + 1) % len(r)]) for i in range(len(r)))
                way = "N" if nrm[1] > abs(nrm[0]) else "S" if -nrm[1] > abs(nrm[0]) else "E" if nrm[0] > 0 else "W"
                res.append((round(l, 1), round(h, 1), way, (round(sum(v[0] for v in q) / len(q), 1), round(sum(v[1] for v in q) / len(q), 1)), uri))
        if all_:
            res.sort(key=lambda w: -w[0] * w[1])
            yield n, MultiPoint(all_).convex_hull, res
        e.clear()


def get(uri):
    path = DIR / uri.rsplit("/", 1)[-1]
    if not path.exists():
        for wait in (3, 15, None):
            try:
                with urllib.request.urlopen(urllib.request.Request(uri, headers={"User-Agent": "helsinki-map-build/1.0"}), timeout=60) as r:
                    path.write_bytes(r.read())
                break
            except Exception:
                if wait is None:
                    return None
                time.sleep(wait)
    try:
        return Image.open(path).convert("RGB")
    except Exception:
        return None


def brick(im):
    """How much of a wall is reddish, and what colour that is. Full sun pales brick, and rows of blinds hide it from the mean."""
    a = np.asarray(im.resize((max(1, min(im.width, 160)), max(1, min(im.height, 80)))), float).reshape(-1, 3)
    r, g, b = a.T
    red = (r > 30) & (r > 1.08 * g) & (r > 1.15 * b) & (g < 1.35 * b)
    return float(red.mean()), np.median(a[red], 0) if red.any() else None


def colour(im):
    """The usual colour of a wall in light: neither glass, nor leaves, nor shade."""
    a = np.asarray(im.resize((max(1, min(im.width, 160)), max(1, min(im.height, 80)))), float).reshape(-1, 3)
    light = a.mean(1)
    leaf = a[:, 1] > np.maximum(a[:, 0], a[:, 2]) + 4
    a = a[(light > max(45, np.percentile(light, 35))) & ~leaf & (light < 245)]
    return np.median(a, 0) if len(a) > 60 else None


def main():
    DIR.mkdir(exist_ok=True)
    if len(sys.argv) > 2:
        p = Point(float(sys.argv[1]), float(sys.argv[2]))
        n, _, w = min(((n, g, w) for n, g, w in walls() if g.distance(p) < 5 and w), key=lambda q: q[1].centroid.distance(p))
        cells = [(q, im) for q in w[:int(sys.argv[4]) if len(sys.argv) > 4 else 14] if (im := get(q[4]))]
        W, x, y, row = Image.new("RGB", (1600, 1600), "white"), 4, 4, 0
        d = ImageDraw.Draw(W)
        for (l, h, way, mid, _), im in cells:
            s = min(12, 1590 / l, 420 / max(h, 1))
            im = im.resize((max(1, int(l * s)), max(1, int(h * s))))
            if x + im.width > 1598:
                x, y, row = 4, y + row + 18, 0
            W.paste(im, (x, y + 12))
            d.text((x, y), f"{way} {l:.0f}x{h:.0f} at {mid[0]:.0f},{mid[1]:.0f}", fill="red")
            x, row = x + im.width + 8, max(row, im.height)
        W.crop((0, 0, 1600, min(1600, y + row + 16))).save(sys.argv[3])
        print(n, len(w), "walls")
        return
    every = [(n, w[:PER if g.area > 350 else 1]) for n, g, w in walls() if n and g.area > 60]
    uris = [q[4] for _, w in every for q in w]
    with ThreadPoolExecutor(4) as pool:
        seen = dict(zip(uris, pool.map(lambda u: (im := get(u)) and (colour(im), brick(im)), uris)))
    out = {}
    for n, w in every:
        known = [(q[0] * q[1], *seen[q[4]]) for q in w if seen.get(q[4])]
        c = sorted(((a, p) for a, p, _ in known if p is not None), key=lambda p: -p[1].mean())
        c = c[:max(1, len(c) // 2)]  # walls in the sun tell more than those in shade
        if c:
            out[n] = [int(q) for q in sum(a * p for a, p in c) / sum(a for a, _ in c)]
            red = [(a * k, p) for a, _, (k, p) in known if p is not None]
            if red:  # the share of all walls that is reddish, and its colour
                out[n] += [round(sum(a for a, _ in red) / sum(a for a, *_ in known), 2), *(int(q) for q in sum(a * p for a, p in red) / sum(a for a, _ in red))]
    (espoo.DIR / "walls.json").write_text(json.dumps(out))
    print("walls with a colour", len(out), "of", len(every))


if __name__ == "__main__":
    main()
