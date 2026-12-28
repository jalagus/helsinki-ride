"""Cuts the ground of a map into files of one tile each, so that the game fetches only what is near.

    AREA=otaniemi uv run tools/map/tiles.py       # a map that build.py made before it did this by itself

tiles/<x>_<z>.bin.gz  the exact outlines of every surface in a tile, as triangles cut along the terrain grid: a list of [class, points, corners, offset, wide numbers, level], then the numbers.
ground.bin.gz         keeps in their place what is drawn of a tile from afar: the same surfaces read off once a metre, their borders smoothed. They are not cut along the grid; the game does that (`cutCoarse` in rock.ts).
world.json.gz         `tiles` lists the shapes for afar, `stamp` changes with the files of the tiles.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1"]
# ///
import gzip
import hashlib
import json
import os
import shutil
import struct
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
from scipy import ndimage

from area import OUT, TILE

KERB, PAINT, PATH = 12, 16, 2
# Bends smaller than a square this wide go: from 500 m on, where these shapes are seen, a point of the picture is about half a metre.
CALM = 3.0
SPECK = 8  # square metres


def mesh_at(ground, half, grid):
    """Where in ground.bin the triangles begin."""
    size, = struct.unpack("<I", ground[:4])
    at = 8 + size * size * 2
    at += -at % 4 + (2 * half) ** 2
    at += 4 + struct.unpack("<I", ground[at:at + 4])[0] * (4 + grid * grid * 2)
    return at + 4 + struct.unpack("<I", ground[at:at + 4])[0] * 16


def triangles(mesh, group):
    _, points, corners, at, big, _ = group
    v = np.frombuffer(mesh, "<u2", points * 2, at).reshape(-1, 2) / 65535 * TILE
    return v[np.frombuffer(mesh, "<u4" if big else "<u2", corners, at + points * 4).reshape(-1, 3)]


def classes(mesh, groups):
    """Class + 32 × level of every square metre of a tile, -1 where there is no land. Lines of paint and kerbs are too thin for it: what lies beside them goes on."""
    g, thin = np.full((TILE, TILE), -1, np.int16), 99
    for group in groups:
        kind = thin if group[0] in (KERB, PAINT) else group[0] + 32 * group[5]
        for t in triangles(mesh, group):
            (x0, z0), (x1, z1) = np.ceil(t.min(0) - 0.5).astype(int).clip(0), np.floor(t.max(0) - 0.5).astype(int).clip(max=TILE - 1)
            if x1 < x0 or z1 < z0:
                continue
            x, z = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(z0, z1 + 1) + 0.5)
            s = [(t[k - 2][0] - t[k][0]) * (z - t[k][1]) - (t[k - 2][1] - t[k][1]) * (x - t[k][0]) for k in range(3)]
            g[z0:z1 + 1, x0:x1 + 1][np.all([q >= -1e-7 for q in s], 0) | np.all([q <= 1e-7 for q in s], 0)] = kind
    bad, good = g == thin, (g >= 0) & (g != thin)
    if bad.any():
        g[bad] = g[tuple(ndimage.distance_transform_edt(~good, return_distances=False, return_indices=True))][bad] if good.any() else PATH
    # Specks go to what lies round them, and so do holes: the middle of a square metre may fall between two surfaces.
    small = np.zeros_like(bad)
    for kind in np.unique(g):
        mark, n = ndimage.label(g == kind)
        small |= np.r_[False, np.bincount(mark.ravel(), minlength=n + 1)[1:] < SPECK][mark]
    rest = (g >= 0) & ~small
    if small.any() and rest.any():
        g[small] = g[tuple(ndimage.distance_transform_edt(~rest, return_distances=False, return_indices=True))][small]
    return g


def pieces(p):
    """A shape as triangles. Shapes read off a grid may touch themselves in a corner, which not every one of them survives."""
    try:
        return [shapely.constrained_delaunay_triangles(p)]
    except shapely.errors.GEOSException:
        return [shapely.constrained_delaunay_triangles(q) for q in shapely.get_parts(shapely.make_valid(p.buffer(-0.01).buffer(0))) if q.geom_type == "Polygon"]


def from_afar(job):
    """The surfaces of one tile as few triangles, with corners at whole metres: [(class, level, points, corners)]."""
    mesh, groups = job
    g = classes(mesh, groups)
    kinds, shapes = [], []
    for kind in (int(k) for k in np.unique(g)):
        z, x = np.nonzero(g == kind)
        first = np.nonzero(np.r_[True, (np.diff(z) != 0) | (np.diff(x) != 1)])[0]
        last = np.r_[first[1:] - 1, len(z) - 1]
        for p in shapely.get_parts(shapely.unary_union(shapely.box(x[first], z[first], x[last] + 1, z[last] + 1))):
            kinds.append(kind)
            shapes.append(p)
    # Neighbours keep the same border, and nothing changes along the sides of the tile. The water counts as one, so that the shore is smoothed as well. For that both need a corner wherever one of them has one: at every metre.
    shapes = shapely.coverage_simplify(shapely.segmentize(np.array(shapes, dtype=object), 1), CALM, simplify_boundary=False)
    out = []
    for kind in sorted(set(kinds) - {-1}):
        tri = np.array([q for k, p in zip(kinds, shapes) if k == kind for q in pieces(p)], dtype=object)
        c = shapely.get_coordinates(shapely.get_parts(tri)).reshape(-1, 4, 2)[:, :3]
        c = np.round(c)  # corners are at whole metres
        a = (c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 2, 0] - c[:, 0, 0]) * (c[:, 1, 1] - c[:, 0, 1])
        c = np.where((a > 0)[:, None, None], c[:, ::-1], c)[np.abs(a) > 1e-4]  # counter-clockwise from above, as tile_mesh
        if len(c):
            v, idx = np.unique(np.round(c.reshape(-1, 2) / TILE * 65535).astype("<u2"), axis=0, return_inverse=True)
            out.append((kind % 32, kind // 32, v, idx.reshape(-1).astype("<u2")))
    return out


def cut(world, ground, out, say=print):
    """Changes `world`, writes the tiles into a new folder beside the old one and returns the new ground.bin and that folder; `swap` puts it in place."""
    at = mesh_at(ground, world["half"], world["grid"])
    mesh, rows, blob, stamp = ground[at:], [], bytearray(), hashlib.sha256()
    jobs, files = [], {}
    for x, z, groups in world["tiles"]:
        own, moved = bytearray(), []
        for cls, points, corners, o, big, up in groups:
            moved.append([cls, points, corners, len(own), big, up])
            own += mesh[o:o + points * 4 + corners * (4 if big else 2)]
            own += b"\0" * (-len(own) % 4)
        jobs.append((bytes(own), moved))
        files[f"{x}_{z}.bin.gz"] = struct.pack("<I", len(moved)) + np.array(moved, "<u4").tobytes() + bytes(own)
    with ProcessPoolExecutor(6) as pool:
        for (x, z, _), shapes in zip(world["tiles"], pool.map(from_afar, jobs, chunksize=2)):
            groups = []
            for cls, up, v, idx in shapes:
                groups.append([cls, len(v), len(idx), len(blob), 0, up])
                blob += v.tobytes() + idx.tobytes()
                blob += b"\0" * (-len(blob) % 4)
            rows.append([x, z, groups])
    folder = out / "tiles.new"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    most = total = 0
    for name, b in files.items():
        stamp.update(name.encode() + b)
        packed = gzip.compress(b, 9, mtime=0)
        (folder / name).write_bytes(packed)
        most, total = max(most, len(packed)), total + len(packed)
    world["tiles"], world["stamp"] = rows, stamp.hexdigest()[:10]
    say("tiles", len(files), "kB", total // 1024, "largest", most // 1024, "triangles seen from afar", sum(g[2] for r in rows for g in r[2]) // 3)
    return ground[:at] + bytes(blob), folder


def swap(folder):
    """Put the new tiles where the old ones were."""
    to, old = folder.with_name("tiles"), folder.with_name("tiles.old")
    shutil.rmtree(old, ignore_errors=True)
    if to.exists():
        to.rename(old)
    folder.rename(to)
    shutil.rmtree(old, ignore_errors=True)


def write(world, ground, out, say=print):
    """All files of a map. They change one after another at once, for a game that is running."""
    ground, folder = cut(world, ground, out, say)
    (out / "ground.bin.gz.new").write_bytes(gzip.compress(ground, 9))
    (out / "world.json.gz.new").write_bytes(gzip.compress(json.dumps(world, separators=(",", ":"), ensure_ascii=False, default=float).encode(), 9))
    swap(folder)
    for name in ("ground.bin.gz", "world.json.gz"):
        os.replace(out / f"{name}.new", out / name)
        say(name, (out / name).stat().st_size // 1024, "kB")


if __name__ == "__main__":
    world = json.loads(gzip.decompress((OUT / "world.json.gz").read_bytes()))
    if "stamp" in world:
        raise SystemExit(f"{OUT} is cut into tiles already")
    write(world, gzip.decompress((OUT / "ground.bin.gz").read_bytes()), OUT)
