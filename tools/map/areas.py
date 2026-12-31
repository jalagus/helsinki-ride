"""The list of areas and how complete each is: measures what can be measured and writes docs/areas.md.

    uv run tools/map/areas.py              # measure public/world (WORLD_IN=folder for another), write docs/areas.md (or AREAS_OUT)
    uv run tools/map/areas.py --collect    # outlines, residents and the next squares again from the open data, into areas.json; what is written there by hand stays

Run heights.py on the same world first: its report is read here.

areas.json is where people write: `issues` (what is known to be wrong or missing, with where that is written down) and `claim` (the highest level somebody has looked at it for).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "shapely>=2.1", "scipy", "pyproj", "tifffile", "imagecodecs"]
# ///
import gzip
import json
import os
import re
import struct
import sys
import time
import unicodedata
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box

HERE = Path(__file__).resolve().parent
LIST = HERE / "areas.json"
E0, N0 = 25_493_300, 6_671_600
AGENT = {"User-Agent": "helsinki-map-build/1.0"}
# The square of the draft (docs/espoo.md), and what one can ride to in Helsinki. Beyond it Espoo is open sea with small islands.
REACH = box(-24600, -23400, 5400, 6600)
DISTRICTS = "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName=GIS:Kaupunginosat"
PARTS = "https://kartta.hel.fi/ws/geoserver/avoindata/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:3879&typeNames=avoindata:Piirijako_osaalue"
PEOPLE = "https://kartta.hsy.fi/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:3879&typeNames=asuminen_ja_maankaytto:Vaestotietoruudukko_2025&bbox=25468000,6660000,25500000,6696000,EPSG:3879"
SOURCES = {"outlines": "City of Espoo, kaupunginosat (CC BY 4.0); City of Helsinki, osa-alueet (CC BY 4.0). Kauniainen is what Espoo's districts leave free in their middle.",
           "residents": "HSY, Väestötietoruudukko 2025 (CC BY 4.0): squares of 250 m, each shared among the districts it lies in by its area. Squares with fewer than five people are not in it, so thinly settled districts have some more."}


def slug(name):
    return unicodedata.normalize("NFKD", name.lower()).encode("ascii", "ignore").decode().replace(" ", "-")


def ask(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=180) as r:
        return r.read()


def ring_of(e):
    """Corners of a ring of GML in the world's metres; an arc is as good as its three points here."""
    out = []
    for c in e.iter():
        if c.tag.endswith("}pos") or c.tag.endswith("}posList"):
            v = np.array(c.text.split(), float)
            v = v.reshape(-1, int(c.get("srsDimension", 2)) if c.tag.endswith("List") else len(v))
            out += [(p[0] - E0, N0 - p[1]) for p in v]
    return out


def districts():
    """Espoo's districts: number, name, shape."""
    for f in ET.fromstring(ask(DISTRICTS)).iter():
        if not f.tag.endswith("}Kaupunginosat"):
            continue
        t = {c.tag.rsplit("}", 1)[-1]: c.text for c in f}
        parts = []
        for p in f.iter():
            if p.tag.rsplit("}", 1)[-1] in ("Polygon", "PolygonPatch"):
                rings = {"exterior": [], "interior": []}
                for r in p:
                    if (k := r.tag.rsplit("}", 1)[-1]) in rings:
                        rings[k].append(ring_of(r))
                parts.append(Polygon(rings["exterior"][0], rings["interior"]).buffer(0))
        yield int(t["KAUPUNGINOSANNUMERO"]), re.sub(r" \w", lambda m: m[0].lower(), t["KAUPUNGINOSANNIMI_FI"].title()), shapely.union_all(parts)


def collect():
    old = {a["id"]: a for a in json.loads(LIST.read_text())["areas"]} if LIST.exists() else {}
    found = [(n, name, "Espoo", g) for n, name, g in districts()]
    whole = shapely.union_all([shapely.set_precision(g, 0.5) for *_, g in found]).buffer(2).buffer(-2)
    hole = max((Polygon(r) for p in shapely.get_parts(whole) for r in p.interiors), key=lambda p: p.area)
    found.append((235, "Kauniainen", "Kauniainen", hole))
    # Helsinki: what the finished sheets show a good part of.
    import heights
    shown = heights.World(heights.WORLD).land()
    turned = lambda f: shapely.transform(shapely.from_geojson(json.dumps(f["geometry"])), lambda p: np.column_stack([p[:, 0] - E0, N0 - p[:, 1]])).buffer(0)
    for f in json.loads(ask(PARTS))["features"]:
        g = turned(f)
        part = g.intersection(shown).area
        if part > 0.15 * g.area or part > 3e5:
            found.append((int(f["properties"]["tunnus"]), f["properties"]["nimi_fi"], "Helsinki", g))
    shapes = shapely.coverage_simplify([shapely.intersection(shapely.set_precision(g, 0.5), REACH) for *_, g in found], 12)
    squares = [(turned(f), f["properties"]["asukkaita"]) for f in json.loads(ask(PEOPLE))["features"]]
    middles = np.array([[*g.centroid.coords[0], n] for g, n in squares])
    tree = shapely.STRtree([s for s, _ in squares])
    out = []
    for (n, name, town, whole_), g in zip(found, shapes):
        people = sum(squares[k][1] * squares[k][0].intersection(whole_).area / squares[k][0].area for k in tree.query(whole_, predicate="intersects"))
        key = slug(name)
        rings = [[[[round(x), round(z)] for x, z in r.coords] for r in (p.exterior, *p.interiors)] for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 2000]
        was = old.get(key, {})
        out.append({"id": key, "name": name, "town": town, "number": n, "residents": round(people, -2 if people >= 1000 else -1), "claim": was.get("claim", 1), "issues": was.get("issues", []), "outline": rings})
    save(out, propose(middles, shown, out))
    print(len(out), "areas,", {t: sum(a["residents"] for a in out if a["town"] == t) for t in ("Espoo", "Kauniainen", "Helsinki")}, "residents")


def propose(people, shown, found):
    """An order for the main living areas: always the square of 3.2 km that brings most people on finished ground, among those that lie against ground that is finished by then. Middles on 400 m, so that squares can share a seam."""
    done, out = shown, []
    left = people.copy()
    left[shapely.contains_xy(shown, *people[:, :2].T), 2] = 0
    inside = shapely.union_all([shapely.union_all([Polygon(r[0], r[1:]).buffer(0) for r in a["outline"]]) for a in found if a["town"] != "Helsinki"])
    half, x, z = 1600, *(np.arange(a, b, 400) for a, b in ((-22000, -2000), (-20000, 3200)))
    for _ in range(10):
        best = None
        for u in x:
            for v in z:
                here = (np.abs(left[:, 0] - u) < half) & (np.abs(left[:, 1] - v) < half)
                n = left[here, 2].sum()
                if best and n <= best[0]:
                    continue
                square = box(u - half, v - half, u + half, v + half)
                # A seam needs ground that both squares have: a few hundred metres deep and at least a kilometre long.
                if square.intersection(done).area > 3e5 and square.buffer(-200).intersection(done).area > 1e5 and square.intersection(inside).area > 0.6 * square.area:
                    best = n, int(u), int(v), square
        n, u, v, square = best
        names = sorted(((square.intersection(shapely.union_all([Polygon(r[0], r[1:]).buffer(0) for r in a["outline"]])).area, a) for a in found if a["town"] != "Helsinki"), key=lambda q: -q[1]["residents"] * q[0] / max(1, sum(Polygon(r[0], r[1:]).area for r in q[1]["outline"])))
        out.append({"near": [a["name"] for area, a in names if area > 4e5][:4], "e": E0 + u, "n": N0 - v, "half": half, "residents": int(round(float(n), -2))})
        left[(np.abs(left[:, 0] - u) < half) & (np.abs(left[:, 1] - v) < half), 2] = 0
        done = done.union(square)
    return out


def save(found, squares):
    dump = lambda v: json.dumps(v, ensure_ascii=False)
    rows = []
    for a in found:
        head = ", ".join(f"{dump(k)}: {dump(int(v) if isinstance(v, float) else v)}" for k, v in a.items() if k not in ("issues", "outline"))
        issues = "[" + ",".join(f"\n      {dump(i)}" for i in a["issues"]) + ("\n    ]" if a["issues"] else "]")
        rows.append(f'  {{{head},\n    "issues": {issues},\n    "outline": {json.dumps(a["outline"], separators=(",", ":"))}}}')
    LIST.write_text(f'{{"sources": {json.dumps(SOURCES, ensure_ascii=False, indent=2)},\n"squares": [\n' + ",\n".join("  " + dump(q) for q in squares) + '\n],\n"areas": [\n' + ",\n".join(rows) + "\n]}\n")


# ---- measuring ---------------------------------------------------------------------
LEVELS = ["nothing", "draft", "heights and roads checked", "finished sheet", "corrected by hand", "inspected"]
DRAFT = "espoo"
STEP = 10  # metres between the places where one looks what is there


def things(world):
    """Houses, mapped doors and places open to the public of all blocks: x, z in the world's metres."""
    from concurrent.futures import ThreadPoolExecutor

    def one(job):
        k, x, z = job
        s = world.sheets[k]
        raw = gzip.decompress((world.folder / "blocks" / f"{s['area']}_{x}_{z}.bin.gz").read_bytes())
        h = json.loads(raw[4:4 + struct.unpack("<I", raw[:4])[0]])
        ox, oz = s["at"]
        houses = [Polygon(np.array(b["p"], float)[:, :2] + [ox, oz]) for b in h.get("buildings", []) if len(b["p"]) > 2]
        return houses, [(d[0] + ox, d[1] + oz) for d in h.get("doors", [])], [(d[0] + ox, d[1] + oz) for d in h.get("venues", [])]
    with ThreadPoolExecutor(8) as pool:
        parts = list(pool.map(one, [(k, x, z) for k, s in enumerate(world.sheets) for x, z in s["blocks"]]))
    return [q for p in parts for q in p[0]], np.array([q for p in parts for q in p[1]]).reshape(-1, 2), np.array([q for p in parts for q in p[2]]).reshape(-1, 2)


def reported():
    """Spots reported in the game that nobody has closed, in the world's metres."""
    text = (HERE.parents[1] / "src/world/crossings.ts").read_text()
    off = {k: (float(x), float(z)) for k, x, z in re.findall(r"(\w+): \[(-?\d+), (-?\d+)\]", re.search(r"OFFSET.*?= \{(.*?)\};", text, re.DOTALL)[1])}
    out = []
    for p in sorted((HERE.parents[1] / "reports").glob("*.json")):
        r = json.loads(p.read_text())
        if not r.get("outcome"):
            dx, dz = off.get(r.get("area"), (0, 0))
            out.append((r["x"] - dx, r["z"] - dz))
    return np.array(out).reshape(-1, 2)


def measure():
    import heights
    found, w = json.loads(LIST.read_text()), heights.World(heights.WORLD)
    report = json.loads(heights.REPORT.read_text()) if heights.REPORT.exists() else {"stamp": None, "areas": []}
    if report["stamp"] != w.head.get("stamp"):
        raise SystemExit(f"{heights.REPORT} is about another world ({report['stamp']}) than {heights.WORLD} ({w.head.get('stamp')}): run heights.py on this one first.")
    checked = {r["id"]: r for r in report["areas"]}
    houses, doors, venues = things(w)
    size = np.array([h.area for h in houses])
    mid = np.array([h.centroid.coords[0] for h in houses]).reshape(-1, 2)
    tree = shapely.STRtree(houses)
    entered = np.zeros(len(houses), bool)
    if len(doors):
        entered[tree.query(shapely.points(doors), predicate="dwithin", distance=2)[1]] = True
    open_ = reported()
    out = []
    for a in found["areas"]:
        o = heights.outline(a)
        shapely.prepare(o)
        x0, z0, x1, z1 = o.bounds
        x, z = (g.ravel() for g in np.meshgrid(np.arange(x0, x1, STEP) + STEP / 2, np.arange(z0, z1, STEP) + STEP / 2))
        q = shapely.contains_xy(o, x, z)
        x, z = x[q], z[q]
        _, kind = w.ground(x, z)
        owner, sea = w.owner(x, z), kind == 255
        # Where nothing is there yet the national model says what is land: the sea lies at some 0.2 m in it.
        land = ~sea
        if sea.any():
            y = heights.national(x[sea], z[sea])
            land[np.flatnonzero(sea)[np.nan_to_num(y) > 0.6]] = True
        # Lakes are in no block's way: what is water in a block that exists is no missing land.
        has = np.zeros(len(x), bool)
        for k, s in enumerate(w.sheets):
            m = np.flatnonzero(owner == k)
            corners = np.floor((np.column_stack([x[m], z[m]]) - s["at"]) / 200).astype(int) * 200
            known, back = np.unique(corners, axis=0, return_inverse=True)
            has[m] = np.array([tuple(c) in w.has[k] for c in known.tolist()], bool)[back.ravel()] if len(m) else False
        land &= ~(has & sea)
        many = max(1, land.sum())
        final = np.array([s["area"] != DRAFT for s in w.sheets] + [False])[owner]
        there, finished = (land & has).sum() / many, (land & has & final).sum() / many
        h = shapely.contains_xy(o, *mid.T) if len(mid) else np.zeros(0, bool)
        n = lambda p: int(shapely.contains_xy(o, *p.T).sum()) if len(p) else 0
        r = checked.get(a["id"])
        fails = r["fails"] if r else []
        judged = sum(r.get(k) is not None for k, *_ in heights.LIMITS) if r else 0
        passed = r is not None and not fails
        level = 0 if there < 0.5 else 1 if not passed else 2 if finished < 0.9 else min(5, max(3, a["claim"]))
        reports = n(open_)
        part = {"there": 10 * there, "heights": 30 * there * (1 - len(fails) / judged) if judged else 0, "finished": 40 * finished, "hand": 15 * finished if a["claim"] >= 4 else 0, "seen": 5 * finished if a["claim"] >= 5 else 0}
        full = max(0, min(100, sum(part.values()) - min(10, len(a["issues"]) + reports)))
        out.append({**a, "land": many * STEP * STEP / 1e6, "there": there, "finished": finished, "heights": r, "fails": fails, "level": level, "reports": reports, "percent": full,
                    "houses": int((h & (size > 40)).sum()), "entered": int((h & entered).sum()), "venues": n(venues)})
    return found, report, out


WHY = {"way_mid": "ways off the city's heights as a whole", "way_90": "one in ten points of ways off by more than 0.3 m", "way_far": "too many ways off by over 0.5 m", "ground_90": "ground uneven against measured heights", "ground_far": "too much ground off by over 0.5 m",
       "agree_90": "ways off every survey", "false_steep": "steep where the ground is not", "jolts": "sudden changes of slope", "steps": "steps where ways meet", "wet": "ways in the water", "low": "too little room below bridges", "ends": "bridge ends off the ground"}


def pc(v):
    return f"{v:.0f} %"


def row(a):
    r = a["heights"]
    off = "–"
    if r:
        k = "way" if r["reference"] == "city" else "model"
        if r[k + "_mid"] is not None:
            off = f"{r[k + '_mid']:.2f} / {r[k + '_90']:.2f} m / {r[k + '_far']:.1f} %" + ("" if k == "way" else " (national model only)")
    miss = []
    if a["there"] < 0.5:
        miss.append("not in the world" if a["there"] < 0.02 else "most of it not in the world")
    elif a["there"] < 0.97:
        miss.append(f"{100 - 100 * a['there']:.0f} % of the land")
    miss += [WHY[k] for k in a["fails"]]
    if a["there"] >= 0.5 and a["finished"] < 0.9:
        miss.append("finished sheet" if a["finished"] < 0.02 else f"finished sheet for {100 - 100 * a['finished']:.0f} %")
    if a["finished"] >= 0.9:
        miss += ["correcting by hand"] if a["claim"] < 4 else ["inspection"] if a["claim"] == 4 else []
    if n := len(a["issues"]):
        miss.append(f"{n} open issue" + "s" * (n > 1))
    if n := a["reports"]:
        miss.append(f"{n} open report" + "s" * (n > 1))
    return f"| {a['name']} | {spaced(a['residents'])} | {a['level']} {LEVELS[a['level']]} | {pc(a['percent'])} | {(r['km'] if r else 0):.0f} km | {pc(100 * a['there'])} | {pc(100 * a['finished'])} | {spaced(a['houses'])} ({spaced(a['entered'])}) | {off} | {'; '.join(miss) or 'nothing known'} |"


def spaced(n):
    return f"{n:,}".replace(",", " ")


def table(found, report, out):
    lines = ["# Areas and how complete they are", "",
             f"Written by `tools/map/areas.py` on {time.strftime('%d %B %Y').lstrip('0')} from the world of stamp `{report['stamp']}` and the check of heights of {report['made']}. Do not edit it: outlines, residents, open issues and what has been looked at are in `tools/map/areas.json`.", "",
             "First comes what is worth most: residents times what is still missing.", "",
             "## Levels", "",
             "| Level | Is | Given when |", "| --- | --- | --- |",
             "| 0 | nothing | less than half of the land is in the world |", "| 1 | draft | roads, ground and crude houses are there |", "| 2 | heights and roads checked | `tools/map/heights.py` finds nothing over its limits |",
             "| 3 | finished sheet | and 90 % of the land comes from a sheet of `build.py` |", "| 4 | corrected by hand | and somebody has worked on landmarks, entrances and yards (`claim` in areas.json) |", "| 5 | inspected | and somebody has gone through it and knows nothing wrong |", "",
             "An area whose heights fail stays at 1 however pretty it is. A level counts for the whole district: one that is finished in part only is judged as a draft, and the column `finished` says how much of it is done.", "",
             "## Percentage", "",
             "The sum of: 10 × share of the land that is in the world, 30 × that share × share of the limits of `heights.py` it keeps, 40 × share of the land on finished sheets, 15 × that share if corrected by hand, 5 × that share if inspected; less 1 for every open issue and every open report from the game, 10 at most.", "",
             ]
    head = ["| Area | Residents | Level | Done | Ways | In the world | Finished | Houses (with a mapped door) | Ways off the measured height: half / 9 in 10 / over 0.5 m | Missing |", "| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |"]
    order = sorted(out, key=lambda a: -a["residents"] * (100 - a["percent"]))
    for title, here in (("Espoo and Kauniainen", True), ("Helsinki, as far as finished sheets reach into it", False)):
        lines += [f"## {title}", "", *head, *(row(a) for a in order if (a["town"] != "Helsinki") == here), ""]
    lines += ["## Open issues", ""]
    for a in out:
        lines += [f"- **{a['name']}**: {i}" for i in a["issues"]]
    lines += ["", "Known everywhere (docs/modelling-an-area.md, \"Known limits\"): playgrounds are furnished by type and not as they are; ways through houses are open only where something shows how high they are.", "",
              "## Next squares for `build.py`", "",
              "Each is the square of 3.2 km that brings most people onto finished ground, among those that lie against ground finished by then, so that a rider always comes on. A proposal, worked out from where people live: look at the border of each in the aerial photo before building, move it by 50 m steps where it would cut houses, and give `place.py` the middle.", "",
              "| | Around | Middle E, N (ETRS-GK25) | Latitude, longitude for `place.py` | Half | More residents on finished ground |", "| ---: | --- | --- | --- | ---: | ---: |"]
    from pyproj import Transformer
    turn = Transformer.from_crs(3879, 4326, always_xy=True).transform
    for k, q in enumerate(found["squares"], 1):
        lon, lat = turn(q["e"], q["n"])
        lines.append(f"| {k} | {', '.join(q['near'])} | {q['e']}, {q['n']} | {lat:.5f} {lon:.5f} | {q['half']} | {spaced(q['residents'])} |")
    lines += ["", "## Sources", "", *(f"- {k.capitalize()}: {v}" for k, v in found["sources"].items()), "- Heights: see `tools/map/heights.py`.", ""]
    # A trial on another world must not take the place of the list for the one that is played.
    Path(os.environ.get("AREAS_OUT") or HERE.parents[1] / "docs" / "areas.md").write_text("\n".join(lines))
    for a in sorted(out, key=lambda a: -a["percent"])[:20]:
        print(f"{a['name']:20} level {a['level']}  {a['percent']:.0f} %  finished {100 * a['finished']:.0f} %  {', '.join(a['fails'])}")
    print({n: sum(a["level"] == n for a in out) for n in range(6)}, "areas by level")


if __name__ == "__main__":
    collect() if "--collect" in sys.argv else table(*measure())
