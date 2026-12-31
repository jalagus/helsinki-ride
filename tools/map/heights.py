"""Checks that the heights of ground and ways are right, from outside: what the game reads against what others have measured.

    uv run tools/map/heights.py                        # public/world; WORLD_IN=folder for another one
    uv run tools/map/heights.py --area matinkyla       # one or more areas of areas.json only
    uv run tools/map/heights.py --sources              # how far the references agree with each other; no world is read
    uv run tools/map/heights.py --fetch                # only download what is missing of the references

Writes a list by area and the worst spots, and everything as JSON to HEIGHTS_OUT (else tools/map/cache/city/heights/report.json), which areas.py reads. Ends with 1 when an area fails; LIMITS says at what and why.

References, all in N2000 (see `sources`):
- What the City of Espoo measured on the ground (base map, CC BY 4.0, 0.15-0.2 m): spot heights, and the edges of streets, paths and bridges as lines with a height at every corner. Only in Espoo; Kauniainen has none here.
- The national elevation model of 2 m (National Land Survey, CC BY 4.0). Everywhere, but without bridges, and older than some streets. In Helsinki it is the only reference: the sheets there were made from the city's own model of 1 m, so comparing with that would prove nothing.

Nothing here is used to make a map, and nothing of the makers of maps is used here but the reading of GML: a check that shares code with what it checks finds nothing.
Points held back. The draft of Espoo corrects its ground with the city's points, so those cannot judge it. draft_measured.py leaves out every tenth row of `measured()` and every tenth line (`held_back`). A single row has neighbours on its line, some
metres on, that were used, so it is an easy test; a whole line is the fair one, and on the draft only lines count towards LIMITS. The rest is shown beside it. The order and content of `measured()` must therefore stay as they are: change its filters
or what is downloaded, and the draft has to be made again before it is judged. Finished sheets were made with all points, and count with all.

What the game adds by rule is left out: kerbs (up to 11 cm), the shape of bare rock, steps laid along a slope, skate places and platforms.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "tifffile", "imagecodecs", "pyproj"]
# ///
import gzip
import json
import math
import os
import re
import struct
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from collections import OrderedDict, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
WORLD = Path(os.environ.get("WORLD_IN", ROOT / "public/world"))
CACHE = HERE / "cache" / "city" / "heights"
# The city's answers as they came, so that nothing is asked for twice. They are big: MAP_STORE may be a folder on another disk.
STORE = Path(os.environ.get("MAP_STORE", HERE / "cache"))
RAW = STORE / "espoo-heights"
REPORT = Path(os.environ.get("HEIGHTS_OUT", CACHE / "report.json"))
E0, N0 = 25_493_300, 6_671_600  # the world's middle in ETRS-GK25
AGENT = {"User-Agent": "helsinki-map-build/1.0"}
WFS = "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName=kanta:{}&bbox={},{},{},{}"
LAYERS = ["Korkeuspiste", "Liikennevayla", "Kevyenliikenteenvayla", "Silta"]
SPOT, STREET, PATH, BRIDGE = range(4)
CELL = 1000
TILE, GRID, WATER, SOLID = 200, 4, 255, 128


# ---- what the city has measured ----------------------------------------------------
def areas():
    return json.loads((HERE / "areas.json").read_text())["areas"]


def outline(a):
    return shapely.union_all([Polygon(r[0], r[1:]).buffer(0) for r in a["outline"]])


def _name(e):
    return e.tag.rsplit("}", 1)[-1]


def points_in(file):
    """Every point with a height in GML: east, north, height, year, accuracy, code, number of its line. The middle point of an arc is measured like the others."""
    out = []
    for _, e in ET.iterparse(file):
        if _name(e) != "featureMember":
            continue
        f = e[0] if len(e) else e
        t = {_name(c): (c.text or "").strip() for c in f}
        key = int(re.sub(r"\D", "", f.get("{http://www.opengis.net/gml}id", "0")) or 0)
        how = t.get("luontitapa", "")
        for c in f.iter():
            if _name(c) == "labelit":
                c.clear()  # where the number is written on the map, not where it was measured
        for c in f.iter():
            k = _name(c)
            if k not in ("pos", "posList") or not c.text:
                continue
            v = [float(q) for q in c.text.split()]
            dim = int(c.get("srsDimension", 2 if k == "posList" else len(v)))
            if dim == 3:
                for i in range(0, len(v) - 2, 3):
                    out.append((v[i], v[i + 1], v[i + 2], int(t.get("alkuPvm", "0")[:4] or 0), float(t.get("sijaintiepavarmuus") or 99), int(t.get("kplkoodi") or 0), key, how == "maastomittaus"))
        e.clear()
    return out


def fetch_cell(job):
    """One square kilometre, kept as numbers only. A point belongs to the square it lies in, so that none is there twice."""
    e, n = job
    path, rows = CACHE / f"{e}_{n}.npz", []
    if path.exists():
        return 0
    size = 0
    for layer, name in enumerate(LAYERS):
        kept = RAW / f"{name}_{e}_{n}.xml.gz"
        for attempt in range(4):
            if kept.exists():
                break
            try:
                with urllib.request.urlopen(urllib.request.Request(WFS.format(name, e, n, e + CELL, n + CELL), headers=AGENT), timeout=180) as r:
                    raw = r.read()
                if b"FeatureCollection" not in raw[:600] or b"FeatureCollection>" not in raw[-200:]:
                    raise ValueError("no whole answer in GML")
                part = kept.with_suffix(".part")
                part.write_bytes(gzip.compress(raw, 6))
                part.rename(kept)
                size += len(raw)
            except (OSError, ValueError) as error:
                if attempt == 3:
                    raise SystemExit(f"{name} at {e}, {n}: {error}")
                time.sleep(5 * (attempt + 1))
            time.sleep(0.2)
        with gzip.open(kept) as f:
            rows += [(*p, layer) for p in points_in(f)]
    a = np.array(rows, float).reshape(-1, 9)
    a = a[(a[:, 0] >= e) & (a[:, 0] < e + CELL) & (a[:, 1] >= n) & (a[:, 1] < n + CELL)]
    a = a[np.lexsort((a[:, 6], a[:, 8]))]
    np.savez_compressed(path.with_suffix(".tmp.npz"), e=np.round((a[:, 0] - e) * 100).astype("i4"), n=np.round((a[:, 1] - n) * 100).astype("i4"), h=np.round(a[:, 2] * 1000).astype("i4"), year=a[:, 3].astype("i2"),
                        off=np.round(a[:, 4] * 100).clip(0, 9999).astype("i2"), code=a[:, 5].astype("i8"), key=a[:, 6].astype("i8"), field=a[:, 7].astype(bool), layer=a[:, 8].astype("u1"))
    path.with_suffix(".tmp.npz").rename(path)
    return size


def cells():
    """The squares of a kilometre with land of Espoo in them: the city's islands reach 20 km out, with sea between."""
    espoo = shapely.union_all([outline(a) for a in areas() if a["town"] == "Espoo"])
    x0, z0, x1, z1 = espoo.bounds
    out = []
    for e in range(math.floor((x0 + E0) / CELL) * CELL, math.ceil((x1 + E0) / CELL) * CELL, CELL):
        for n in range(math.floor((N0 - z1) / CELL) * CELL, math.ceil((N0 - z0) / CELL) * CELL, CELL):
            if espoo.intersects(box(e - E0, N0 - n - CELL, e + CELL - E0, N0 - n)):
                out.append((e, n))
    return out


def fetch():
    if not STORE.is_dir():
        raise SystemExit(f"MAP_STORE is {STORE}, which is not there: connect that disk, or leave MAP_STORE out to keep the city's answers in {HERE / 'cache'}.")
    CACHE.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    todo = [c for c in cells() if not (CACHE / f"{c[0]}_{c[1]}.npz").exists()]
    if not todo:
        return
    print(f"asking Espoo for {len(todo)} square kilometres of measured heights", flush=True)
    size = done = 0
    with ThreadPoolExecutor(2) as pool:  # no more at once: it is a city's server
        for s in pool.map(fetch_cell, todo):
            size, done = size + s, done + 1
            if done % 25 == 0:
                print(f"  {done} of {len(todo)}, {size / 1e6:.0f} MB", flush=True)



def held_back(ref):
    """Which rows of `measured()` no maker of the draft may use, so that they can judge it: single ones, and whole lines. The same choice as in draft_measured.py."""
    line = ref[:, 6] % 10 == 0
    return (np.arange(len(ref)) % 10 == 0) & ~line, line


def measured():
    """All of it: x, z in the world's metres, height, year, layer, code, line. Only what was measured on the spot to 0.3 m or better; a height of exactly 0 is one nobody filled in."""
    parts = []
    for p in sorted(CACHE.glob("*_*.npz")):
        if not re.fullmatch(r"\d+_\d+", p.stem):
            continue
        with np.load(p) as a:
            e, n = map(int, p.stem.split("_"))
            ok = a["field"] & (a["off"] <= 30) & (a["h"] != 0) & (a["h"] > -5000)
            parts.append(np.column_stack([e + a["e"][ok] / 100 - E0, N0 - n - a["n"][ok] / 100, a["h"][ok] / 1000, a["year"][ok], a["layer"][ok], a["code"][ok], a["key"][ok]]))
    if not parts:
        return np.zeros((0, 7))
    a = np.concatenate(parts)
    # Lines that meet share a corner, and what is street and path at once is in both layers.
    return a[np.sort(np.unique(np.round(a[:, :3] * 100).astype(np.int64), axis=0, return_index=True)[1])]


# ---- the national model ------------------------------------------------------------
SHEET = {}


def national_sheet(name):
    """One sheet of the elevation model in centimetres. Looked for wherever another tool may have put it already."""
    if name not in SHEET:
        import tifffile
        own = STORE / "national" / f"{name}.tif"
        found = next((p for p in (own, HERE / "cache/national" / f"{name}.tif", *sorted((HERE / "cache").glob(f"*/espoo/{name}.tif"))) if p.exists()), None)
        if not found:
            own.parent.mkdir(parents=True, exist_ok=True)
            part = own.with_suffix(f".{os.getpid()}.part")
            with urllib.request.urlopen(urllib.request.Request(f"https://www.nic.funet.fi/index/geodata/mml/dem2m/2008_latest/{name[:2]}/{name[:3]}/{name}.tif", headers=AGENT), timeout=300) as r:
                part.write_bytes(r.read())
            part.rename(own)
            found = own
        a = tifffile.imread(found)
        SHEET[name] = np.where(a < -50, -32768, np.round(np.maximum(a, -50) * 100)).astype("i2")
    return SHEET[name]


def national(x, z):
    """Its height at places in the world's metres, not a number where it has none. Sheets are 6 km wide; the names go up by letters, two rows to a column."""
    from pyproj import Transformer
    e, n = Transformer.from_crs(3879, 3067, always_xy=True).transform(E0 + np.asarray(x, float), N0 - np.asarray(z, float))
    out = np.full(len(e), np.nan)
    a, b = np.floor((e - 356000) / 6000).astype(int), np.floor((n - 6666000) / 6000).astype(int)
    for i, j in np.unique(np.column_stack([a, b]), axis=0):
        if not (0 <= i < 8 and -1 <= j < 8):
            continue
        q = np.flatnonzero((a == i) & (b == j))
        # South of 6666000, where the outer islands are, the names begin again: K42.
        g = national_sheet(f"K424{2 + i // 4 * 2}{'BDFH'[i % 4]}" if j < 0 else f"L41{3 + j // 4}{1 + i // 4 * 2 + j % 4 // 2}{'ABCDEFGH'[i % 4 * 2 + j % 2]}")
        c, r = (e[q] - 356000 - 6000 * i) / 2 - 0.5, (6672000 + 6000 * j - n[q]) / 2 - 0.5
        k = [r.clip(0, 2999), c.clip(0, 2999)]
        out[q] = ndimage.map_coordinates(g, k, order=1, output=float) / 100
        out[q[ndimage.minimum_filter(g, 3)[k[0].round().astype(int), k[1].round().astype(int)] == -32768]] = np.nan
    return out


def flown(x, z):
    """The same from the survey of 1 m that Helsinki's sheets were made from, where the build has left it in its cache. It is newer and finer than the national model, so where those two disagree it says that the ground is so.
    It cannot say that the build took the right thing out of it: heaps of earth and things standing on the ground are in it too."""
    import tifffile
    out = np.full(len(x), np.nan)
    e, n = E0 + np.asarray(x, float), N0 - np.asarray(z, float)
    for f in {f.stem: f for f in [*HERE.glob("cache/dem/*.tif"), *HERE.glob("cache/*/dem/*.tif")]}.values():
        a, b = map(int, f.stem.split("_"))
        q = np.flatnonzero((e >= a) & (e < a + 800) & (n >= b) & (n < b + 800))
        if len(q):
            g = tifffile.imread(f)
            v = ndimage.map_coordinates(g, [(b + 800 - n[q] - 0.5).clip(0, 799), (e[q] - a - 0.5).clip(0, 799)], order=1, output=float)
            out[q] = np.where(v > 0.05, v, np.nan)  # -100 beyond the city, 0 where it saw the sea: made ground may lie there now
    return out


# ---- the world, as the game reads it -------------------------------------------------
def numbers(b):
    """Whole numbers packed seven bits to a byte, with the sign in the lowest bit (waysFile.ts)."""
    b = np.frombuffer(b, np.uint8)
    last = np.flatnonzero(b < 128)
    first = np.concatenate([[0], last[:-1] + 1]) if len(last) else last
    if not len(last):
        return np.zeros(0, np.int64)
    which = np.repeat(np.arange(len(last)), last - first + 1)
    v = np.zeros(len(last), np.int64)
    np.add.at(v, which, (b & 127).astype(np.int64) << (7 * (np.arange(last[-1] + 1) - first[which])))
    return (v >> 1) ^ -(v & 1)


def read_head(folder):
    """What the game knows of the whole world, in plain lists whatever the files look like: nodes, edges, drives, and sheets with their bridges."""
    head, packed = json.loads(gzip.decompress((folder / "world.json.gz").read_bytes())), folder / "ways.bin.gz"
    if "edges" in head:
        return head
    raw = gzip.decompress(packed.read_bytes())
    n, = struct.unpack("<I", raw[:4])
    h, blob = json.loads(raw[4:4 + n]), raw[4 + n:]
    if h["stamp"] != head["stamp"]:
        raise SystemExit(f"The two files of the world in {folder} do not belong together: it is being written, or a run was broken off.")
    part = {k: numbers(blob[a:a + b]) for k, (a, b) in h["parts"].items()}
    nodes = np.cumsum(part["nodes"].reshape(-1, 2), axis=0)
    ways, at, was, points, k = part["ways"].tolist(), 0, 0, part["points"].reshape(-1, 2), 0
    out = []
    for _ in range(h["edges"] + h["drives"]):
        bits, a, b, kind, w, many = ways[at:at + 6]
        at, was = at + 6, was + a
        e = {"a": was, "b": was + b, "k": h["kinds"][kind], "w": w / 100, "p": (nodes[was] + np.cumsum(points[k:k + many], axis=0)) / 100}
        k += many
        if bits & 64:
            e["n"], at = h["names"][ways[at]], at + 1
        if bits & 16:
            e["d"], at = ways[at], at + 1
        if bits & 4:
            e["t"] = 1
        out.append(e)
    v, at = part["bridges"], 0
    for s in head["sheets"]:
        for b in s["bridges"]:
            n = v[at]
            o = np.cumsum(v[at + 1:at + 1 + 2 * n].reshape(-1, 2), axis=0)
            at += 1 + 2 * n
            n = v[at]
            p = o[-1] + np.cumsum(v[at + 1:at + 1 + 2 * n].reshape(-1, 2), axis=0)
            at += 1 + 2 * n
            b["o"], b["p"] = o / 100, np.column_stack([p, np.cumsum(v[at:at + n])]) / 100
            at += n
            many, at = v[at], at + 1
            for _ in range(many):
                at += 2 + 2 * v[at + 1]
    return {**head, "nodes": (nodes / 100).tolist(), "edges": out[:h["edges"]], "drives": out[h["edges"]:]}


def read_block(path):
    """Ground of a block: surfaces, nodes every 4 m, which squares are rough, what is added there by the metre, and walls. See readBlock in src/world/blocks.ts."""
    raw = gzip.decompress(path.read_bytes())
    n, = struct.unpack("<I", raw[:4])
    head, at = json.loads(raw[4:4 + n]), 4 + n

    def take(kind, count):
        nonlocal at
        at += -at % 4
        a = np.frombuffer(raw, kind, count, at)
        at += a.nbytes
        return a
    k = TILE // GRID
    surface, nodes, which, own = take("u1", TILE * TILE).reshape(TILE, TILE), take("<u2", (k + 1) ** 2).reshape(k + 1, k + 1) / 500 - 5, take("<u2", head["rough"]), take("<i2", head["rough"] * 25).reshape(-1, 5, 5)
    slot = np.full(k * k, -1, np.int32)
    slot[which] = np.arange(len(which))
    cell, line, far = take("<u2", head["walls"]), take("<u2", head["walls"] * 2).reshape(-1, 2), take("<i2", head["walls"] * 4).reshape(-1, 4)
    cuts = {int(c): (l & 32767, f) for c, l, f in zip(cell, line, far)}
    return surface, nodes.astype(np.float32), slot.reshape(k, k), own, cuts


def seams():
    """Which of two finished sheets has a place (SEAMS in src/world/plane.ts)."""
    text = (ROOT / "src/world/plane.ts").read_text()
    return [(a, b, np.array(re.findall(r"\[(-?[\d.]+), (-?[\d.]+)\]", line), float)) for a, b, line in re.findall(r"left: '(\w+)', right: '(\w+)'.*?line: \[(.*?)\] \}", text)]


def known_parts():
    """The part of each finished sheet that the draft does not take over (KNOWN there), in the sheet's own metres."""
    text = (ROOT / "src/world/plane.ts").read_text()
    at = text.find("const KNOWN")
    return {k: tuple(map(float, v.split(","))) for k, v in re.findall(r"^  (\w+): \[(-?[\d., -]+)\],$", text[at:text.find("};", at)], re.M)} if at >= 0 else {}


def left_of(line, x, z):
    """sideOf in plane.ts, for many places at once."""
    best, side = np.full(len(x), np.inf), np.zeros(len(x))
    for i in range(1, len(line)):
        (ax, az), (bx, bz) = line[i - 1], line[i]
        dx, dz = bx - ax, bz - az
        l = dx * dx + dz * dz
        t = np.clip(((x - ax) * dx + (z - az) * dz) / l, -np.inf if i == 1 else 0, np.inf if i == len(line) - 1 else 1)
        d, s = np.hypot(ax + dx * t - x, az + dz * t - z), (dx * (az - z) + dz * (x - ax)) / math.sqrt(l)
        new = (d < best - 1e-6) | ((d < best + 1e-6) & (np.abs(s) > np.abs(side)))
        best, side = np.where(new, np.minimum(best, d), best), np.where(new, s, side)
    return side > 0


def in_ring(ring, x, z):
    return shapely.contains_xy(ring, x, z)


class World:
    def __init__(self, folder):
        self.folder, self.head = folder, read_head(folder)
        self.sheets, self.seams, self.careful = self.head["sheets"], seams(), known_parts()
        self.has = [{(x, z) for x, z in s["blocks"]} for s in self.sheets]
        self.kept, self.missing = OrderedDict(), 0
        self.bridges, self.bores, self.upper, self.flights = [], [], [], []
        for k, s in enumerate(self.sheets):
            ox, oz = s["at"]
            for b in s["bridges"]:
                o, p = np.array(b["o"], float)[:, :2] + [ox, oz], np.array(b["p"], float) + [ox, oz, 0]
                self.bridges.append({"o": Polygon(o).buffer(0), "p": p, "sheet": k, "own": b.get("own"), "far": np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])})
            for u in s.get("under") or []:
                a, b = np.array(u["a"], float) + [ox, oz, 0], np.array(u["b"], float) + [ox, oz, 0]
                self.bores.append({"a": a, "b": b, "w": u["w"], "c": u["c"], "o": LineString([a[:2], b[:2]]).buffer(u["w"] / 2 + 0.35, cap_style="flat"), "sheet": k, "h": dict(map(tuple, u["h"]))})
            # Steps count as the slope along them, terraces of boards as they lie.
            self.flights += [(LineString([np.add(f["a"][:2], [ox, oz]), np.add(f["b"][:2], [ox, oz])]).buffer(f["w"] / 2, cap_style="flat"), np.add(f["a"], [ox, oz, 0]), np.add(f["b"], [ox, oz, 0])) for f in s.get("stairs") or []]
            self.flights += [(Polygon(np.array(f["o"], float)[:, :2] + [ox, oz]).buffer(0), np.array([0, 0, f["y"]]), np.array([1, 0, f["y"]])) for f in s.get("floors") or [] if not f.get("up")]
            up = s.get("upper") or {}
            for o in up.get("o", []):
                self.upper.append((k, Polygon(np.array(o, float) + [ox, oz]).buffer(0), dict(map(tuple, up["h"]))))

    def land(self):
        """The squares of all blocks."""
        return shapely.union_all([box(x + s["at"][0], z + s["at"][1], x + s["at"][0] + TILE, z + s["at"][1] + TILE) for s in self.sheets for x, z in s["blocks"]])

    def owner(self, x, z):
        """The number of the sheet each place is taken from, -1 beyond all (ownerAt in plane.ts). The draft (`espoo`) has a place where it has a block and no finished sheet was made with care."""
        here = np.array([np.maximum(np.abs(x - s["at"][0]), np.abs(z - s["at"][1])) < s["half"] for s in self.sheets])
        names, loses = [s["area"] for s in self.sheets], np.zeros_like(here)
        for a, b, line in self.seams:
            if a in names and b in names:
                i, j = names.index(a), names.index(b)
                both = np.flatnonzero(here[i] & here[j])
                left = left_of(line, x[both], z[both])
                loses[i, both[~left]] = True
                loses[j, both[left]] = True
        good = here & ~loses
        if "espoo" in names:
            d = names.index("espoo")
            here[d] = good[d] = False
        best = np.where(good.any(0), good.argmax(0), np.where(here.any(0), here.argmax(0), -1))
        if "espoo" in names:
            ox, oz = self.sheets[d]["at"]
            blocks = np.array(sorted(self.has[d])).reshape(-1, 2) // TILE
            low = blocks.min(0) - 1
            grid = np.zeros(blocks.max(0) - low + 2, bool)
            grid[tuple((blocks - low).T)] = True
            i, j = (np.floor((v - o) / TILE).astype(int) - m for v, o, m in ((x, ox, low[0]), (z, oz, low[1])))
            has = grid[i.clip(0, grid.shape[0] - 1), j.clip(0, grid.shape[1] - 1)]
            for s in self.sheets:
                if s["area"] != "espoo":
                    x0, z0, x1, z1 = self.careful.get(s["area"], (-s["half"], -s["half"], s["half"], s["half"]))
                    u, v = x - s["at"][0], z - s["at"][1]
                    has &= ~((u >= x0) & (u < x1) & (v >= z0) & (v < z1))
            best = np.where(has, d, best)
        return best

    def block(self, k, x, z):
        key = (k, x, z)
        if key in self.kept:
            self.kept.move_to_end(key)
        else:
            self.kept[key] = read_block(self.folder / "blocks" / f"{self.sheets[k]['area']}_{x}_{z}.bin.gz")
            if len(self.kept) > 2500:
                self.kept.popitem(last=False)
        return self.kept[key]

    def ground(self, x, z, through=None):
        """Heights and surfaces at places, as Terrain.survey has them. In an underpass the floor for those who go `through`, else what lies on top."""
        x, z = np.asarray(x, float), np.asarray(z, float)
        y, kind, own = np.full(len(x), np.nan), np.full(len(x), WATER, np.uint8), self.owner(x, z)
        for k, s in enumerate(self.sheets):
            mine = np.flatnonzero(own == k)
            u, v = x[mine] - s["at"][0], z[mine] - s["at"][1]
            bx, bz = np.floor(u / TILE).astype(int) * TILE, np.floor(v / TILE).astype(int) * TILE
            order = np.lexsort((bz, bx))
            cut = np.flatnonzero(np.diff(bx[order]) | np.diff(bz[order])) + 1
            for q in np.split(order, cut) if len(order) else ():
                key = int(bx[q[0]]), int(bz[q[0]])
                if key in self.has[k]:
                    y[mine[q]], kind[mine[q]] = self.within(self.block(k, *key), u[q] - key[0], v[q] - key[1])
            m = 2 * s["half"] + 1
            for b in self.bores:
                if b["sheet"] == k and len(mine):
                    q = mine[in_ring(b["o"], x[mine], z[mine])]
                    if through is not None:
                        inside = q[through[q]]
                        d = b["b"] - b["a"]
                        t = np.clip(((x[inside] - b["a"][0]) * d[0] + (z[inside] - b["a"][1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1)
                        y[inside], q = b["a"][2] + d[2] * t, q[~through[q]]
                    for i in q:
                        a, c = x[i] - s["at"][0] + s["half"], z[i] - s["at"][1] + s["half"]
                        near = [(b["h"].get(int(c + g) * m + int(a + f)), (1 - abs(a % 1 - f)) * (1 - abs(c % 1 - g))) for f in (0, 1) for g in (0, 1)]
                        if w := sum(w for h, w in near if h is not None):
                            y[i] = sum(h * w for h, w in near if h is not None) / w
            wide = 2 * s["half"] // GRID + 1
            for i, o, high in self.upper:
                if i == k and len(mine):
                    for q in mine[in_ring(o, x[mine], z[mine])]:
                        a, c = (x[q] - s["at"][0] + s["half"]) / GRID, (z[q] - s["at"][1] + s["half"]) / GRID
                        near = [(high.get(int(c + g) * wide + int(a + f)), (1 - abs(a % 1 - f)) * (1 - abs(c % 1 - g))) for f in (0, 1) for g in (0, 1)]
                        if all(h is not None for h, w in near):
                            y[q] = sum(h * w for h, w in near)
        for o, a, b in self.flights:
            x0, z0, x1, z1 = o.bounds
            q = np.flatnonzero((x >= x0) & (x <= x1) & (z >= z0) & (z <= z1))
            q = q[in_ring(o, x[q], z[q])]
            d = b - a
            y[q] = np.fmax(y[q], a[2] + d[2] * np.clip(((x[q] - a[0]) * d[0] + (z[q] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1))
        return y, kind

    @staticmethod
    def within(block, x, z):
        surface, h, slot, own, cuts = block
        u, v = np.minimum(x / GRID, TILE / GRID - 1e-9), np.minimum(z / GRID, TILE / GRID - 1e-9)
        i, j = u.astype(int), v.astype(int)
        fu, fv = u - i, v - j
        over = lambda a, b, c, d, p, q: np.where(p > q, a + p * (b - a) + q * (d - b), a + q * (c - a) + p * (d - c))
        y, n = over(h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1], fu, fv), slot[j, i]
        r = np.flatnonzero(n >= 0)
        if len(r):
            s, t = np.minimum(3, (fu[r] * GRID).astype(int)), np.minimum(3, (fv[r] * GRID).astype(int))
            p, q, o = fu[r] * GRID - s, fv[r] * GRID - t, own[n[r]].astype(float) / 100
            a = np.arange(len(r))
            c = np.stack([o[a, t, s], o[a, t, s + 1], o[a, t + 1, s], o[a, t + 1, s + 1]])
            if cuts:
                # Each side of a wall has its own ground.
                for e, (gx, gz) in enumerate(zip(i[r] * GRID + s, j[r] * GRID + t)):
                    if (w := cuts.get(int(gz) * TILE + int(gx))) is None:
                        continue
                    (ax, az), (bx, bz) = (((lambda c, f: ((c == 0) * f + (c == 1) + (c == 2) * (1 - f), (c == 1) * f + (c == 2) + (c == 3) * (1 - f)))(int(l / UNIT) % 4, l / UNIT % 1)) for l in w[0])
                    side = lambda px, pz: (bx - ax) * (pz - az) - (bz - az) * (px - ax) > 0
                    here = side(p[e], q[e])
                    for corner, (px, pz), f in ((0, (0, 0), 0), (1, (1, 0), 1), (3, (1, 1), 2), (2, (0, 1), 3)):
                        if side(px, pz) != here:
                            c[corner, e] = w[1][f] / 100
            y[r] += over(*c, p, q)
        return y, surface[np.minimum(z, TILE - 1).astype(int), np.minimum(x, TILE - 1).astype(int)]

    def deck(self, b, x, z):
        """Height of a deck as ridden: its ends settle onto what lies just outside them (deckHeight in terrain.ts)."""
        p, run = b["p"], b["far"][-1]
        best, y, along = np.full(len(x), np.inf), np.zeros(len(x)), np.zeros(len(x))
        for i in range(1, len(p)):
            d = p[i] - p[i - 1]
            t = np.clip(((x - p[i - 1, 0]) * d[0] + (z - p[i - 1, 1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 or 1), 0, 1)
            off = (p[i - 1, 0] + d[0] * t - x) ** 2 + (p[i - 1, 1] + d[1] * t - z) ** 2
            new = off < best
            best, y, along = np.where(new, off, best), np.where(new, p[i - 1, 2] + d[2] * t, y), np.where(new, b["far"][i - 1] + math.hypot(d[0], d[1]) * t, along)
        near, far = min(5, run / 3), np.minimum(along, run - along)
        for e, i, here in ((p[0], p[1], along < run / 2), (p[-1], p[-2], along >= run / 2)):
            q = np.flatnonzero(here & (far < near))
            if not len(q):
                continue
            u = (e - i)[:2] / (math.hypot(*(e - i)[:2]) or 1)
            side, out = (z[q] - e[1]) * u[0] - (x[q] - e[0]) * u[1], np.maximum(0.1, (x[q] - e[0]) * u[0] + (z[q] - e[1]) * u[1])
            at = lambda t: self.ground(e[0] + u[0] * out - u[1] * t, e[1] + u[1] * out + u[0] * t)[0]
            mid, edge, k = at(0 * side), at(side), far[q] / near
            flat = np.clip(edge, mid - 0.3, mid + 0.3)
            end = edge + (flat - edge) * np.minimum(1, k * 1.6) + 0.003 + 0.027 * np.minimum(1, far[q] / 0.5)
            y[q] = np.where(np.isfinite(end), end + (y[q] - end) * k * k * (3 - 2 * k), y[q])
        return y, far


    def decks(self, x, z):
        """For each bridge with places on it: its number, which places, the deck's height there, and metres to its nearer end."""
        order = np.argsort(x)
        xs = x[order]
        for n, b in enumerate(self.bridges):
            x0, z0, x1, z1 = b["o"].bounds
            q = order[np.searchsorted(xs, x0):np.searchsorted(xs, x1, "right")]
            q = q[(z[q] >= z0) & (z[q] <= z1)]
            q = q[in_ring(b["o"], x[q], z[q])]
            if len(q):
                yield n, q, *self.deck(b, x[q], z[q])


UNIT = int(re.search(r"UNIT = (\d+)", (ROOT / "src/world/data.ts").read_text())[1])


# ---- ways ------------------------------------------------------------------------------
STEP = 1.0  # metres between two places looked at along a way


class Ways:
    """Every way of the network at about every metre, with the height one has there."""

    def __init__(self, world):
        self.world, self.edges = world, [(e, True) for e in world.head["edges"]] + [(e, False) for e in world.head.get("drives", [])]
        xs, zs, ids, runs, self.first = [], [], [], [], [0]
        for i, (e, _) in enumerate(self.edges):
            p = np.array(e["p"], float)[:, :2]
            far = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
            s = np.linspace(0, far[-1], max(1, round(far[-1] / STEP)) + 1)
            xs.append(np.interp(s, far, p[:, 0]))
            zs.append(np.interp(s, far, p[:, 1]))
            runs.append(s)
            ids.append(np.full(len(s), i, np.int32))
            self.first.append(self.first[-1] + len(s))
        self.x, self.z, self.s, self.id = (np.concatenate(v) for v in (xs, zs, runs, ids))
        self.ridden = np.array([r for _, r in self.edges])
        self.wide = np.array([e["w"] for e, _ in self.edges], float)
        self.through = np.array([bool(e.get("t")) for e, _ in self.edges])
        # A way that leads into an underpass is on its floor from the mouth on, though only the piece within is marked.
        inside, mouths = self.through[self.id].copy(), {n for e, _ in self.edges if e.get("t") for n in (e["a"], e["b"])}
        for i, (e, _) in enumerate(self.edges):
            if not e.get("t") and (e["a"] in mouths or e["b"] in mouths):
                here = np.arange(self.first[i], self.first[i + 1])
                far = np.minimum(self.s[here] if e["a"] in mouths else np.inf, self.s[here[-1]] - self.s[here] if e["b"] in mouths else np.inf)
                inside[here[far < 8]] = True
        # So does one that only cuts the corner of a mouth: who comes in low stays below (Terrain.bore).
        self.floor, _ = world.ground(self.x, self.z, inside)
        for b in world.bores:
            q = np.flatnonzero((np.abs(self.x - b["a"][0]) < 120) & (np.abs(self.z - b["a"][1]) < 120) & ~inside)
            q = q[in_ring(b["o"], self.x[q], self.z[q])]
            for g in np.split(q, np.flatnonzero((np.diff(q) > 1) | (np.diff(self.id[q]) > 0)) + 1) if len(q) else ():
                next_ = [k for k in (g[0] - 1, g[-1] + 1) if 0 <= k < len(self.id) and self.id[k] == self.id[g[0]]]
                if next_ and self.floor[next_].min() < min(b["c"] - 0.6, max(b["a"][2], b["b"][2]) + 1.3):
                    inside[g] = True
        self.inside = inside
        self.floor, self.kind = world.ground(self.x, self.z, inside)
        self.y, self.on = self.floor.copy(), np.full(len(self.x), -1, np.int32)  # `on` is the number of the bridge one is on
        self.over()

    def over(self):
        """Who is on a bridge: as the game decides it, going along the way with the height one has already."""
        w = self.world
        self.under = defaultdict(list)  # place along a way -> bridges over it and their heights
        for n, q, y, far in w.decks(self.x, self.z):
            for i, h, f in zip(q.tolist(), y.tolist(), far.tolist()):
                self.under[i].append((n, h, f))
        decked = {}  # ends of ways that lie on a bridge, and on which
        for i, (e, _) in enumerate(self.edges):
            if "d" in e:
                decked[e["a"]] = decked[e["b"]] = e["d"]
        for i in {int(self.id[q]) for q in self.under}:
            e, a, b = self.edges[i][0], self.first[i], self.first[i + 1]
            y = None
            for back in (False, True):  # begin from an end whose height is known
                q = b - 1 if back else a
                if q not in self.under or self.through[i]:
                    y = self.floor[q]
                    break
            else:
                back, q = False, a
                # Two bridges may lie over one place, a motorway's and a path's: the one meant is that of the way itself, or of the way it goes on from.
                mine = e.get("d", decked.get(e["a"]))
                y = self.floor[a] if mine is None else next((h for n, h, _ in self.under[a] if n == mine), self.under[a][0][1])
            if "d" in e:  # set down on a way that is a bridge, one is on that bridge (Terrain.ownDeck)
                y = next((h for n, h, _ in self.under.get(q, ()) if n == e["d"]), y)
            for q in range(b - 1, a - 1, -1) if back else range(a, b):
                # The highest that is no more than a step above one, as Terrain.deck has it: a ramp may wind over itself.
                n, h = max(((n, h) for n, h, _ in self.under.get(q, ()) if h <= y + 1.5), key=lambda d: d[1], default=(-1, 0))
                if n >= 0 and (h > self.floor[q] - 0.8 or self.kind[q] == WATER or not np.isfinite(self.floor[q])):
                    self.on[q], self.y[q] = n, h
                if np.isfinite(self.y[q]):
                    y = self.y[q]

    def name(self, i):
        e = self.edges[int(i)][0]
        return f"{e['n']} ({e['k']})" if e.get("n") else e["k"]

    def called(self, q):
        """A name for a place on a way: its own, or that of the nearest way that has one."""
        i = int(self.id[q])
        if self.edges[i][0].get("n"):
            return self.name(i)
        if not hasattr(self, "named"):
            has = np.array([bool(e.get("n")) for e, _ in self.edges])[self.id]
            self.named = np.flatnonzero(has)[::5]
            self.names = cKDTree(np.column_stack([self.x[self.named], self.z[self.named]])) if len(self.named) else None
        d, k = self.names.query([self.x[q], self.z[q]]) if self.names else (np.inf, 0)
        return f"{self.name(i)} by {self.edges[int(self.id[self.named[k]])][0]['n']}" if d < 80 else self.name(i)


# ---- the checks ----------------------------------------------------------------------------
def together(x, z, reach=20):
    """Which places belong to one spot: those that hang together over gaps of about `reach` metres. A number for each."""
    if not len(x):
        return np.zeros(0, int)
    cell, back = np.unique(np.floor(np.column_stack([x, z]) / reach * 1.5).astype(int), axis=0, return_inverse=True)
    pairs = cKDTree(cell).query_pairs(1.6, output_type="ndarray")
    return connected_components(coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), (len(cell), len(cell))), directed=False)[1][back.ravel()]


def groups(label):
    order = np.argsort(label, kind="stable")
    return np.split(order, np.flatnonzero(np.diff(label[order])) + 1) if len(order) else []


def references(ref):
    """What to think of each measured point before any map is looked at: its height over the national model, and which points say nothing about the ground around them."""
    x, z, h, layer = ref[:, 0], ref[:, 1], ref[:, 2], ref[:, 4].astype(int)
    model = national(x, z)
    off = h - model
    tree, high, over = cKDTree(ref[:, :2]), np.append(h, np.nan), np.append(off, np.nan)
    step, odd = np.zeros(len(ref), bool), np.zeros(len(ref), bool)
    for q in np.array_split(np.arange(len(ref)), max(1, len(ref) // 200_000)):  # all at once would take 5 GB for the whole city
        far, near = tree.query(ref[q, :2], k=17, distance_upper_bound=14, workers=4)
        far, near = far[:, 1:], near[:, 1:]
        # Beside a wall, a stair or the edge of a bridge the next point is half a metre higher or lower within an arm's length or two: which of them is meant cannot be told from its place, known to 0.2 m.
        step[q] = np.where(far < 2.5, np.nan_to_num(np.abs(high[near] - h[q, None])), 0).max(1) > 0.6
        around = over[near]
        many = np.isfinite(around).sum(1)
        usual = np.nanmedian(np.where(many[:, None] > 0, around, 0), 1)
        odd[q] = (many >= 4) & (np.abs(off[q] - usual) > 0.6)  # one alone against all round it: on a wall, a post, or a slip of the pen
    return model, step, odd, layer


def against_city(w, ways, ref, model, bad):
    """How far the map is off at each measured point: at its very place, and on the way whose edge it is."""
    x, z, h, layer = ref[:, 0], ref[:, 1], ref[:, 2], ref[:, 4].astype(int)
    y, kind = w.ground(x, z)
    low, _ = w.ground(x, z, np.ones(len(x), bool))
    y = np.where(np.abs(low - h) < np.abs(y - h), low, y)  # inside an underpass both floor and lid are there
    held = (kind >= SOLID) | ~np.isfinite(y)
    for _, q, deck, _ in w.decks(x, z):
        better = held[q] | (np.abs(deck - h[q]) < np.abs(y[q] - h[q]))
        y[q[better]], held[q[better]] = deck[better], False
    ground = np.where(held | bad, np.nan, y - h)
    # The way a point belongs to: that whose edge is nearest. Where one lies over another, the one at its height.
    line = np.flatnonzero(((layer == STREET) | (layer == PATH)) & ~bad)
    use = np.flatnonzero(np.isfinite(ways.y))[::2]
    tree = cKDTree(np.column_stack([ways.x[use], ways.z[use]]))
    way, at = np.full(len(x), np.nan), np.full(len(x), -1)
    for part in np.array_split(line, max(1, len(line) // 100000)):
        if not len(part):
            continue
        d, k = tree.query(ref[part, :2], k=24, distance_upper_bound=12, workers=4)
        q = use[np.minimum(k, len(use) - 1)]
        past = np.where(np.isfinite(d), d - ways.wide[ways.id[q]] / 2, np.inf)
        past[past > 2] = np.inf
        off = np.abs(ways.y[q] - h[part][:, None])
        levels = np.where(np.isfinite(past), ways.y[q], np.nan)
        with np.errstate(all="ignore"):
            two = np.nan_to_num(np.nanmax(np.where(np.isfinite(levels), levels, -1e9), 1) - np.nanmin(np.where(np.isfinite(levels), levels, 1e9), 1)) > 2.5
        best = np.where(two, np.where(np.isfinite(past), off, np.inf).argmin(1), past.argmin(1))
        row = np.arange(len(part))
        ok = np.isfinite(past[row, best])
        at[part[ok]] = q[row, best][ok]
        way[part[ok]] = ways.y[q[row, best][ok]] - h[part[ok]]
    return ground, way, at


def spots(x, z, err, city, model, year, name, worst=0.5):
    """Places where the map is off by more than `worst`, each as one line, and what the other reference says of it."""
    q = np.flatnonzero(np.abs(np.nan_to_num(err)) > worst)
    out = []
    for g in groups(together(x[q], z[q])):
        g = q[g]
        k = g[np.abs(err[g]).argmax()]
        e, d = np.median(err[g]), city[g] - model[g]  # the city's height over the national model
        two = np.median((d + err[g])[np.isfinite(d)]) if np.isfinite(d).any() else np.nan  # and the map's
        d = np.median(d[np.isfinite(d)]) if np.isfinite(d).any() else np.nan
        said = "only one reference" if not np.isfinite(d) else "both references agree: the map is wrong" if abs(d) < 0.35 else "the map has the old ground of the national model" if abs(two) < 0.35 else "the references disagree"
        out.append({"x": round(float(x[k]), 1), "z": round(float(z[k]), 1), "off": round(float(err[k]), 2), "usual": round(float(e), 2), "points": len(g), "wide": round(float(max(np.ptp(x[g]), np.ptp(z[g])))), "measured": int(np.median(year[g])), "what": name(k), "verdict": said})
    return sorted(out, key=lambda s: -abs(s["off"]) * min(s["points"], 5) ** 0.5)


# Change of slope over 3 m each way that is felt as a blow, by kind of way: on asphalt 12 % at once is a kerb ramp, on a forest path rock does that.
JOLT = {"path": 0.4, "track": 0.3, "footway": 0.3, "pedestrian": 0.2, "service": 0.25}
STREETS = {"secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "cycleway", "primary", "primary_link"}


def along(w, ways, model, survey, ref):
    """What a rider feels: slopes, blows, water, and heads against bridges. Needs no reference, but says whether the national model is as steep."""
    n, x, z, y, s, who = len(ways.x), ways.x, ways.z, ways.y, ways.s, ways.id
    ridden = ways.ridden[who]
    out = {}
    # Slope over 5 m, begun at every metre.
    i = np.arange(max(0, n - 5))
    i = i[(who[i] == who[i + 5]) & ridden[i] & np.isfinite(y[i]) & np.isfinite(y[i + 5])]
    slope = np.zeros(n)
    slope[i] = (y[i + 5] - y[i]) / np.maximum(s[i + 5] - s[i], 1)
    out["slope_at"], out["slope"] = i, np.abs(slope[i])
    steep = i[np.abs(slope[i]) > 0.12]
    runs = []
    points = cKDTree(ref[:, :2]) if len(ref) else None
    for g in np.split(steep, np.flatnonzero((np.diff(steep) > 3) | (np.diff(who[steep]) > 0)) + 1) if len(steep) else ():
        a, b = g[0], g[-1] + 5
        # The model knows nothing of bridges. Of a climb that begins or ends with a few metres on one the rest can still be judged.
        free = np.flatnonzero(ways.on[a:b + 1] < 0) + a
        u, v = max(((q[0], q[-1]) for q in np.split(free, np.flatnonzero(np.diff(free) > 1) + 1)), key=lambda q: q[1] - q[0]) if len(free) else (a, a)
        long = max(s[v] - s[u], 1)
        there = abs(model[v] - model[u]) / long if np.isfinite(model[[u, v]]).all() and s[v] - s[u] >= 0.6 * (s[b] - s[a]) and not ways.through[who[a]] else np.nan
        same = abs(y[v] - y[u]) / long
        here = abs(y[b] - y[a]) / max(s[b] - s[a], 1)
        k = g[np.abs(slope[g]).argmax()]
        # The finer survey may know a ramp that the model does not. But what goes up and comes down again within a few metres on level ground is a heap that was lying there.
        f = survey[a:b + 1]
        new = bool(np.isfinite(f[[0, -1]]).all() and (here - abs(f[-1] - f[0]) / max(s[b] - s[a], 1)) * (s[b] - s[a]) < 0.4)
        if new:
            top, way = (b, 1) if f[-1] > f[0] else (a, -1)
            on = np.arange(top, top + 21 * way, way)
            on = on[(on >= 0) & (on < n)]
            on = on[who[on] == who[a]]
            new = not np.nanmax(survey[on]) - survey[on[-1]] > 0.6 * abs(f[-1] - f[0])
        if points and not new:  # or the city has measured both ends of it as high as they are
            far, at = points.query(np.column_stack([x[[a, b]], z[[a, b]]]), distance_upper_bound=4)
            new = bool(np.isfinite(far).all() and (np.abs(ref[at, 2] - y[[a, b]]) < 0.3).all())
        runs.append({"x": round(float(x[k]), 1), "z": round(float(z[k]), 1), "slope": round(float(abs(slope[k])) * 100), "mean": round(float(here) * 100), "long": round(float(s[b] - s[a])), "model": None if not np.isfinite(there) else round(float(there) * 100),
                     "real": bool(np.isfinite(there) and (there > 0.75 * same or (same - there) * long < 0.4)), "survey": new, "kind": ways.edges[who[k]][0]["k"], "bridge": bool((ways.on[a:b + 1] >= 0).any()), "what": ways.called(k)})
    out["steep"] = sorted(runs, key=lambda r: -r["slope"] * min(r["long"], 30) ** 0.5)
    # Change of slope from the 3 m before to the 3 m after.
    i = np.arange(3, max(3, n - 3))
    i = i[(who[i - 3] == who[i + 3]) & ridden[i]]
    bend = (y[i + 3] - y[i]) / np.maximum(s[i + 3] - s[i], 1) - (y[i] - y[i - 3]) / np.maximum(s[i] - s[i - 3], 1)
    kind = np.array([JOLT.get(e["k"], 0.15) for e, _ in ways.edges])
    out["bend_at"], out["bend"] = i, np.abs(bend)
    much = np.nan_to_num(np.abs(bend)) > kind[who[i]]
    found = [(int(k), float(v)) for k, v in zip(i[much], bend[much])]
    # The same across junctions, for those who go straight on, and whether both ways are equally high there.
    meet, steps = defaultdict(list), []
    for e, (way, r) in enumerate(ways.edges):
        a, b = ways.first[e], ways.first[e + 1] - 1
        if r and b - a >= 3:
            for node, k, d in ((way["a"], a, 1), (way["b"], b, -1)):
                u = np.array([x[k + 3 * d] - x[k], z[k + 3 * d] - z[k]])
                meet[node].append((k, y[k], (y[k + 3 * d] - y[k]) / max(abs(s[k + 3 * d] - s[k]), 1), u / (np.hypot(*u) or 1), kind[e]))
    for ends in meet.values():
        for p in range(len(ends)):
            for q in range(p):
                (k, a, sa, ua, la), (m, b, sb, ub, lb) = ends[p], ends[q]
                if not (np.isfinite(a) and np.isfinite(b)):
                    continue
                if abs(a - b) > 0.1:
                    steps.append({"x": round(float(x[k]), 1), "z": round(float(z[k]), 1), "off": round(float(a - b), 2), "what": f"{ways.called(k)} / {ways.name(who[m])}"})
                elif ua @ ub < -0.7 and abs(sa + sb) > max(la, lb):
                    found.append((int(k), float(sa + sb)))
    out["steps"] = sorted(steps, key=lambda t: -abs(t["off"]))
    k = np.array([f[0] for f in found], int)
    v = np.array([f[1] for f in found])
    out["jolts"] = sorted(({"x": round(float(x[k[m]]), 1), "z": round(float(z[k[m]]), 1), "bend": round(float(v[m]) * 100), "bridge": bool(ways.on[max(0, k[m] - 4):k[m] + 5].max() >= 0), "kind": ways.edges[who[k[m]]][0]["k"], "what": ways.called(k[m])}
                           for g in groups(together(x[k], z[k], 8)) for m in [g[np.abs(v[g]).argmax()]]), key=lambda t: -abs(t["bend"]))
    # On the bottom of the sea.
    low_ = np.flatnonzero(y < 0)
    if points and len(low_):  # a street below the level of the sea, where the city has measured it there, is a street
        far, at = points.query(np.column_stack([x[low_], z[low_]]), k=40, distance_upper_bound=8)
        dry = (np.isfinite(far) & (np.abs(np.append(ref[:, 2], np.nan)[at] - y[low_][:, None]) < 0.5)).any(1)
        low_ = low_[~dry]
    wet = np.flatnonzero(ridden & (ways.on < 0) & ~ways.through[who] & ((ways.kind == WATER) | np.isin(np.arange(n), low_)))
    # One or two metres are the grid of a metre along a shore, not a way in the water.
    out["wet"] = [{"x": round(float(x[k]), 1), "z": round(float(z[k]), 1), "long": len(g), "y": None if not np.isfinite(y[k]) else round(float(y[k]), 1), "what": ways.called(k)} for g in groups(together(x[wet], z[wet])) if len(g) > 3 for k in [wet[g[len(g) // 2]]]]
    # Room below bridges, to the deck as ridden on: the beams take some of it.
    low = {}
    for q, over in ways.under.items():
        if np.isfinite(y[q]):
            for b, h, far in over:
                room = h - y[q]
                if ways.on[q] != b and room > 0.6 and far > min(4, w.bridges[b]["far"][-1] / 4) and room < low.get((b, who[q]), (99,))[0]:
                    low[b, who[q]] = room, q
    out["rooms"] = sorted(({"x": round(float(x[q]), 1), "z": round(float(z[q]), 1), "room": round(float(r), 2), "ridden": bool(ridden[q]), "what": ways.called(q)} for (b, _), (r, q) in low.items() if r < 5), key=lambda t: t["room"])
    for b in w.bores:
        c = b["c"] - max(b["a"][2], b["b"][2])
        if c < 2.2:
            out["rooms"].append({"x": round(float(b["a"][0]), 1), "z": round(float(b["a"][1]), 1), "room": round(float(c), 2), "ridden": True, "what": "underpass"})
    # Bridges: an end that does not meet the ground, and a middle that hangs.
    decks = []
    q = np.flatnonzero(ridden & (ways.on >= 0))
    carried = {int(ways.on[q[g[0]]]): q[g] for g in groups(ways.on[q])}  # bridge -> places of bicycle ways on it
    for n_, b in enumerate(w.bridges):
        p, long = b["p"], b["far"][-1]
        if long < 3:
            continue
        # A branch's line may run on past its outline, so that it does not sink where it begins: the end is where the outline has it.
        t = np.linspace(0, long, max(2, round(long / 0.5)) + 1)
        q = np.column_stack([np.interp(t, b["far"], p[:, k]) for k in range(3)])
        held = np.flatnonzero(shapely.dwithin(b["o"], shapely.points(q[:, :2]), 0.1))
        if len(held) and held[-1] - held[0] > 4:
            inner = (b["far"] > t[held[0]]) & (b["far"] < t[held[-1]])
            p = np.concatenate([q[held[:1]], p[inner], q[held[-1:]]])
            far = np.concatenate([t[held[:1]], b["far"][inner], t[held[-1:]]])
            far, long = far - far[0], float(far[-1] - far[0])
        else:
            far = b["far"]
        ends = np.array([p[0] + (p[0] - p[1]) / (math.hypot(*(p[0] - p[1])[:2]) or 1) * 1.0, p[-1] + (p[-1] - p[-2]) / (math.hypot(*(p[-1] - p[-2])[:2]) or 1) * 1.0])
        g, on = w.ground(ends[:, 0], ends[:, 1])
        gaps = [float(v) for v in np.where(on == WATER, np.nan, p[[0, -1], 2] - g)]
        # A branch begins on the bridge it leaves, not on the ground: there the other deck is what its end has to meet.
        # Where several meet each ends in half a circle round the joint, so look there too and not only beyond it.
        back = np.array([[np.interp(v, far, p[:, k]) for k in range(3)] for v in (0, long, 1.5, long - 1.5, 3, long - 3)])
        ask = np.concatenate([np.column_stack([ends[:, :2], p[[0, -1], 2]]), back])
        for m, q, h, _ in w.decks(ask[:, 0], ask[:, 1]):
            for i, v in zip(q.tolist(), h.tolist()):
                if m != n_ and abs(ask[i, 2] - v) < abs(np.nan_to_num(gaps[i % 2], nan=np.inf)):
                    gaps[i % 2] = float(ask[i, 2] - v)
        # Does a bike come there? The bridges of trams, trains and motorways are seen, not ridden, and are listed by themselves.
        mine = carried.get(n_, np.zeros(0, int))
        met = [bool((np.hypot(ways.x[mine] - p[-k, 0], ways.z[mine] - p[-k, 1]) < 8).any()) for k in (0, 1)]
        chord = np.interp(far, [0, long], p[[0, -1], 2])
        # Walks of boards lie on the ground and go up and down with it: only what is up in the air can hang.
        g, on = w.ground(p[:, 0], p[:, 1])
        air = (on == WATER) | ~np.isfinite(g) | (p[:, 2] - g > 1.5)
        sag = float(np.where(air, chord - p[:, 2], 0).max())
        c = b["o"].centroid
        gap, k = max(((v, k) for k, v in enumerate(gaps) if v == v), key=lambda t: (met[t[1]] and abs(t[0]) > END, abs(t[0])), default=(0, 0))
        near = np.hypot(ways.x - c.x, ways.z - c.y).argmin()
        if abs(gap) > 0.4 or sag > max(0.4, 0.01 * long):
            decks.append({"x": round(c.x, 1), "z": round(c.y, 1), "long": round(float(long)), "end": round(gap, 2), "sag": round(sag, 2), "ridden": bool(met[k] if abs(gap) > END else len(mine)), "at": [round(float(v), 1) for v in p[-k, :2]], "what": ways.called(near)})
    out["decks"] = sorted(decks, key=lambda t: -max(abs(t["end"]), t["sag"]))
    return out


# ---- limits, and the report --------------------------------------------------------------------
# What an area may have at most: (key, limit, unit, why). The same for a draft and for a finished sheet: a rider does not know which one the road is on.
LIMITS = [
    ("way_mid", 0.12, "m", "half of the ways' points: the city measures to 0.15-0.2 m, the edge of a street lies up to 0.1 m below its middle, and the national model lies 0.05 m above the city's points"),
    ("way_90", 0.30, "m", "nine in ten: camber and accuracy together, and no more"),
    ("way_far", 2.0, "%", "points of ways off by more than 0.5 m: new road works that no open model has yet come to about 1 %"),
    ("ground_90", 0.35, "m", "nine in ten on the ground: banks and grass are measured less evenly than asphalt"),
    ("ground_far", 4.0, "%", "ground off by more than 0.5 m: seen, but hardly ridden"),
    ("agree_90", 0.40, "m", "ways against the national model (or Helsinki's own survey, if closer), bridges left out: the model is 2 m wide and lies 0.05 m high, so a little more than against the city"),
    ("false_steep", 2.0, "m/km", "metres steeper than 12 % where no survey rises as much to within 0.4 m (the national model, Helsinki's own of 1 m, the city's points at both ends): every one is felt on the trainer"),
    ("jolts", 0.5, "/km", "sudden changes of slope (JOLT): one in two kilometres is what finished sheets have on real rock and ramps"),
    ("steps", 0, "", "two ways that meet at different heights: always a fault"),
    ("wet", 0, "", "a way in the water: always a fault"),
    ("low", 0, "", "less than 2.5 m of room below a bridge, to the deck as ridden: the rider's head is at 1.8 m, and beams take half a metre"),
    ("ends", 0, "", "a bridge whose end lies more than 0.6 m off the ground before it, or that hangs by more than 1 m"),
]
ROOM, END = 2.5, 0.6


def shares(found, x, z):
    """The number of the area each place is in, -1 for none."""
    out = np.full(len(x), -1)
    for i, a in enumerate(found):
        o = outline(a)
        shapely.prepare(o)
        x0, z0, x1, z1 = o.bounds
        q = np.flatnonzero((x >= x0) & (x <= x1) & (z >= z0) & (z <= z1) & (out < 0))
        out[q[in_ring(o, x[q], z[q])]] = i
    return out


def pct(v, *p):
    v = np.abs(v[np.isfinite(v)])
    return [round(float(q), 3) for q in np.percentile(v, p)] if len(v) else [None] * len(p)


def check(only=()):
    started, found = time.time(), areas()
    w = World(WORLD)
    ways = Ways(w)
    ref = measured()
    # Which are held back is counted over all of them, before any is left out here.
    single, lines = held_back(ref)
    if len(ref):
        # Only what lies on the world's blocks can be compared.
        here = np.isfinite(w.ground(ref[:, 0], ref[:, 1])[0])
        ref, single, lines = ref[here], single[here], lines[here]
    base, step, odd, layer = references(ref) if len(ref) else (np.zeros(0), np.zeros(0, bool), np.zeros(0, bool), np.zeros(0, int))
    ground, way, at = against_city(w, ways, ref, base, step | odd) if len(ref) else (np.zeros(0),) * 3
    model = national(ways.x, ways.z)
    plain = (ways.on < 0) & ~ways.inside & (ways.kind != WATER)
    off = np.where(plain, ways.y - model, np.nan)
    survey = flown(ways.x, ways.z)
    # Of the two surveys the one the way is closer to: where they disagree by metres, somebody has built or dug between them.
    newer = np.where(plain, ways.y - survey, np.nan)
    nation, off = off, np.where(np.abs(newer) < np.abs(off), newer, off)
    ride = along(w, ways, model, survey, ref)
    # On the draft a point it was made from proves little.
    judge = lines | np.array([k["area"] != "espoo" for k in w.sheets] + [True])[w.owner(ref[:, 0], ref[:, 1])]
    in_ref, in_way = shares(found, ref[:, 0], ref[:, 1]), shares(found, ways.x, ways.z)
    long = np.where(np.diff(ways.id, prepend=-1) == 0, np.diff(ways.s, prepend=0), 0)
    ridden = ways.ridden[ways.id]

    names = cKDTree(np.column_stack([ways.x, ways.z])) if len(ways.x) else None
    by = lambda x, z: (lambda d, k: ways.called(k) if d < 30 else f"{round(d)} m from any way, by {ways.called(k)}")(*names.query([x, z]))
    # Roads for cars only are seen, not ridden: they are listed by themselves and do not count against an area.
    cars = (at >= 0) & ~ways.ridden[ways.id[at]]
    ridden_ways, car_roads = np.where(cars, np.nan, way), np.where(cars, way, np.nan)
    bad, roads = (spots(ref[:, 0], ref[:, 1], v, ref[:, 2], base, ref[:, 3], lambda k: ways.called(int(at[k]))) for v in (ridden_ways, car_roads))
    soil = spots(ref[:, 0], ref[:, 1], np.where(np.isfinite(way), np.nan, ground), ref[:, 2], base, ref[:, 3], lambda k: by(ref[k, 0], ref[k, 1]))
    # Where the city has not measured, the national model is all there is.
    known = cKDTree(ref[np.isfinite(way) | np.isfinite(ground), :2]) if len(ref) else None
    alone = known.query(np.column_stack([ways.x, ways.z]), distance_upper_bound=15)[0] > 15 if known else np.ones(len(ways.x), bool)
    lone = np.where(alone & ways.ridden[ways.id], off, np.nan)
    against = spots(ways.x, ways.z, lone, model, np.full(len(model), np.nan), np.zeros(len(model)), lambda k: ways.called(k), 0.6)

    lists = {"ways": bad, "ground": soil, "model": against, "steep": [r for r in ride["steep"] if not r["real"] and not r["survey"]], "jolts": ride["jolts"], "steps": ride["steps"], "wet": ride["wet"],
             "low": [r for r in ride["rooms"] if r["room"] < ROOM and r["ridden"]], "ends": [d for d in ride["decks"] if d["ridden"] and (abs(d["end"]) > END or d["sag"] > 1)],
             "unridden": [d for d in ride["decks"] if not d["ridden"] and (abs(d["end"]) > END or d["sag"] > 1)], "roads": roads}
    for v in (*lists.values(), ride["steep"]):
        if v:
            for r, i in zip(v, shares(found, np.array([r["x"] for r in v]), np.array([r["z"] for r in v]))):
                r["area"] = found[i]["id"] if i >= 0 else None
    out = []
    for i, a in enumerate(found):
        here, mine = in_way == i, in_ref == i
        if only and a["id"] not in only or not here.any():
            continue
        km = long[here & ridden].sum() / 1000
        count = lambda k: sum(r["area"] == a["id"] for r in lists[k])
        m, best = nation[here & ridden], off[here & ridden]
        g, v = ground[mine & judge], ridden_ways[mine & judge]
        g, v, m = (q[np.isfinite(q)] for q in (g, v, m))
        far = lambda q: round(float((np.abs(q) > 0.5).mean() * 100), 2) if len(q) else None
        told = lambda q: [int(np.isfinite(q).sum()), *pct(q, 50, 90, 99), far(q[np.isfinite(q)])]
        slope = ride["slope"][in_way[ride["slope_at"]] == i]
        r = {"id": a["id"], "km": round(km, 1), "drives": round(long[here & ~ridden].sum() / 1000, 1), "measured": len(v), "measured_ground": len(g), "left_out": int((step | odd)[mine].sum()),
             **dict(zip(("way_mid", "way_90", "way_99"), pct(v, 50, 90, 99))), "way_far": far(v), "way_lean": round(float(np.median(v)), 3) if len(v) else None,
             **dict(zip(("ground_mid", "ground_90", "ground_99"), pct(g, 50, 90, 99))), "ground_far": far(g),
             "all": {"ways": told(ridden_ways[mine]), "ground": told(ground[mine])}, "single": {"ways": told(ridden_ways[mine & single]), "ground": told(ground[mine & single])}, "draft": round(float((~judge[mine]).mean()), 2) if mine.any() else 0,
             **dict(zip(("model_mid", "model_90", "model_99"), pct(m, 50, 90, 99))), "model_far": far(m), "agree_90": pct(best[np.isfinite(best)], 90)[0], "model_lean": round(float(np.median(m)), 3) if len(m) else None,
             **dict(zip(("slope_50", "slope_90", "slope_99", "slope_999"), pct(slope, 50, 90, 99, 99.9))), "steep_m": sum(r["long"] for r in ride["steep"] if r["area"] == a["id"]),
             "false_steep": round(sum(r["long"] for r in lists["steep"] if r["area"] == a["id"]) / max(km, 1), 2), "jolts": round(count("jolts") / max(km, 1), 2), **{k: count(k) for k in ("steps", "wet", "low", "ends")}}
        # A share of a handful of points says nothing.
        few = {k for k in r if k.startswith("way_") and len(v) < 200 or k.startswith("ground_") and len(g) < 200 or k in ("false_steep", "jolts") and km < 1}
        r["fails"] = [k for k, most, *_ in LIMITS if r.get(k) is not None and k not in few and r[k] > most]
        r["reference"] = "city" if len(v) >= 200 else "national model only"
        out.append(r)
    result = {"made": time.strftime("%Y-%m-%d %H:%M"), "world": str(WORLD), "stamp": w.head.get("stamp"), "areas": out, "lists": {k: [r for r in v if not only or r["area"] in only] for k, v in lists.items()}}
    # A look at a few areas must not take the place of the whole report.
    to = REPORT.with_name(f"{REPORT.stem}-part.json") if only else REPORT
    to.parent.mkdir(parents=True, exist_ok=True)
    to.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":"), default=float))
    show(result, found)
    import resource
    print(f"\n{time.time() - started:.0f} s, {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1e9 if sys.platform == 'darwin' else 1e6):.1f} GB at most; everything is in {to}")
    return any(r["fails"] for r in out)


WORDS = {"ways": "ways off by more than 0.5 m from what the city measured", "model": "ways off by more than 0.6 m from the national model where the city has measured nothing", "steps": "steps where ways meet", "wet": "ways in the water",
         "low": f"less than {ROOM} m of room below a bridge", "ends": "ends and middles of bridges where bikes go", "unridden": "the same where only trams, trains and cars go (not counted)", "steep": "steeper than 12 %, but the ground is not", "jolts": "sudden changes of slope", "ground": "ground off by more than 0.5 m, away from ways", "roads": "roads for cars only, off by more than 0.5 m from what the city measured"}


def line_of(k, r):
    at = f"at {r['x']:.0f}, {r['z']:.0f}  {r['what']}"
    if k in ("ways", "ground", "model", "roads"):
        return f"{r['off']:+6.2f} m (usually {r['usual']:+.2f}, {r['points']} points over {r['wide']} m{', measured ' + str(r['measured']) if r['measured'] else ''})  {at}: {r['verdict']}"
    if k == "steep":
        return f"{r['slope']:4d} % at most, {r['mean']} % over {r['long']} m, {'not known' if r['model'] is None else str(r['model']) + ' %'} in the model{', on a bridge' if r['bridge'] else ''}  {at}"
    if k == "jolts":
        return f"{r['bend']:+4d} points of slope{', on a bridge' if r['bridge'] else ''}  {at}"
    if k == "wet":
        return f"{r['long']:4d} m, ground at {r['y']}  {at}"
    if k == "low":
        return f"{r['room']:5.2f} m  {at}"
    if k in ("ends", "unridden"):
        return f"end {r['end']:+.2f} m, middle hangs {r['sag']:.2f} m, {r['long']} m long  {at}"
    return f"{r['off']:+6.2f} m  {at}"


def show(result, found, most=None):
    most = most or int(next((a.split("=")[1] for a in sys.argv if a.startswith("--most=")), 12))
    title = {a["id"]: a["name"] for a in found}
    n = lambda v, f="5.2f": "    -" if v is None else format(v, f)
    print(f"World {result['world']}, made {result['stamp']}. Errors in metres: half / nine in ten / 99 in 100, and the share off by more than 0.5 m.\n")
    print(f"{'area':18}{'km':>6} {'points':>7}  {'ways: city':25} {'ground: city':25} {'ways: national model':25} {'false steep':>11} {'jolts':>6} steps wet low ends  verdict")
    for r in sorted(result["areas"], key=lambda r: (not r["fails"], -len(r["fails"]), -(r["way_far"] or r["model_far"] or 0))):
        three = lambda k: f"{n(r[k + '_mid'])} {n(r[k + '_90'])} {n(r[k + '_99'])} {n(r[k + '_far'], '5.1f')}%"
        print(f"{title[r['id']]:18}{r['km']:6.1f} {r['measured']:7d}  {three('way'):25} {three('ground'):25} {three('model'):25} {r['false_steep']:6.1f} m/km {r['jolts']:6.2f} {r['steps']:5d} {r['wet']:3d} {r['low']:3d} {r['ends']:4d}  {'FAILS ' + ', '.join(r['fails']) if r['fails'] else 'passes'}")
    if any(r["draft"] > 0 for r in result["areas"]):
        print("\nOn the draft the table counts only the lines held back from it. Beside them: single points held back (their neighbours were used), and all points, most of which it was made from.")
        few = lambda v: f"{n(v[1])} {n(v[2])} {n(v[3])} {n(v[4], '5.1f')}% of {v[0]:6d}"
        for r in result["areas"]:
            if r["draft"] > 0:
                print(f"    {title[r['id']]:18} ways: single {few(r['single']['ways'])}, all {few(r['all']['ways'])}   ground: single {few(r['single']['ground'])}, all {few(r['all']['ground'])}")
    for k, words in WORDS.items():
        v = result["lists"][k]
        print(f"\n{len(v)} places: {words}")
        for r in v[:most]:
            print("   ", line_of(k, r))
    print("\nLimits:")
    for k, limit, unit, why in LIMITS:
        print(f"    {k} {limit} {unit}: {why}")


def sources():
    """Which height system each source has, and how far they agree: without this nobody could tell a wrong map from a wrong reference."""
    ref = measured()
    base, step, odd, layer = references(ref)
    off, year, fine = ref[:, 2] - base, ref[:, 3].astype(int), ~step & ~odd
    print(f"{len(ref)} points measured by the city, {step.mean() * 100:.1f} % beside a step of over 0.6 m, {odd.mean() * 100:.1f} % alone against their neighbours: both left out.\n")
    print("City less national model (N2000), by the year of measuring. N60 lies 0.30 m below N2000 here and N43 0.43 m: a year still in one of them would show that much below the others.")
    for a, b in ((1900, 2002), (2003, 2005), (2006, 2008), (2009, 2011), *((y, y) for y in range(2012, 2030))):
        q = fine & (year >= a) & (year <= b) & (layer != BRIDGE) & np.isfinite(off)
        if q.sum() > 100:
            print(f"    {a}-{b}: {q.sum():7d} points, middle {np.median(off[q]):+.2f}, nine in ten within {np.percentile(np.abs(off[q]), 90):.2f}, off by more than 0.5 m {(np.abs(off[q]) > 0.5).mean() * 100:.1f} %")
    for k, name in enumerate(LAYERS):
        q = fine & (layer == k) & np.isfinite(off)
        if q.any():
            print(f"    {name}: {q.sum()} points, middle {np.median(off[q]):+.2f}, nine in ten within {np.percentile(np.abs(off[q]), 90):.2f}, off by more than 0.5 m {(np.abs(off[q]) > 0.5).mean() * 100:.1f} %")
    # The city against itself: points of different years less than half a metre apart.
    q = np.flatnonzero(layer != BRIDGE)
    p = cKDTree(ref[q, :2]).query_pairs(0.5, output_type="ndarray")
    p = q[p[np.abs(year[q[p[:, 0]]] - year[q[p[:, 1]]]) >= 3]]
    d = np.where(year[p[:, 0]] < year[p[:, 1]], 1, -1) * (ref[p[:, 1], 2] - ref[p[:, 0], 2])
    if len(d):
        print(f"\nThe city against itself, {len(d)} pairs less than 0.5 m apart and three years or more between them: newer less older, middle {np.median(d):+.2f}, nine in ten within {np.percentile(np.abs(d), 90):.2f}, off by more than 0.5 m {(np.abs(d) > 0.5).mean() * 100:.1f} %")


if __name__ == "__main__":
    fetch()
    if "--sources" in sys.argv:
        sources()
    elif "--fetch" not in sys.argv:
        sys.exit(check([a for a in sys.argv[sys.argv.index("--area") + 1:] if not a.startswith("--")] if "--area" in sys.argv else ()))
