"""Download the open data the map is built from into tools/map/cache. Existing files are kept, but what was asked for is
remembered (requests.json): if the question has changed since, as when an area is moved or made larger, nothing is fetched until the old files are gone.

    uv run tools/map/fetch.py --again     # fetch those anew

    uv run tools/map/fetch.py

Sources: City of Helsinki (CC BY 4.0), OpenStreetMap contributors (ODbL), and facts about
facades from the Helsinki City Museum's survey of Lauttasaari. For the woods: tree crowns by height from the
Helsinki region canopy cover dataset 2024 (HSY, CC BY 4.0), habitats from the city's nature information system
(City of Helsinki, CC BY 4.0) and volumes by kind of tree from the multi-source national forest inventory 2023
(Natural Resources Institute Finland, Luke, CC BY 4.0).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj", "pillow"]
# ///
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from importlib import import_module
from threading import Lock

import facades
import far
import plots
from area import BBOX, CACHE, FOREST_GRID, HERE, HOME, E0, N0, OSM_BBOX

GEO = "https://kartta.hel.fi/ws/geoserver/avoindata"
LAYERS = [
    "Rakennukset_alue_rekisteritiedot", "Puurekisteri_piste", "YLRE_Katu_ja_viherosat_kaikki_alue",
    "YLRE_Katuosat_piste", "YLRE_Viherosat_piste", "Merialue_kantakartasta",
]
OSM = f"""[out:json][timeout:180][bbox:{OSM_BBOX}];
(way["highway"];way["building"];relation["building"];way["building:part"];way["natural"];relation["natural"];
way["landuse"];way["leisure"];relation["leisure"];way["man_made"];way["railway"];node["name"];node["highway"];
way["barrier"];way["bridge"];way["area:highway"];);
out geom;"""


NOTES = CACHE / "requests.json"
asked = json.loads(NOTES.read_text()) if NOTES.exists() else {}
noting = Lock()


def key(path):
    return str(path.relative_to(CACHE)) if path.is_relative_to(CACHE) else path.name


def question(job):
    return job[1] + ("?" + urllib.parse.unquote_plus(job[2].decode()) if job[2] else "")


def broken(path, body):
    """What is wrong with an answer, if anything: servers send errors, and halves of lists, as if all were well."""
    if path.suffix == ".json":
        try:
            d = json.loads(body)
        except ValueError:
            return f"no JSON but {body[:200]!r}"
        if "remark" in d:
            return f"the server gave up: {d['remark']}"
        if "elements" in d and not d["elements"]:
            return "an empty map"
        if isinstance(d.get("numberMatched"), int) and "features" in d and len(d["features"]) < d["numberMatched"]:
            return f"{len(d['features'])} of {d['numberMatched']} features"
    if path.suffix == ".tif" and body[:2] not in (b"II", b"MM") or path.suffix == ".png" and body[:4] != b"\x89PNG":
        return f"no picture but {body[:200]!r}"
    if path.suffix == ".xml":
        head = body[:2000].decode("utf8", "replace")
        if "Exception" in head or body[-200:].rstrip()[-1:] != b">":
            return f"no list but {head[:200]!r}"
        n = [int(m[1]) for k in ("numberMatched", "numberReturned") if (m := re.search(k + r'="(\d+)"', head))]
        if len(n) == 2 and n[1] < n[0]:
            return f"{n[1]} of {n[0]} features"
    return None


def get(job):
    path, url, data = job
    if path.exists():
        return f"kept {path.name}" + ("" if path.parent == facades.DIR or key(path) in asked else ": nobody noted what was asked for it")
    path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "helsinki-map-build/1.0", "Accept": "*/*"})
    for wait in (5, 20, 60, None):  # the servers are busy at times
        try:
            body = urllib.request.urlopen(req, timeout=300).read()
            break
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503, 504) or wait is None:
                if path.parent != facades.DIR:  # there most have no page
                    print("not to be had:", path.name, e.code, url)
                raise
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if wait is None:
                raise
            time.sleep(wait)
    if fault := broken(path, body):
        raise SystemExit(f"{path.name}: {fault}. Nothing is kept of it; try again. Asked: {url}")
    part = path.with_name(path.name + ".part")
    part.write_bytes(body)
    part.replace(path)
    if path.parent != facades.DIR:
        with noting:
            asked[key(path)] = question(job)
            NOTES.write_text(json.dumps(asked, indent=1, sort_keys=True))
    return f"got  {path.name} {len(body) // 1024} kB"


e0, n0, e1, n1 = BBOX
SURVEY = 25_487_000, 6_655_000, 25_516_000, 6_690_000  # what Helsinki's elevation model covers: beyond it the server answers with an error. build.py takes the national model there
jobs = [(
    CACHE / f"{name}.json",
    f"{GEO}/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:3879"
    f"&typeNames=avoindata:{name}&bbox={e0},{n0},{e1},{n1},EPSG:3879", None) for name in LAYERS]
jobs += [(
    CACHE / "dem" / f"{e}_{n}.tif",
    f"{GEO}/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=avoindata__Korkeusmalli_2021_1m"
    f"&format=image/tiff&subset=E({e},{e + 800})&subset=N({n},{n + 800})", None)
    for e in range(e0, e1, 800) for n in range(n0, n1, 800) if e + 800 > SURVEY[0] and e < SURVEY[2] and n + 800 > SURVEY[1] and n < SURVEY[3]]
# Pictures to check the heights against by eye: shaded relief of the 2017 laser survey, and the base map's contours, walls and cliffs.
CHECKS = {} if not HOME else {"taka": (-1050, 0, -650, 600), "lansi": (-1500, 0, -950, 650), "sarki": (-430, 1050, 170, 1450)}  # x0, z0, x1, z1 in the game
jobs += [(
    CACHE / "check" / f"{layer}_{place}.png",
    f"{GEO}/wms?service=WMS&version=1.3.0&request=GetMap&layers=avoindata:{layer}&styles=&format=image/png&crs=EPSG:3879"
    f"&bbox={N0 - z1},{E0 + x0},{N0 - z0},{E0 + x1}&width={(x1 - x0) * 3}&height={(z1 - z0) * 3}", None)
    for layer in ("Kantakartan_maastotiedot", "Vinovalovarjoste_2017_MDHS_05m") for place, (x0, z0, x1, z1) in CHECKS.items()]
jobs.append((CACHE / "osm.json", "https://overpass-api.de/api/interpreter",
             urllib.parse.urlencode({"data": OSM}).encode()))
# Places to leave a bicycle (racks.py).
jobs.append((CACHE / "bikes.json", "https://overpass-api.de/api/interpreter",
             urllib.parse.urlencode({"data": f'[out:json][timeout:60][bbox:{OSM_BBOX}];nwr["amenity"="bicycle_parking"];out geom;'}).encode()))
# Where trees stand and how high they are, what grows in the habitats that have been surveyed, and m3/ha by kind on a 16 m grid.
WFS = "service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:3879"
jobs += [(CACHE / "woods" / f"canopy_{c}.json", f"https://kartta.hsy.fi/geoserver/wfs?{WFS}&typeNames=asuminen_ja_maankaytto:latvuspeitto_puusto_{c}_2024"
          f"&bbox={e0},{n0},{e1},{n1},EPSG:3879", None) for c in ("2_10m", "10_15m", "15_20m", "yli20m")]
jobs += [(CACHE / "woods" / f"{c}.json", f"{GEO}/wfs?{WFS}&typeNames=avoindata:LTJ_avoin_luontotyypit_{c}&bbox={e0},{n0},{e1},{n1},EPSG:3879", None)
         for c in ("uhanalaiset", "elinvoimaiset")]
jobs += [(CACHE / "woods" / f"{c}.tif", "https://kartta.luke.fi/geoserver/MVMI/ows?service=WCS&version=2.0.1&request=GetCoverage"
          f"&coverageId=MVMI__{c}_1923&format=image/tiff&subset=E({FOREST_GRID[0]},{FOREST_GRID[2]})&subset=N({FOREST_GRID[1]},{FOREST_GRID[3]})", None)  # EPSG:3067
         for c in ("manty", "kuusi", "koivu", "muulp")]
jobs += far.JOBS
if not HOME:  # Lauttasaari was made without them: fetch these and build again to give its villas hedges and gates too
    jobs += plots.JOBS
for source in HERE.sources:
    jobs += import_module(source).jobs()
other = [j for j in jobs if j[0].exists() and asked.get(key(j[0]), question(j)) != question(j)]
if other and "--again" not in sys.argv:
    raise SystemExit("These files answer another question than the one asked now, for example about another square:\n  " + "\n  ".join(str(j[0]) for j in other) + "\nRun this again with --again to fetch them anew.")
for j in other:
    j[0].unlink()
with ThreadPoolExecutor(4) as pool:
    for line in pool.map(get, jobs):
        print(line)
    if not HOME:
        for line in pool.map(get, plots.beyond()):
            print(line)


def page(name):
    """One building's page in the survey; most properties have none."""
    try:
        return get((facades.DIR / f"{name}.htm", f"{facades.URL}{name}.htm", None))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    finally:
        time.sleep(0.05)


register = json.loads((CACHE / "Rakennukset_alue_rekisteritiedot.json").read_text())["features"]
plots = Counter(f["properties"]["c_kiinteistotunnus"] or "" for f in register)
names = [f"{k.replace('-', '')}{n:03d}" for k, c in plots.items() if HOME and k[4:7] in ("031", "414") for n in range(1, min(c, 4) + 2)]
with ThreadPoolExecutor(4) as pool:
    print("survey pages:", sum(1 for line in pool.map(page, names) if line))
