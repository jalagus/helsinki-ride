"""Houses beyond the map that stand on another of our own maps: that one has them measured, with parts and heights, where the open map often has one outline and no height.

Used by far.py. Build the neighbour first; after a new area is built, run far.py again for every older one that sees it.
"""
import gzip
import json
import re
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree, affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

import seen
from area import AREAS, E0, ID, N0, OUT

ROOT = Path(__file__).parents[2]
# Where the finished maps are: beside these tools, or, for a copy of them made for a build, beside the ones its cache is linked to.
FINISHED = [d for d in dict.fromkeys((ROOT / "public" / "map", (Path(__file__).parent / "cache").resolve().parents[2] / "public" / "map")) if d.is_dir()]
FAR_MATERIALS = {"plaster", "brick", "concrete", "wood", "metal", "stone", "glass", "render"}  # those farShore.ts can draw


def built(area):
    """The finished map of an area: beside the one being built, or else the one in use."""
    if not FINISHED:  # without them the far shore would be made of houses from the open map, metres off, and only a line in the log would say so
        raise RuntimeError(f"no public/map beside {ROOT} or its cache: the houses of the maps next door are read from there")
    sub = "" if area == "lauttasaari" else area
    for d in ((OUT if ID == "lauttasaari" else OUT.parent) / sub, *(d / sub for d in FINISHED)):
        if (d / "world.json.gz").exists() and (d / "ground.bin.gz").exists():
            return d
    return None


def measured():
    """Stretches of roof by the name of the building, from the files the *_roofs.py tools write: outline and height above the sea."""
    out = {}
    if not (ROOT / "src" / "world").is_dir():  # a copy of the tools alone: hundreds of houses would be missing without a word
        raise SystemExit(f"{ROOT}/src/world is missing: the measured shapes of houses are read from there")
    for path in ROOT.glob("src/world/*/measured.ts"):
        for name, parts in re.findall(r"^ {2}(\"(?:[^\"\\]|\\.)*\"): (\[.*\]),?$", path.read_text(), re.M):
            out[json.loads(name)] = [(Polygon([q[:2] for q in p["r"][0]]).buffer(0), max(q[2] for q in p["r"][0])) for p in json.loads(parts) if len(p["r"][0]) > 3]
    return out


def houses(home):
    """What our other maps know outside `home`: the ground they cover, and [(outline, height, kind, name, look)] in the metres of this map."""
    roofs, region, out = measured(), Polygon(), []
    for area, a in AREAS.items():
        if area == ID:
            continue
        d = built(area)
        if d is None:
            print(f"  the map of {area} is not built: its houses are drawn from the open map, as far as that knows them")
            continue
        world, dx, dz = json.loads(gzip.decompress((d / "world.json.gz").read_bytes())), a.e - E0, N0 - a.n
        raw = gzip.decompress((d / "ground.bin.gz").read_bytes())
        n = 2 * a.half // 4 + 1
        heights = np.frombuffer(raw, "<u2", n * n, 8).reshape(n, n) / 500 - 5
        mine = affinity.translate(Polygon(a.known) if a.known else box(-a.half, -a.half, a.half, a.half), dx, dz).buffer(-4).difference(home).difference(region)
        if mine.is_empty:
            continue
        region = unary_union([region, mine])
        known = [(Point(x, z), stuff, colour, lines) for q, (x, z), _, stuff, colour, _, lines in seen.KNOWN if q == area]
        done = set()
        for b in world["buildings"]:
            p = Polygon(b["p"]).buffer(0)
            if p.is_empty or not mine.contains(affinity.translate(p, dx, dz).representative_point()):
                continue
            look = next((tuple(more) for at, *more in known if p.contains(at)), None)
            name = b.get("n", "")
            foot = lambda q: float(np.median([heights[min(n - 1, max(0, round((z + a.half) / 4))), min(n - 1, max(0, round((x + a.half) / 4)))] for x, z in shapely.get_coordinates(q)]))
            if name in seen.PARTS or name in roofs:
                if name in done:
                    continue
                done.add(name)
                level = foot(p)
                pieces = seen.PARTS[name] if name in seen.PARTS else [(q, top - level) for q, top in roofs[name] if q.geom_type == "Polygon" and q.area > 25]
            else:
                pieces = [(p, b["h"])]
            kind = 2 if b["u"] in ("house", "cabin") and p.area < 420 else 0 if b["u"] == "home" else 1
            if not look and b["m"] in FAR_MATERIALS:  # without a colour farShore.ts takes one that goes with the material
                look = (b["m"], b["c"] if re.fullmatch(r"#[0-9a-f]{6}", b.get("c") or "") else "")
            # An outline that crosses itself falls into several when it is mended.
            for q, tall in ((q, tall) for g, tall in pieces for q in shapely.get_parts(g)):
                if q.area > 40 and tall > 2:
                    out.append((affinity.translate(q, dx, dz), tall, kind, name, look))
    return region, out


def replace(found, looks, home):
    """`found` and `looks` as seen.dress() returns them, with the houses of our own maps in place of what the open map has there."""
    region, ours = houses(home)
    if region.is_empty:
        return found, looks
    tree = STRtree([h[0].representative_point() for h in found])
    gone = set(tree.query(region, predicate="contains").tolist())
    new, kept = [], {}
    for k, h in enumerate(found):
        if k not in gone:
            if k in looks:
                kept[len(new)] = looks[k]
            new.append(h)
    for *h, look in ours:
        if look:
            kept[len(new)] = look
        new.append(tuple(h))
    return new, kept
