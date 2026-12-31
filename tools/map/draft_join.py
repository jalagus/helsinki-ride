"""Puts the draft of Espoo round the finished sheets, for merge.py: which ground is whose, its blocks cut at their edge, and its ways tied to theirs."""
import gzip
import heapq
import json
import os
import pickle
import re
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring, unary_union

from draft_area import AT, CELL, HALF, NAME, TILE, WORK

DRAFT = WORK / "draft"
PAD = 24  # metres round a block near the edge whose heights are kept


def known(at):
    """The part of each finished sheet that was made with care, in the world's metres: against the draft only this counts. From plane.ts; sheets that have not been built are not in `at`."""
    text = (Path(__file__).resolve().parents[2] / "src/world/plane.ts").read_text()
    text = re.search(r"KNOWN[^=]*= \{(.*?)\n\};", text, re.DOTALL)[1]
    return {k: box(*(float(v) + at[k][i % 2] for i, v in enumerate(q))) for k, *q in re.findall(r"(\w+): \[(-?\d+), (-?\d+), (-?\d+), (-?\d+)\]", text) if k in at}


# ---- which cells must be made anew when finished sheets come or grow ---------------------------
def beside(taken, x, z):
    """The blocks of a cell that lie at finished ground (in the draft's metres): of these the cell keeps more than the file."""
    return [(bx, bz) for bx in range(x, x + CELL, TILE) for bz in range(z, z + CELL, TILE) if shapely.dwithin(taken, box(bx, bz, bx + TILE, bz + TILE), 30)]


def note(x, z, own):
    (DRAFT / "cells" / f"{x}_{z}.near").write_text(json.dumps(sorted(own)))


def stale(taken):
    """Cells for which other blocks lie at finished ground than when they were made."""
    shapely.prepare(taken)
    out = []
    for f in sorted((DRAFT / "cells").glob("*.pkl")):
        x, z = map(int, f.stem.split("_"))
        near = f.with_suffix(".near")
        if not near.exists() or [tuple(k) for k in json.loads(near.read_text())] != sorted(beside(taken, x, z)):
            out.append((x, z))
    return out


def fresh(at, say=print):
    """Has those cells made anew, by draft.py in an environment of its own."""
    taken = shapely.transform(unary_union([*known(at).values()]), lambda c: c - np.array(AT))
    if not (cells := stale(taken)):
        return
    say("draft: the finished sheets have changed, so cells to make anew", len(cells))
    store = DRAFT / "store"
    env = {**os.environ, **({"MAP_STORE": store.read_text()} if not os.environ.get("MAP_STORE") and store.exists() and store.read_text() else {})}
    subprocess.run(["uv", "run", "-q", str(Path(__file__).with_name("draft.py")), "--edges"], check=True, env=env)


class City:
    """The draft as merge.py sees it."""
    def __init__(self, at, say=print):
        d = pickle.loads((DRAFT / "city.pkl").read_bytes())
        self.at, self.half, self.name = AT, HALF, NAME
        self.edges, self.decks, self.lakes, self.land, self.places = d["edges"], d["decks"], d["lakes"], d["land"], d["places"]
        self.files, self.near = {}, {}
        for f in sorted((DRAFT / "cells").glob("*.pkl")):
            for k, (packed, more) in pickle.loads(f.read_bytes()).items():
                self.files[k] = packed
                if more:
                    self.near[k] = more
        self.taken = unary_union([*known(at).values()])
        x, z = np.array(sorted(self.files)).T
        self.region = unary_union(shapely.box(x + AT[0], z + AT[1], x + AT[0] + TILE, z + AT[1] + TILE)).difference(self.taken)
        self.square = self.region
        self.high = {k: (m[4], shapely.covers(self.region, box(k[0] + AT[0] - PAD, k[1] + AT[1] - PAD, k[0] + AT[0] + TILE + PAD, k[1] + AT[1] + TILE + PAD))) for k, m in self.near.items()}
        say("draft: blocks", len(self.files), "of them at the edge of finished sheets", len(self.near), "square km", round(self.region.area / 1e6, 1))

    def leave(self, own):
        """What is left of the finished sheets' ground: beyond their known part the draft has it, where it has a block."""
        return {k: g.difference(self.region) for k, g in own.items()}

    def light(self):
        """Only what the processes need that work out heights."""
        c = object.__new__(City)
        c.at, c.square, c.high = self.at, self.square, {k: h for k, (h, _) in self.high.items()}
        return c

    def window(self, x0, z0, wide):
        """Heights of every metre from a place in the world's metres, and where they are known: only near the edge of finished sheets."""
        x0, z0 = int(round(x0 - self.at[0])), int(round(z0 - self.at[1]))
        out, on = np.zeros((wide, wide), np.float32), np.zeros((wide, wide), bool)
        for bx in range((x0 - PAD) // TILE * TILE, x0 + wide + PAD, TILE):
            for bz in range((z0 - PAD) // TILE * TILE, z0 + wide + PAD, TILE):
                h = self.high.get((bx, bz))
                if h is None:
                    continue
                i, j = bx - PAD - x0, bz - PAD - z0
                p, q, r, s = max(0, j), max(0, i), min(wide, j + len(h)), min(wide, i + len(h))
                if r > p and s > q:
                    new = ~on[p:r, q:s]
                    out[p:r, q:s] = np.where(new, h[p - j:r - j, q - i:s - i], out[p:r, q:s])
                    on[p:r, q:s] = True
        return out, on

    # ---- blocks ----------------------------------------------------------------
    def cut(self, heights_of, coarse, clip, group, oriented, write_block):
        """The files of the blocks that touch a finished sheet: their ground ends where that begins, and flows into it."""
        S, G, K = TILE, 4, TILE // 4
        made = {}
        for (x, z), (things, g, beside, tris, _) in sorted(self.near.items()):
            wx, wz = x + self.at[0], z + self.at[1]
            square = box(wx, wz, wx + S, wz + S)
            part = self.region.intersection(square)
            if part.area < 1:
                del self.files[x, z]
                continue
            grid, _, r, _, _, cuts, _, far = g
            px, pz = np.meshgrid(wx + np.arange(S) + 0.5, wz + np.arange(S) + 0.5)
            grid = np.where(shapely.contains_xy(part, px, pz), grid, 255).astype(np.uint8) if part.area < S * S - 1e-6 else grid
            high = heights_of(wx, wz)
            nodes = np.round((high[::G, ::G] + 5) * 500).clip(0, 65535).astype("<u2")
            base = coarse(nodes / 500 - 5)
            off, rough = high - base, r.copy()
            for a in range(G + 1):  # what flows into the sheet next door bends more than the ground did
                for b in range(G + 1):
                    rough |= (np.abs(off[a:a + S - G + 1:G, b:b + S - G + 1:G]) > 0.12) & shapely.dwithin(self.taken, shapely.box(px[::G, ::G] - .5, pz[::G, ::G] - .5, px[::G, ::G] + 3.5, pz[::G, ::G] + 3.5), 8)
            rows, blob = [], bytearray()
            for cls in sorted(tris):
                t = tris[cls] + np.array(self.at)
                t = t if part.area > S * S - 1e-6 else clip(t, part)
                t = oriented(t) if len(t) else t
                if len(t):
                    rows.append(group(cls, 0, t, wx, wz, blob))
            keep = lambda u, v: shapely.intersects_xy(self.region, u + self.at[0], v + self.at[1])
            on = dict(things)
            if "trees" in on:
                on["trees"] = [t for t in on["trees"] if keep(t[0], t[1])]
            if "buildings" in on:
                on["buildings"] = [b for b in on["buildings"] if keep(sum(p[0] for p in b["p"]) / len(b["p"]), sum(p[1] for p in b["p"]) / len(b["p"])) and not Polygon(b["p"]).buffer(0).intersects(shapely.transform(self.taken, lambda c: c - np.array(self.at)))]
            made[x, z] = ({k: v for k, v in on.items() if v or k == "loose"}, (grid, nodes, rough, off, base, cuts, (rows, bytes(blob)), far), beside)
        for (x, z), (things, g, beside) in made.items():
            beside = beside.copy()
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    q = made.get((x + i * S, z + j * S))
                    if q:
                        a, b = slice(max(0, 1 + i * K), min(K + 2, 1 + i * K + K)), slice(max(0, 1 + j * K), min(K + 2, 1 + j * K + K))
                        beside[b, a] = ~q[1][2][b.start - 1 - j * K:b.stop - 1 - j * K, a.start - 1 - i * K:a.stop - 1 - i * K]
            self.files[x, z] = gzip.compress(write_block(things, g, beside), 9, mtime=0)

    # ---- ways ------------------------------------------------------------------
    def join(self, nodes, ways, bridges, n, say=print):
        """Adds the draft's ways and bridges to the network of the finished sheets, `n` being its number among the sheets. A way that crosses into a finished sheet is followed there until it meets one of that sheet's."""
        shapely.prepare(self.region)
        shift = np.array(self.at)
        r2 = lambda p: [round(float(p[0]), 2), round(float(p[1]), 2)]
        # Bridges: those of the finished sheets stay, and the draft's twins of them go.
        old = [Polygon(b[2].exterior if b[2].geom_type == "Polygon" else b[2].convex_hull) for b in bridges]
        tree, number = STRtree(old), {}
        for k, b in enumerate(self.decks):
            o = Polygon(np.array(b["o"]) + shift).buffer(0)
            twin = next((int(i) for i in tree.query(o, predicate="intersects") if old[i].intersection(o).area > 0.3 * min(o.area, old[i].area)), None)
            if twin is not None:
                # One bridge on both: whole from whoever has more of it. The ways of both run over that.
                number[k] = twin
                if self.region.contains(o.centroid) and o.area > old[twin].area and old[twin].difference(o.buffer(1)).area < 0.1 * old[twin].area:
                    bridges[twin] = n, {**b, "p": self.heights_from(b["p"], bridges[twin][1]["p"], np.array(places_of(bridges[twin])))}, o
            elif self.region.intersects(o):  # one that lies on finished ground altogether is not there: that ground has its own
                number[k] = len(bridges)
                bridges.append((n, b, o))
        for kind in ("edges", "drives"):
            there = [LineString(e["p"]) for e in ways[kind]]
            tree = STRtree(there)
            splits, know = defaultdict(list), {}

            def node(key, p):
                if key not in know:
                    know[key] = len(nodes)
                    nodes.append(r2(p))
                return know[key]
            keep, inner, links = [], defaultdict(list), []
            mine = [e for e in self.edges if e["k"] != "rail" and bool(e["only"]) == (kind == "drives")]
            lines = shapely.transform(np.array([e["line"] for e in mine], dtype=object), lambda c: c + shift)
            whole, some = shapely.covers(self.region, lines), shapely.intersects(self.region, lines)
            starts = []
            for m, (e, l) in enumerate(zip(mine, lines)):
                if whole[m]:
                    keep.append((e, ("n", e["a"]), ("n", e["b"]), l))
                    continue
                cuts = [0.0, l.length]
                if some[m]:
                    cuts += [l.project(Point(p)) for p in shapely.get_coordinates(l.intersection(self.region.boundary))]
                cuts = [c for i, c in enumerate(sorted(cuts)) if i == 0 or c - sorted(cuts)[i - 1] > 0.05]
                for u, v in zip(cuts, cuts[1:]):
                    q = substring(l, u, v)
                    a, b = ("n", e["a"]) if u < 0.05 else ("c", m, round(u, 1)), ("n", e["b"]) if v > l.length - 0.05 else ("c", m, round(v, 1))
                    if self.region.covers(q.interpolate(0.5, normalized=True)):
                        keep.append((e, a, b, q))
                    elif not e["down"] and (not e["up"] or e.get("over") or e.get("d") in number):  # nor does a way lead there under or over what that sheet does not know
                        k = len(links)
                        links.append((e, a, b, q))
                        inner[a].append((k, True))
                        inner[b].append((k, False))
                        if a[0] == "c":
                            starts.append((a, q.coords[0]))
                        if b[0] == "c":
                            starts.append((b, q.coords[-1]))
            # Follow each way that was cut into the finished sheet, the shortest way first, until it lies on one of that sheet's ways.
            used, tied, lost, along = set(), {}, [], 0.0

            def meets(l, up):
                """Where a line first lies on a finished way that is open at this height."""
                steps = np.arange(0, l.length + 1, 1.0).clip(max=l.length)
                p = shapely.line_interpolate_point(l, steps if up else l.length - steps)
                hit = tree.query(p, predicate="dwithin", distance=1.8)
                if not len(hit[0]):
                    return None
                first = hit[0].min()
                return float(steps[first]), min((int(j) for i, j in zip(*hit) if i == first), key=lambda j: there[j].distance(p[first])), p[first]
            for c, at in starts:
                near = [int(j) for j in tree.query(Point(at), predicate="dwithin", distance=3.5)]
                if near:
                    j = min(near, key=lambda j: there[j].distance(Point(at)))
                    tied[c] = j, Point(at)
                    continue
                best, heap, back, end = {c: 0.0}, [(0.0, str(c), c)], {}, None
                while heap and end is None:
                    d, _, v = heapq.heappop(heap)
                    if d > best[v] or d > 700:
                        continue
                    for k, up in inner[v]:
                        e, a, b, l = links[k]
                        m = meets(l, up)
                        if m and (v[0] == "c" or m[0] > 0):
                            end = v, k, up, m
                            break
                        w = b if up else a
                        if d + l.length < best.get(w, 1e9):
                            best[w] = d + l.length
                            back[w] = v, k
                            heapq.heappush(heap, (best[w], str(w), w))
                if end is None:
                    lost.append((mine[c[1]]["k"], [round(q) for q in at]))
                    continue
                v, k, up, (s, j, p) = end
                e, a, b, l = links[k]
                if ("part", k) not in used:
                    used.add(("part", k))
                    q = substring(l, 0, s) if up else substring(l, l.length - s, l.length)
                    t = ("t", k)
                    if q.length > 0.05:
                        keep.append((e, v, t, q) if up else (e, t, v, q))
                        tied[t] = j, p
                        along += q.length
                    else:
                        tied[v] = j, p
                while v != c:
                    v, k = back[v]
                    if k not in used:
                        used.add(k)
                        keep.append(links[k])
                        along += links[k][3].length
            # Where ways are tied to the middle of a finished one, that gets a junction.
            for key, (j, p) in sorted(tied.items(), key=lambda q: str(q[0])):
                e, l = ways[kind][j], there[j]
                s = l.project(p)
                ends = [(abs(s - at), e[v]) for at, v in ((0, "a"), (l.length, "b")) if abs(s - at) < 4]
                if ends:
                    know[key] = min(ends)[1]
                else:
                    splits[j].append((s, key))
            for j, l in splits.items():
                e, start, a = ways[kind][j], 0.0, ways[kind][j]["a"]
                made, line = [], there[j]
                for s, key in sorted(l, key=lambda q: q[0]):
                    if made and s - start < 1:
                        know[key] = a
                        continue
                    p = [r2(c) for c in substring(line, start, s).coords]
                    m = node(key, p[-1])
                    p[-1] = list(nodes[m])
                    made.append({**{k: v for k, v in e.items() if k != "l"}, "a": a, "b": m, "p": p, **lanes_of(e, start / line.length, s / line.length)})
                    a, start = m, s
                p = [r2(c) for c in substring(line, start, line.length).coords]
                made.append({**{k: v for k, v in e.items() if k != "l"}, "a": a, "b": e["b"], "p": [list(nodes[a]), *p[1:]], **lanes_of(e, start / line.length, 1)})
                ways[kind][j] = made[0]
                ways[kind] += made[1:]
            count = len(ways[kind])
            for e, a, b, l in keep:
                c = shapely.get_coordinates(l)
                i, j = node(a, c[0]), node(b, c[-1])
                p = [r2(q) for q in c]
                p[0], p[-1] = (list(nodes[i]), list(nodes[j])) if len(p) > 1 else (p[0], p[-1])
                p = [q for m, q in enumerate(p) if m == 0 or q != p[m - 1]]
                if len(p) < 2:
                    if i == j:
                        continue
                    p = [list(nodes[i]), list(nodes[j])]
                ways[kind].append({"a": i, "b": j, "p": p, "k": e["k"], "w": e["w"], **({"n": e["n"]} if e["n"] else {}), **({"d": number[e["d"]]} if "d" in e and e["d"] in number else {}), **({"o": 1} if e["o"] else {}), **({"c": 1} if e["both"] else {}), **({"x": 1} if e["x"] else {})})
            say("draft:", kind, len(ways[kind]) - count, "tied to finished ones", len(tied), "metres laid into finished sheets", round(along), "not tied", len(lost), lost[:12])
        # The game counts bridges sheet by sheet, and some have changed hands.
        order = sorted(range(len(bridges)), key=lambda i: bridges[i][0])
        new = {k: i for i, k in enumerate(order)}
        bridges[:] = [bridges[k] for k in order]
        for l in ways.values():
            for e in l:
                if "d" in e:
                    e["d"] = new[e["d"]]
        self.main_net(nodes, ways, say)

    def heights_from(self, p, other, at):
        """The line of a bridge with the heights another sheet has for its part of it, and from there back to its own over 30 m."""
        o = np.array([q[:3] for q in other], float)
        o[:, :2] += at - np.array(self.at)
        p = np.array(p, float)
        if (p[-1, :2] - p[0, :2]) @ (o[-1, :2] - o[0, :2]) < 0:
            o = o[::-1]
        l, own = LineString(o[:, :2]), LineString(p[:, :2])
        s, first, last = np.array([own.project(Point(q)) for q in p[:, :2]]), own.project(Point(o[0, :2])), own.project(Point(o[-1, :2]))
        heights = lambda v: np.interp(v, s, p[:, 2])
        out = []
        for q, v in zip(p, s):
            for end, far in ((0, first - v), (-1, v - last)):
                if far > 0.3 and l.distance(Point(q[:2])) > 0.3:
                    out.append((v, [q[0], q[1], q[2] + (o[end, 2] - heights(first if end == 0 else last)) * max(0, 1 - far / 30)]))
        out += [(first + (last - first) * k / len(o), q.tolist()) for k, q in enumerate(o)]
        return [[round(v, 2) for v in q] for _, q in sorted(out, key=lambda q: q[0])]

    def main_net(self, nodes, ways, say):
        """What nobody can reach is no part of the network: the rider must never start on an island of path. Then the nodes that are left out go."""
        n, (a, b) = len(nodes), np.array([(e["a"], e["b"]) for e in ways["edges"]]).T
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        _, of = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), directed=False)
        long = np.array([LineString(e["p"]).length for e in ways["edges"]])
        size = np.bincount(of[a], long, of.max() + 1)
        main = int(size.argmax())
        keep = of[a] == main
        apart = sorted(((round(float(size[g])), nodes[int(np.flatnonzero(of == g)[0])]) for g in np.unique(of[a[~keep]])), key=lambda q: -q[0])
        self.apart = apart
        say("draft: km in the network", round(long[keep].sum() / 1000), "not connected with it", round(long[~keep].sum() / 1000, 1), "in", len(apart), "pieces", apart[:10])
        ways["edges"] = [e for e, k in zip(ways["edges"], keep) if k]
        used = sorted({e[k] for l in ways.values() for e in l for k in "ab"})
        new = {k: i for i, k in enumerate(used)}
        for l in ways.values():
            for e in l:
                e["a"], e["b"] = new[e["a"]], new[e["b"]]
        nodes[:] = [nodes[k] for k in used]

    def ground(self):
        """Its land for the outlines of the shore: carried on beyond its blocks, so that no shore is drawn where only the map ends."""
        return shapely.transform(self.land, lambda c: c + np.array(self.at)).intersection(self.region.buffer(600).union(self.region)).difference(self.taken)

    def ponds(self):
        ring = lambda r: np.round(np.array(r.coords)[:-1], 2).tolist()
        out = []
        for g, y, name in self.lakes:
            if not self.region.intersects(shapely.transform(g, lambda c: c + np.array(self.at))):
                continue
            g = max(shapely.get_parts(g.buffer(0.5, join_style="mitre").simplify(0.4)), key=lambda p: p.area)
            out.append({"o": ring(g.exterior), **({"i": [ring(r) for r in g.interiors]} if g.interiors else {}), "y": y, "k": "pond", **({"n": name} if name else {})})
        return out


def places_of(bridge):
    """Where the metres of the sheet a bridge of the network comes from begin."""
    from merge import places
    at = places()[0]
    return list(at.values())[bridge[0]]


def lanes_of(e, a, b):
    from merge import lanes
    return {"l": lanes(e["l"], a, b)} if "l" in e else {}
