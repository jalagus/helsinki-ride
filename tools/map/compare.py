"""What differs between two builds of a map: run it after changing a rule, before trusting that an area came out as it was.

    MAP_OUT=/tmp/new uv run tools/map/build.py && uv run tools/map/compare.py /tmp/new       # against public/map, of the area in AREA
    uv run tools/map/compare.py /tmp/new /tmp/old       # or against another folder

Looks at every part of all files. Ends with 1 if anything differs.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy"]
# ///
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

from area import HALF, HOME, ID

NAMES = "yard road path cobble paver gravel lawn meadow forest rock sand plants kerb yardAsphalt reed wood paint rubber".split()


def ground(b, half):
    """Every array of ground.bin by name, in the order build.py writes them. The file must end where the last one does: a new part has to be added here too."""
    size, wide = struct.unpack("<II", b[:8])
    out, at = {}, 8

    def take(name, kind, count, *shape):
        nonlocal at
        out[name] = np.frombuffer(b, kind, count, at).reshape(*shape or (count,))
        at += out[name].nbytes
    take("heights", "<u2", size * wide, size, wide)
    at += -at % 4
    take("surface", np.uint8, 4 * half * half, 2 * half, 2 * half)
    take("count", "<u4", 1)
    many = int(out.pop("count")[0])
    take("fine cells", "<u4", many)
    take("fine heights", "<i2", many * 16, many, 16)
    take("count", "<u4", 1)
    many = int(out.pop("count")[0])
    take("wall cells", "<u4", many)
    take("wall lines", "<u2", many * 2, many, 2)
    take("wall heights", "<i2", many * 4, many, 4)
    out["mesh"] = np.frombuffer(b, np.uint8, offset=at)
    return out


def meshes(world, blob):
    """The triangles of each tile, surface and level as bytes, wherever in the file they lie. Bytes that belong to none are counted too."""
    out, used = {}, 0
    for x, z, groups in world["tiles"]:
        for cls, points, corners, at, big, up in groups:
            size = points * 4 + corners * (4 if big else 2)
            out[x, z, cls, up] = blob[at:at + size].tobytes()
            used += size + -size % 4
    if used != len(blob):
        sys.exit(f"the mesh has {len(blob)} bytes, its list {used}: compare.py does not know this format")
    return out


def read(d):
    world = json.loads(gzip.decompress((d / "world.json.gz").read_bytes()))
    parts = ground(gzip.decompress((d / "ground.bin.gz").read_bytes()), world["half"])
    # A map in tiles is put together again, so that it can be compared with one made before there were any. What is seen from afar follows from the rest.
    if world.pop("stamp", None):
        rows, blob = [], b""
        for x, z, _ in world["tiles"]:
            b = gzip.decompress((d / "tiles" / f"{x}_{z}.bin.gz").read_bytes())
            n, = struct.unpack("<I", b[:4])
            rows.append([x, z, [[*g[:3], g[3] + len(blob), *g[4:]] for g in np.frombuffer(b, "<u4", n * 6, 4).reshape(-1, 6).tolist()]])
            blob += b[4 + n * 24:]
        world["tiles"], parts["mesh"] = rows, np.frombuffer(blob, np.uint8)
    return world, parts


def metre(cells, blocks, size):
    """The 1 m differences from the 4 m grid as one picture, 0 where a cell has none."""
    out = np.zeros(((size - 1) ** 2, 16), np.int32)
    out[cells] = blocks
    n = size - 1
    return out.reshape(n, n, 4, 4).transpose(0, 2, 1, 3).reshape(4 * n, 4 * n)


def name(c):
    return "water" if c == 255 else (NAMES[c & 127] if c & 127 < len(NAMES) else str(c)) + (" under a house" if c & 128 else "")


def compare(old, new, half):
    """Prints what differs and returns whether nothing does."""
    (w0, g0), (w1, g1) = old, new
    same = True
    for k in sorted(w0.keys() | w1.keys()):
        a, b = w0.get(k), w1.get(k)
        if k not in w0 or k not in w1:
            same = False
            print(f"{k}: only in the {'new' if k in w1 else 'old'} one")
        elif a != b:
            same = False
            if isinstance(a, list) and isinstance(b, list):
                p, q = ({json.dumps(v) for v in l} for l in (a, b))
                print(f"{k}: {len(a)} -> {len(b)}, {len(p - q)} gone or changed, {len(q - p)} new or changed" + ("" if p != q else ", only in another order or number"))
                for v in sorted(q - p)[:3]:
                    print("    ", v[:150])
            else:
                print(f"{k}: differs" + (f" in {', '.join(q for q in sorted(a.keys() | b.keys()) if a.get(q) != b.get(q))}" if isinstance(a, dict) and isinstance(b, dict) else f", {a} -> {b}"))
    if w0["half"] != w1["half"]:
        print("The maps are not of the same size: nothing more is compared.")
        return False
    s0, s1 = g0["surface"], g1["surface"]
    if (s0 != s1).any():
        same = False
        z, x = np.nonzero(s0 != s1)
        print(f"surface: {len(x)} square metres differ, the first at {x[0] - half}, {z[0] - half}")
        pairs, n = np.unique(np.stack([s0[z, x], s1[z, x]]), axis=1, return_counts=True)
        for i in np.argsort(-n)[:8]:
            print(f"    {name(int(pairs[0, i]))} -> {name(int(pairs[1, i]))}: {n[i]}")
    h0, h1 = (g["heights"].astype(int) / 500 for g in (g0, g1))
    if (h0 != h1).any():
        same = False
        d = np.abs(h1 - h0)
        z, x = np.unravel_index(d.argmax(), d.shape)
        print(f"heights: {np.count_nonzero(d)} points of the 4 m grid differ, most by {d.max():.2f} m at {x * 4 - half}, {z * 4 - half}")
    if not (np.array_equal(g0["fine cells"], g1["fine cells"]) and np.array_equal(g0["fine heights"], g1["fine heights"])):
        same = False
        d = np.abs(metre(g1["fine cells"], g1["fine heights"], len(h1)) - metre(g0["fine cells"], g0["fine heights"], len(h0)))
        z, x = np.unravel_index(d.argmax(), d.shape)
        print(f"fine heights: {len(g0['fine cells'])} -> {len(g1['fine cells'])} cells, {np.count_nonzero(d)} points of the 1 m grid differ against the 4 m grid, most by {d.max() / 100:.2f} m at {x - half}, {z - half}")
    for k in ("wall cells", "wall lines", "wall heights"):
        if not np.array_equal(g0[k], g1[k]):
            same = False
            print(f"{k}: {len(g0[k])} -> {len(g1[k])}, " + ("other places" if g0[k].shape != g1[k].shape else f"{np.count_nonzero((g0[k] != g1[k]).reshape(len(g0[k]), -1).any(1))} differ"))
    m0, m1 = meshes(w0, g0["mesh"]), meshes(w1, g1["mesh"])
    other = sorted(k for k in m0.keys() | m1.keys() if m0.get(k) != m1.get(k))
    if other:
        same = False
        print(f"mesh: {len(other)} of {len(m0.keys() | m1.keys())} pieces differ, in {len({k[:2] for k in other})} tiles, the first at {other[0][0]}, {other[0][1]} ({name(other[0][2])})")
    return same


if __name__ == "__main__":
    sub = "" if HOME else ID
    given = Path(sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__))
    against = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[2] / "public" / "map"
    same = compare(read(against / sub), read(given / sub), HALF)
    print("The same, byte for byte once unpacked." if same else "")
    sys.exit(0 if same else 1)
