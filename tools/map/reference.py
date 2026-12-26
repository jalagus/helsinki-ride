"""Heights read straight from the city's 1 m elevation model, for the test that compares the finished map with it.

    uv run tools/map/reference.py

Writes __tests__/heights.json: [x, z, centimetres] at the middle of square metres on the island, one in about every 45 m and one in every 14 m at Takaniemi.
Left out: water, houses, and places where the ground is made by hand on purpose (Lauttis, the manor, the church, bridges, underpasses).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "tifffile", "shapely>=2.1"]
# ///
import gzip
import json
import struct
from pathlib import Path

import numpy as np
import tifffile
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

import bjerges
import church
import lauttis
import manor
from area import CACHE, E0, HALF, HOME, N0, OUT

if not HOME:
    raise SystemExit("Only for Lauttasaari: the places left out and __tests__/heights.json are its own. Run it without AREA.")

n = 2 * HALF
model = np.zeros((n, n), np.float32)
for p in (CACHE / "dem").glob("*.tif"):
    e, nn = map(int, p.stem.split("_"))
    col, row = e - (E0 - HALF), (N0 + HALF) - (nn + 800)
    model[row:row + 800, col:col + 800] = tifffile.imread(p)

bin_ = gzip.decompress((OUT / "ground.bin.gz").read_bytes())
size = struct.unpack("<I", bin_[:4])[0]
at = 8 + size * size * 2
at += -at % 4
surface = np.frombuffer(bin_, np.uint8, n * n, at).reshape(n, n)
world = json.loads(gzip.decompress((OUT / "world.json.gz").read_bytes()))
made = unary_union([s.EDGE.buffer(26).union(s.UPPER) for s in (lauttis, manor)] + [church.AREA.buffer(6), bjerges.PLOT] + [Polygon(b["o"]).buffer(16) for b in world["bridges"]]
                   + [LineString([u["a"][:2], u["b"][:2]]).buffer(18) for u in world["under"]])
rng = np.random.default_rng(3)
out = []
for x0, z0, x1, z1, step in ((-1500, -1500, 900, 1450, 45), (-1010, 40, -690, 540, 14)):
    for gx in range(x0, x1, step):
        for gz in range(z0, z1, step):
            i, j = int(gx + rng.integers(step)) + HALF, int(gz + rng.integers(step)) + HALF
            if surface[j, i] >= 128 or made.contains(Point(i - HALF + 0.5, j - HALF + 0.5)):
                continue
            out.append([i - HALF + 0.5, j - HALF + 0.5, int(round(float(model[j, i]) * 100))])
path = Path(__file__).parents[2] / "__tests__" / "heights.json"
path.write_text("[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in out) + "\n]\n")
print(len(out), "heights,", path.stat().st_size // 1024, "kB")
