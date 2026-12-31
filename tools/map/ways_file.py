"""Writes the network of ways and other long lists of numbers of the world as `ways.bin.gz`, read by src/world/waysFile.ts: change both together.

A length and that many bytes of JSON: `names` and `kinds` that ways point into, how many `edges` and `drives` there are, and `parts`: where each list of numbers begins and how many bytes it has.
Every list is whole numbers, small ones in one byte: seven bits at a time, the lowest first, with the highest bit set while more follow. The lowest bit of a number is its sign. Places are centimetres, each told from the one before.
"""
import gzip
import json
import struct

import numpy as np

# What the bits of a way say: keys that are 1 or missing, then whether it has a bridge, lanes, and a name.
ONES, DECK, LANES, NAMED = ("o", "c", "t", "x"), 16, 32, 64
KNOWN = {"a", "b", "p", "k", "w", "n", "d", "l", *ONES}


def small(numbers):
    """Whole numbers in as few bytes as each needs."""
    v = np.asarray(numbers, np.int64)
    z = ((v << 1) ^ (v >> 63)).astype(np.uint64)
    wide = np.ones(len(z), np.int64)
    for k in range(1, 5):
        wide += z >= (1 << (7 * k))
    if len(z) and int(z.max()) >= 1 << 35:
        raise SystemExit("a number of the world is too large for ways.bin.gz")
    out, at = np.zeros(int(wide.sum()), np.uint8), np.concatenate([[0], np.cumsum(wide)[:-1]]).astype(np.int64)
    for k in range(5):
        here = wide > k
        out[at[here] + k] = ((z[here] >> np.uint64(7 * k)) & np.uint64(127)).astype(np.uint8) | np.where(wide[here] > k + 1, 128, 0).astype(np.uint8)
    return out.tobytes()


def cm(v):
    """Centimetres. What is told more finely would come back changed, so it stops the build."""
    q = round(v * 100)
    if abs(v * 100 - q) > 1e-3:
        raise SystemExit(f"{v} has more than two decimals")
    return q


def steps(points, out, x=0, z=0):
    """Places one after the other, each as steps from the one before."""
    for p in points:
        u, v = cm(p[0]), cm(p[1])
        out += (u - x, v - z)
        x, z = u, v
    return x, z


def packed(world):
    """The file, and the world without what is in it."""
    names, kinds, know = [], [], ({}, {})
    parts = {k: [] for k in ("nodes", "ways", "points", "lanes", "cars", "shore", "bridges")}

    def number(which, v):
        if v not in know[which]:
            know[which][v] = len(know[which])
            (names, kinds)[which].append(v)
        return know[which][v]

    steps(world["nodes"], parts["nodes"])
    was = 0
    for e in (*world["edges"], *world["drives"]):
        if e.keys() - KNOWN or any(e.get(k, 1) != 1 for k in ONES):
            raise SystemExit(f"ways.bin.gz knows nothing of {sorted(e.keys() - KNOWN) or e}")
        bits = sum(1 << i for i, k in enumerate(ONES) if k in e) | (DECK if "d" in e else 0) | (LANES if "l" in e else 0) | (NAMED if "n" in e else 0)
        parts["ways"] += (bits, e["a"] - was, e["b"] - e["a"], number(1, e["k"]), cm(e["w"]), len(e["p"]))
        was = e["a"]
        if "n" in e:
            parts["ways"].append(number(0, e["n"]))
        if "d" in e:
            parts["ways"].append(e["d"])
        steps(e["p"], parts["points"], *(cm(v) for v in world["nodes"][e["a"]]))
        for lane in e.get("l", ()):
            parts["lanes"] += (len(lane), *np.diff([0, *lane]).tolist())
    x = z = 0
    for u, v, turn, n in world["cars"]:
        parts["cars"] += (cm(u) - x, cm(v) - z, round(turn * 1000), n)
        x, z = cm(u), cm(v)
    for ring in world["shore"]:
        parts["shore"].append(len(ring))
        steps(ring, parts["shore"])
    sheets = []
    for s in world["sheets"]:
        rest = []
        for b in s["bridges"]:
            b, to = dict(b), parts["bridges"]
            o, p, m = b.pop("o"), b.pop("p"), b.pop("m")
            to.append(len(o))
            at = steps(o, to)
            to.append(len(p))
            steps(p, to, *at)
            to += np.diff([0, *(cm(q[2]) for q in p)]).tolist()
            to.append(len(m))
            for k, v in m.items():
                to += (int(k), len(v) // 2)
                steps(zip(v[::2], v[1::2]), to, *at)
            rest.append(b)
        sheets.append({**s, "bridges": rest})
    blob, where = bytearray(), {}
    for k, v in parts.items():
        b = small(v)
        where[k] = [len(blob), len(b)]
        blob += b
    head = json.dumps({"stamp": world["stamp"], "names": names, "kinds": kinds, "nodes": len(world["nodes"]), "edges": len(world["edges"]), "drives": len(world["drives"]), "cars": len(world["cars"]), "shore": len(world["shore"]), "parts": where}, separators=(",", ":"), ensure_ascii=False).encode()
    return struct.pack("<I", len(head)) + head + bytes(blob), {**{k: v for k, v in world.items() if k not in ("nodes", "edges", "drives", "cars", "shore")}, "sheets": sheets}


def write(folder, world):
    """Both files of what the whole world shares; the size of each in bytes."""
    ways, rest = packed(world)
    files = {"world.json.gz": json.dumps(rest, separators=(",", ":"), ensure_ascii=False, default=float).encode(), "ways.bin.gz": ways}
    out = {}
    for name, raw in files.items():
        tight = gzip.compress(raw, 9, mtime=0)
        (folder / name).write_bytes(tight)
        out[name] = len(tight)
    return out
