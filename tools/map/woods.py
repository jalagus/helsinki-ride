"""Where trees and bushes stand, how high they are and what kind.

Crowns seen from the air by laser (HSY 2024) say where there is canopy and how high; the city's tree register names the
planted trees; the city's survey of habitats and the national forest inventory say what grows in the woods.
Trunks are guesses that fill the measured crowns: tallest first, closer together in closed stands than in the open.
"""
import json
import math

import numpy as np
import shapely
import tifffile
from pyproj import Transformer
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.geometry import shape

from area import CACHE, E0, FOREST_GRID, HALF, HOME, N0
from hand import given

ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS, KERB, YARD_ASPHALT, REED, WOOD, PAINT, RUBBER = range(1, 18)
WATER, SOLID = 255, 128
FINE = 2  # canopy cells per metre
SIDE = 2 * HALF * FINE
KINDS = ["pine", "spruce", "birch", "alder", "leaf"]
CONIFERS, LEAFY = (0, 1), (2, 4)
# Crown radius by height for trees in a closed stand and for those that stand alone.
STAND = np.array([0.165, 0.140, 0.155, 0.160, 0.200])
ALONE = np.array([0.235, 0.17, 0.20, 0.19, 0.30])
GENERA = {"Pinus": "pine", "Picea": "spruce", "Abies": "spruce", "Larix": "spruce", **dict.fromkeys(("Tsuga", "Pseudotsuga", "Thuja", "Taxus", "Juniperus", "Chamaecyparis"), "spruce"), "Betula": "birch", "Alnus": "alder"}
SIZE = {"0 - 10 cm": 5, "10 - 20 cm": 8, "20 - 30 cm": 11, "30 - 50 cm": 14, "50 - 70 cm": 17, "70 cm -": 20}
SMALL = ("Malus", "Sorbus", "Prunus", "Crataegus")
# Height classes of the canopy: file, lowest, highest.
CLASSES = [("2_10m", 2.4, 9.8), ("10_15m", 10, 15), ("15_20m", 15, 20), ("yli20m", 20, 25)]
# Kinds of tree by surveyed habitat, in the order of KINDS: wet alder woods, fresh broadleaved shore woods, other herb-rich woods, rock.
HABITATS = [(("R06.07", "S07.01", "tervaleppälehdot"), (.03, .01, .12, .76, .08)), (("R06.08", "M01.02.06"), (.05, .04, .16, .52, .23)),
            (("M01.02",), (.10, .08, .22, .22, .38)), (("M03.04",), (.10, 0, .15, .05, .70))]


def local(g):
    return shapely.transform(shape(g), lambda c: np.column_stack([c[:, 0] - E0, N0 - c[:, 1]]))


def cells(p, per=FINE):
    """Slices and mask of the cells whose middle lies in a polygon."""
    n = 2 * HALF * per
    x0, z0, x1, z1 = p.bounds
    i0, j0 = max(0, int((x0 + HALF) * per)), max(0, int((z0 + HALF) * per))
    i1, j1 = min(n, int((x1 + HALF) * per) + 1), min(n, int((z1 + HALF) * per) + 1)
    if i0 >= i1 or j0 >= j1:
        return None
    x, z = np.meshgrid((np.arange(i0, i1) + 0.5) / per - HALF, (np.arange(j0, j1) + 0.5) / per - HALF)
    shapely.prepare(p)
    return (slice(j0, j1), slice(i0, i1)), shapely.contains_xy(p, x, z)


def canopy():
    """Height of the canopy in metres on a grid of half a metre, 0 where there is none."""
    tall = np.zeros((SIDE, SIDE), np.float32)
    for name, low, high in CLASSES:
        for f in json.loads((CACHE / "woods" / f"canopy_{name}.json").read_text())["features"]:
            for p in shapely.get_parts(local(f["geometry"])):
                hit = cells(p)
                if hit:
                    # Laser points fall on all of a crown, so the tree tops are a little higher than their mean.
                    at, mask = hit
                    tall[at][mask] = min(high, max(low, (f["properties"]["korkeus_ka_m"] or low) * 1.1))
    # Woods beyond the city's border, where nothing was measured: outlines from the photo, as groups of uneven height with gaps between them.
    rng = np.random.default_rng(23)
    for outline, height in given("WOODS"):
        hit = cells(shapely.Polygon(outline))
        if hit:
            at, mask = hit
            lump, hole = (ndimage.gaussian_filter(rng.standard_normal(mask.shape), s * FINE, mode="wrap") * 2 * s * FINE * math.sqrt(math.pi) for s in (4, 1.6))
            tall[at] = np.where(mask & (hole > -1.0) & (tall[at] == 0), np.clip(height * (1 + 0.22 * lump), 3, 24), tall[at])
    return tall


def inventory(x, z):
    """Shares by kind from the national forest inventory at the given points, and whether it knows them."""
    e, n = Transformer.from_crs(3879, 3067, always_xy=True).transform(np.asarray(x) + E0, N0 - np.asarray(z))
    grid = np.stack([tifffile.imread(CACHE / "woods" / f"{k}.tif").astype(float) for k in ("manty", "kuusi", "koivu", "muulp")])
    known = (grid[0] < 255) & (grid.sum(0) > 20)
    far, near = ndimage.distance_transform_edt(~known, return_indices=True)
    i, j = np.clip(((e - FOREST_GRID[0]) / 16).astype(int), 0, grid.shape[2] - 1), np.clip(((FOREST_GRID[3] - n) / 16).astype(int), 0, grid.shape[1] - 1)
    v = grid[:, near[0][j, i], near[1][j, i]].T
    return v / v.sum(1, keepdims=True), np.clip(1.5 - far[j, i] / 3, 0, 1)


def waves(rng, size):
    """Smooth noise of unit spread for every square metre, `size` metres from hill to hill."""
    n = int(2 * HALF / size) + 3
    k = np.linspace(0, n - 1.001, 2 * HALF)
    out = ndimage.map_coordinates(rng.standard_normal((n, n)), np.array(np.meshgrid(k, k, indexing="ij")), order=1, output=np.float32)
    return out / out.std()


class Stand:
    """Trees so far, found again by place."""
    CELL = 6.0

    def __init__(self):
        self.grid, self.all = {}, []

    def add(self, x, z, kind, h, r):
        self.grid.setdefault((int(x // self.CELL), int(z // self.CELL)), []).append((x, z, r))
        self.all.append((x, z, kind, h, r))

    def free(self, x, z, r, close, least=0.9):
        """Is there room here, if crowns may overlap down to `close` of the sum of their radii?"""
        i, j = int(x // self.CELL), int(z // self.CELL)
        for a in range(i - 2, i + 3):
            for b in range(j - 2, j + 3):
                for u, v, s in self.grid.get((a, b), ()):
                    d = max(least, close * (r + s))
                    if (u - x) ** 2 + (v - z) ** 2 < d * d:
                        return False
        return True


def shade(cover, x, z, r):
    """Mark what a crown covers."""
    i0, i1 = max(0, int((x - r + HALF) * FINE)), min(SIDE, int((x + r + HALF) * FINE) + 1)
    j0, j1 = max(0, int((z - r + HALF) * FINE)), min(SIDE, int((z + r + HALF) * FINE) + 1)
    u, v = (np.arange(i0, i1) + 0.5) / FINE - HALF - x, (np.arange(j0, j1) + 0.5) / FINE - HALF - z
    cover[j0:j1, i0:i1] |= u[None] ** 2 + v[:, None] ** 2 < r * r


def groves(within):
    """Outlines in an area of the places where crowns close over the ground, and of the ground at the foot of every tree or clump."""
    wide = within.buffer(12, quad_segs=2)
    shapely.prepare(wide)
    found = [local(f["geometry"]) for name, *_ in CLASSES for f in json.loads((CACHE / "woods" / f"canopy_{name}.json").read_text())["features"]]
    crowns = shapely.union_all([g.buffer(0) for g in found if wide.intersects(g)])
    few = crowns.buffer(1, quad_segs=3).buffer(-3, quad_segs=3).buffer(1.2, quad_segs=3).simplify(0.2)
    return crowns.buffer(2, quad_segs=3).buffer(-6, quad_segs=3).buffer(4.5, quad_segs=3).simplify(0.4), few


def away(on):
    """For each cell the distance to the nearest that is not `on`, in cells: scipy's own answer takes twelve times the room."""
    j, i = ndimage.distance_transform_edt(on, return_distances=False, return_indices=True)
    out = np.empty(on.shape, np.float32)
    at = np.arange(on.shape[1])
    for k in range(0, len(out), 256):
        out[k:k + 256] = np.hypot(j[k:k + 256] - np.arange(k, min(k + 256, len(out)))[:, None], i[k:k + 256] - at)
    return out


def grow(register, surface, heights, grid, hard, buildings, points, say=print, photo=None):
    """All trees and bushes as x, z, kind, height, crown radius. `surface` holds the class of every square metre."""
    rng = np.random.default_rng(11)
    tall = canopy()
    pick = lambda a, x, z, per=FINE: a[np.clip(((np.asarray(z) + HALF) * per).astype(int), 0, a.shape[0] - 1), np.clip(((np.asarray(x) + HALF) * per).astype(int), 0, a.shape[1] - 1)]

    # Where a trunk may stand.
    wide = lambda a: a.repeat(FINE, 0).repeat(FINE, 1)
    kind_of = np.where(surface < SOLID, surface, 0)
    bad = np.zeros((SIDE, SIDE), bool)
    for g, off in ((hard, 1.1), (buildings, 1.6)):
        for p in shapely.get_parts(g):
            hit = cells(p.buffer(off, quad_segs=2))
            if hit:
                bad[hit[0]] |= hit[1]
    for p in points:
        hit = cells(p.buffer(1.0))
        if hit:
            bad[hit[0]] |= hit[1]
    bad |= wide((surface >= SOLID) | np.isin(kind_of, [ROAD, PATH, COBBLE, PAVER, SAND, KERB, WOOD, PAINT, RUBBER, REED]))
    house = away(~wide((surface >= SOLID) & (surface < WATER))) / FINE
    shore = away(wide(surface != WATER)) / FINE
    share = ndimage.uniform_filter((tall > 0).astype(np.float32), 15 * FINE)
    edge = away(tall > 0) / FINE
    ground = lambda x, z: ndimage.map_coordinates(heights, [(np.asarray(z) + HALF) / grid, (np.asarray(x) + HALF) / grid], order=1, mode="nearest")
    say("canopy m2", round(float((tall > 0).sum()) / FINE ** 2))

    habitat = np.full((2 * HALF, 2 * HALF), -1, np.int8)
    for f in json.loads((CACHE / "woods" / "uhanalaiset.json").read_text())["features"]:
        text = f"{f['properties']['lt_koodi']} {f['properties']['luontotyyppi']}"
        for k, (codes, _) in enumerate(HABITATS):
            if any(c in text for c in codes):
                for p in shapely.get_parts(local(f["geometry"])):
                    hit = cells(p, 1)
                    if hit:
                        habitat[hit[0]][hit[1]] = k
                break
    loose, groups = waves(rng, 14), [waves(rng, 17) for _ in KINDS]

    def shares(x, z):
        """How likely each kind is at each point."""
        found, known = inventory(x, z)
        s, h, t, y, wet = pick(kind_of, x, z, 1), pick(habitat, x, z, 1), pick(tall, x, z), ground(x, z), pick(shore, x, z)
        rocky = pick(ndimage.uniform_filter((kind_of == ROCK).astype(np.float32), 9), x, z, 1)
        # Of the broadleaved trees that are not birch, alders stand low and near the water, and others elsewhere.
        low = np.clip(1.25 - y / 6, 0, 1) * np.clip(1.3 - wet / 130, 0.1, 1)
        wild = np.column_stack([found[:, 0], found[:, 1], found[:, 2], found[:, 3] * low, found[:, 3] * (1 - low)])
        plain = np.array([.36, .08, .24, .06, .26])
        out = plain + (wild - plain) * known[:, None]
        yard = ~np.isin(s, [FOREST, ROCK, MEADOW])
        out[yard] = 0.35 * out[yard] + 0.65 * np.array([.24, .07, .25, .02, .42])
        for k, (_, mix) in enumerate(HABITATS):
            out[h == k] = 0.25 * out[h == k] + 0.75 * np.array(mix)
        # Pine and some birch on bare rock, alder with its feet in the shore, few conifers in the smallest class.
        r = np.clip(rocky * 1.8, 0, 1)[:, None]
        out = out * (1 - 0.8 * r) + 0.8 * r * np.array([.72, .02, .18, .02, .06])
        w = (np.clip(1.5 - wet / 9, 0, 1) * np.clip(2.2 - y, 0, 1))[:, None]
        out = out * (1 - 0.75 * w) + 0.75 * w * np.array([.04, 0, .14, .74, .08])
        out[(t < 10) & (rocky < 0.2)] *= [.35, .8, 1, 1, 1.3]
        out[:, 1] *= 0.55  # the inventory counts volume, and a spruce has much of it for its crown
        return out / out.sum(1, keepdims=True)

    def kinds(x, z):
        """One kind for each point: neighbours tend to be alike."""
        luck = -np.log(-np.log(rng.uniform(1e-9, 1 - 1e-9, (len(x), len(KINDS)))))
        near = np.column_stack([pick(g, x, z, 1) for g in groups])
        return np.argmax(np.log(shares(x, z) + 1e-4) + 0.55 * luck + 1.0 * near, axis=1)

    stand, cover = Stand(), np.zeros((SIDE, SIDE), bool)
    for p, g in register:
        if not (abs(g.x) < HALF and abs(g.y) < HALF):
            continue
        genus = (p.get("suku") or "").capitalize()
        kind = GENERA.get(genus, "leaf")
        h = SIZE.get(p.get("kokoluokka"), 9) * rng.uniform(0.9, 1.1)
        seen = float(pick(tall, g.x, g.y))
        if seen and genus not in SMALL:
            h = min(max(h, seen * 0.8), seen * 1.08)  # measured from the air
        elif not seen and not HOME and not p.get("kokoluokka"):
            h = rng.uniform(3.0, 4.2)  # nobody has its size and nothing that high was there: planted since
        elif genus in SMALL:
            h = min(h, 7)
        k = KINDS.index(kind)
        c = float(pick(share, g.x, g.y))
        r = h * (ALONE[k] + (STAND[k] - ALONE[k]) * min(1, max(0, (c - 0.35) / 0.5))) * rng.uniform(0.9, 1.1)
        stand.add(g.x, g.y, kind, h, r)
        shade(cover, g.x, g.y, r)
    planted = len(stand.all)
    # Canopy among planted trees that are all of one kind is theirs: no pines in an avenue of lindens.
    named = cKDTree([t[:2] for t in stand.all]) if planted >= 4 else None
    number = np.array([KINDS.index(t[2]) for t in stand.all])

    def among(x, z, k):
        if named is None or not len(x):
            return k
        d, i = named.query(np.column_stack([x, z]), k=4)
        own = number[np.minimum(i, planted - 1)]
        return np.where((d[:, 3] < 18) & (own == own[:, :1]).all(1), own[:, 0], k)

    luck, turned = np.random.default_rng(12), [0, 0]
    disc = np.array([(a, b) for a in np.arange(-2, 2.1, 0.5) for b in np.arange(-2, 2.1, 0.5) if a * a + b * b < 4.1])

    def evergreen(x, z, k):
        """Outside the woods the photo tells conifers from the rest: it is taken before leaves come out, so what is green then is a pine or a spruce."""
        if photo is None or not len(x):
            return k
        open_, k = np.flatnonzero(~np.isin(pick(kind_of, x, z, 1), [FOREST, ROCK])), k.copy()
        for at in np.array_split(open_, len(open_) // 20000 + 1):
            c = photo(x[at][:, None] + disc[:, 0], z[at][:, None] + disc[:, 1])
            # Of trees in the city's register, nine in ten conifers lie above 0.024 and nine in ten others below 0.020.
            green = np.percentile(c[..., 1] - c[..., 0], 65, axis=1)
            fir, u = np.isin(k[at], CONIFERS), luck.random(len(at))
            for on, kinds_, share_, n in ((~fir & (green > 0.030), CONIFERS, 0.6, 0), (fir & (green < 0.020), LEAFY, 0.35, 1)):
                k[at[on]] = np.where(u[on] < share_, *kinds_)
                turned[n] += int(on.sum())
        return k

    # From the air: the tallest and those in the middle of their crowns first, then what fits between them.
    for turn, (step, least, close, size) in enumerate(((1.5, 1.2, 0.84, 1.0), (1.2, 1.2, 0.76, 0.85), (1.0, 1.1, 0.70, 0.72))):
        room = (tall > 0) & ~cover
        gap = away(room) / FINE
        n = int(2 * HALF / step)
        i, j = np.meshgrid(np.arange(n), np.arange(n))
        x, z = ((k.ravel() + rng.uniform(0, 1, n * n)) * step - HALF for k in (i, j))
        ok = (pick(gap, x, z) > (0.7 if turn else 0.2)) & ~pick(bad, x, z)
        x, z = x[ok], z[ok]
        k, t, c = among(x, z, evergreen(x, z, kinds(x, z))), pick(tall, x, z), pick(share, x, z)
        h = t * rng.uniform(0.90, 1.08, len(x)) * (1 - 0.10 * turn * rng.uniform(0, 1, len(x)))
        full = ALONE[k] + (STAND[k] - ALONE[k]) * np.clip((c - 0.35) / 0.5, 0, 1)
        r = np.minimum((h * full + 0.85) * rng.uniform(0.82, 1.2, len(x)) * size, np.minimum(pick(edge, x, z) + 1.1, pick(house, x, z) + 0.7))
        ok = r > np.maximum(least, 0.055 * h)
        x, z, k, h, r, t = (a[ok] for a in (x, z, k, h, r, t))
        loose_ = close * (1 + 0.13 * np.clip(pick(loose, x, z, 1), -1.6, 1.6))
        order = np.argsort(-(np.digitize(t, [10, 15, 20]) * 3 + np.minimum(pick(gap, x, z), r) / np.maximum(r, 1) * 2.2 + rng.uniform(0, 1.6, len(x))))
        for m in order:
            if stand.free(x[m], z[m], r[m], loose_[m]):
                stand.add(float(x[m]), float(z[m]), KINDS[k[m]], float(h[m]), float(r[m]))
                shade(cover, x[m], z[m], r[m])
    say("trees by register", planted, "by canopy", len(stand.all) - planted, "canopy covered", round(float((cover & (tall > 0)).sum() / (tall > 0).sum()), 3), "beyond it", round(float((cover & (tall == 0)).sum() / (tall > 0).sum()), 3))
    trees = [[x, z, k, h, r] for x, z, k, h, r in stand.all]

    # Under and between them: young trees where some light falls, shrubs by how rich the soil is, wood that has died.
    woods = np.isin(kind_of, [FOREST, ROCK, MEADOW])
    woods = wide(woods) & ~bad & (ndimage.uniform_filter((tall > 0).astype(np.float32), 9 * FINE) > 0.12)
    n = int(2 * HALF / 2)
    i, j = np.meshgrid(np.arange(n), np.arange(n))
    x, z = ((k.ravel() + rng.uniform(0, 1, n * n)) * 2 - HALF for k in (i, j))
    ok = pick(woods, x, z)
    x, z = x[ok], z[ok]
    mix, s, y = shares(x, z), pick(kind_of, x, z, 1), ground(x, z)
    rich = np.clip(mix[:, 3] * 1.1 + mix[:, 4] * 0.9 + mix[:, 2] * 0.45 + mix[:, 1] * 0.3, 0, 1) * np.where(s == ROCK, 0.12, np.where(s == MEADOW, 0.5, 1))
    light = 1 - pick(ndimage.uniform_filter((tall > 12).astype(np.float32), 9 * FINE), x, z)
    clump = np.exp(0.9 * np.clip(pick(waves(rng, 9), x, z, 1), -2, 2) - 0.4)
    dice = rng.uniform(0, 1, len(x)) / 4 * 1e4  # per hectare
    bush, young, log, snag = (640 * rich ** 1.3 + 14) * clump, (70 + 190 * light) * np.where(s == ROCK, 0.35, 0.8) * clump, 4 + 26 * rich, np.full(len(x), 3.0)
    k = kinds(x, z)
    count = dict.fromkeys(("bush", "young", "log", "snag"), 0)
    clear = np.asarray(pick(away(~bad) / FINE, x, z))
    for m in rng.permutation(len(x)):
        d, a, b = dice[m], float(x[m]), float(z[m])
        if d < bush[m]:
            h = float(rng.uniform(0.8, 1.6) + rng.uniform(0, 1.4) ** 2 * rich[m] * 0.8)
            if clear[m] > h * 0.32 and stand.free(a, b, 0.5 * h, 0.6):
                stand.add(a, b, "bush", h, 0.35 * h)
                trees.append([a, b, "bush", h, 0.46 * h])
                count["bush"] += 1
        elif d < bush[m] + young[m]:
            h = float(1.3 + 4.2 * rng.uniform() ** 1.7)
            kind = KINDS[k[m]] if light[m] > 0.35 or KINDS[k[m]] not in ("pine", "alder") else ("spruce", "leaf")[int(rich[m] > 0.4 or rng.uniform() < 0.7)]
            r = h * float(rng.uniform(0.17, 0.25))
            if stand.free(a, b, r, 0.35, 1.0):
                stand.add(a, b, kind, h, 0.6 * r)
                trees.append([a, b, kind, h, r])
                count["young"] += 1
        elif d < bush[m] + young[m] + log[m]:
            h = float(rng.uniform(3, 8))
            if clear[m] > h / 2 + 0.6 and s[m] == FOREST:
                trees.append([a, b, "log", h, 0])
                count["log"] += 1
        elif d < bush[m] + young[m] + log[m] + snag[m] and stand.free(a, b, 0.8, 0.5, 1.4):
            stand.add(a, b, "snag", 5, 0.4)
            trees.append([a, b, "snag", float(rng.uniform(3, 9)), 0])
            count["snag"] += 1
    say("told by the photo: conifers", turned[0], "broadleaved", turned[1])
    say("undergrowth", count)
    return trees
