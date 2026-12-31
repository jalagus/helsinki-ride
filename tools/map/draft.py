"""The draft of all Espoo (docs/espoo.md): roads, ground, crude houses and woods, as light blocks that merge.py puts round the finished sheets.

    uv run tools/map/draft_fetch.py && uv run tools/map/draft.py        # what has not changed is kept; ALL=1 makes everything again
    CELLS=-2000_1000,... uv run tools/map/draft.py                      # only these cells, by their north-west corner
    uv run tools/map/draft.py --edges                                   # only the cells where finished sheets have more or less ground than before; merge.py does it by itself

First what goes over the whole city: the network of ways with a height for every few metres (draft_ways.py), bridges (draft_decks.py), lakes, houses (draft_things.py). Then cells of 2 km, each in a process
of its own (draft_cell.py, draft_ground.py): the ground with the ways laid into it, and the blocks as files. All of it is kept in tools/map/cache/city/draft.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj", "tifffile", "imagecodecs", "pillow"]
# ///
import hashlib
import os
import pickle
import resource
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from multiprocessing import get_context

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import Polygon, box

import draft_decks
import draft_join
import draft_measured
import draft_osm
import draft_things as things
import draft_ways
from draft_area import CELL, HERE, RAW, WORK, cells
from draft_cell import cell

DRAFT = WORK / "draft"
T0 = time.time()


def say(*a):
    peak = lambda who: resource.getrusage(who).ru_maxrss / (2 ** 30 if sys.platform == "darwin" else 2 ** 20)
    print(f"{time.time() - T0:6.1f}", *a, f"[peak {peak(resource.RUSAGE_SELF):.1f} GB]", flush=True)


def stamp(*files):
    """Changes with the program and with the files it reads."""
    h = hashlib.sha256()
    for f in files:
        h.update(f.read_bytes() if f.suffix == ".py" else f"{f.name} {f.stat().st_size}".encode())
    return h.hexdigest()[:16]


# Read as the program starts, so that a change during a run does not pass for what was running.
CITY_CODE = stamp(*(HERE / f"{n}.py" for n in ("draft_area", "draft_osm", "draft_ways", "draft_decks", "draft_things", "draft_measured", "curves", "kinds")))
CELL_CODE = stamp(*(HERE / f"{n}.py" for n in ("draft_area", "draft_ground", "draft_things", "draft_measured", "draft_cell", "ponds")))


def city():
    """What goes over the whole city, from the cache if nothing it depends on has changed."""
    own = CITY_CODE + stamp(*sorted((RAW / "osm").glob("*.json")), *sorted((RAW / "espoo").glob("*Rak*.xml")))
    f = DRAFT / "city.pkl"
    if f.exists() and not os.environ.get("ALL"):
        d = pickle.loads(f.read_bytes())
        if d["stamp"] == own:
            say("the city as it was")
            return d
    osm = draft_osm.Map()
    land = draft_osm.land()
    say("map read", len(osm.ways), "ways", len(osm.areas), "areas")
    edges, place = draft_ways.build(osm, say)
    edges = draft_ways.indoors(edges, things.outlines(osm), say)
    edges = draft_ways.stubs(edges, say)
    edges = draft_ways.joined(edges, place, say)
    edges = draft_ways.drawn_together(edges, place, say)
    edges, odd = draft_ways.crossings(edges, place, say)
    draft_ways.heights(edges, say)
    edges = draft_decks.uncoiled(draft_ways.lengthened(edges, say))
    lakes, sea = things.dry(edges, *things.water(osm, land, say))
    decks = draft_decks.decks(edges, say)
    laid, soft = things.drawn(osm, edges)
    d = {"stamp": own, "edges": edges, "decks": decks, "lakes": lakes, "sea": sea, "land": land, "odd": odd, "houses": things.houses(osm, edges, say), "drawn": laid, "soft": soft, "places": things.places(osm)}
    DRAFT.mkdir(parents=True, exist_ok=True)
    f.write_bytes(pickle.dumps(d, 5))
    say("the city is done")
    return d


def only_city():
    city()


def finished():
    """The ground that finished sheets have, in the draft's metres."""
    import merge
    from draft_area import AT
    return shapely.transform(merge.taken(), lambda c: c - np.array(AT))


def main():
    if edges := "--edges" in sys.argv:
        d = pickle.loads((DRAFT / "city.pkl").read_bytes())
    else:
        draft_measured.prepare()
        with ProcessPoolExecutor(1, mp_context=get_context("spawn")) as alone:  # whose memory is free again afterwards
            alone.submit(only_city).result()
        d = city()
        (DRAFT / "store").write_text(os.environ.get("MAP_STORE", ""))  # where the downloads are, for merge.py
    taken = finished()
    shapely.prepare(taken)
    wanted = [tuple(int(v) for v in c.split("_")) for c in os.environ["CELLS"].split(",")] if os.environ.get("CELLS") else draft_join.stale(taken) if edges else cells()
    code = CELL_CODE
    lists = {"edges": [e["line"] for e in d["edges"]], "drawn": [g for _, g in d["drawn"]], "soft": [g for _, g in d["soft"]], "lakes": [g for g, *_ in d["lakes"]], "houses": [shapely.Point(x, z) for x, z, _ in d["houses"]], "decks": [Polygon(b["o"]) for b in d["decks"]]}
    trees = {k: STRtree(v) for k, v in lists.items()}
    has_up = {n for e in d["edges"] if e["up"] for n in (e["a"], e["b"])}
    folder = DRAFT / "cells"
    folder.mkdir(parents=True, exist_ok=True)

    def jobs():
        for x, z in wanted:
            square = box(x - 60, z - 60, x + CELL + 60, z + CELL + 60)
            here = {k: [d[k][i] for i in sorted(t.query(square, predicate="intersects"))] for k, t in trees.items()}
            sea = d["sea"].intersection(square)
            keep = ("id", "a", "b", "line", "w", "c", "k", "up", "down", "xy", "y")
            here["edges"] = [{k: e[k] for k in keep} for e in here["edges"]]
            here["sea"], here["ends"] = sea, sorted({n for e in here["edges"] for n in (e["a"], e["b"])} & has_up)
            own = dict.fromkeys(draft_join.beside(taken, x, z), 1)
            raw = pickle.dumps((here, own), 5)
            key = hashlib.sha256(code.encode() + raw).hexdigest()
            f = folder / f"{x}_{z}.key"
            if f.exists() and f.read_text() == key and (folder / f"{x}_{z}.pkl").exists() and not os.environ.get("ALL"):
                draft_join.note(x, z, own)
                continue
            here["ends"] = set(here["ends"])
            yield (x, z, here, own), (key, own)
    done = blocks = size = 0
    peaks = 0.0
    with ProcessPoolExecutor(int(os.environ.get("CREW", 4)), mp_context=get_context("spawn"), max_tasks_per_child=5) as pool:
        it, running = jobs(), {}
        for _ in range(5):
            if (q := next(it, None)):
                running[pool.submit(cell, q[0])] = q[1]
        while running:
            f = next(as_completed(running))
            key, own = running.pop(f)
            x, z, out, peak = f.result()
            (folder / f"{x}_{z}.pkl").write_bytes(pickle.dumps(out, 5))
            (folder / f"{x}_{z}.key").write_text(key)
            draft_join.note(x, z, own)
            done, blocks, size, peaks = done + 1, blocks + len(out), size + sum(len(b) for b, _ in out.values()), max(peaks, peak)
            if done % 10 == 0:
                say("cells", done, "blocks", blocks, "kB each", round(size / max(blocks, 1) / 1000, 1), f"a worker's peak {peaks:.1f} GB")
            if (q := next(it, None)):
                running[pool.submit(cell, q[0])] = q[1]
    say("cells made", done, "blocks", blocks, "kB each", round(size / max(blocks, 1) / 1000, 1), f"a worker's peak {peaks:.1f} GB")


if __name__ == "__main__":
    main()
