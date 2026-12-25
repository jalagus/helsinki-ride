"""Download the open data the map is built from into tools/map/cache. Existing files are kept.

    uv run tools/map/fetch.py

Sources: City of Helsinki (CC BY 4.0), OpenStreetMap contributors (ODbL), and facts about
facades from the Helsinki City Museum's survey of Lauttasaari. For the woods: tree crowns by height from the
Helsinki region canopy cover dataset 2024 (HSY, CC BY 4.0), habitats from the city's nature information system
(City of Helsinki, CC BY 4.0) and volumes by kind of tree from the multi-source national forest inventory 2023
(Natural Resources Institute Finland, Luke, CC BY 4.0).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1"]
# ///
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import facades
import far
import plots
from area import BBOX, CACHE, FOREST_GRID, HOME, E0, N0, OSM_BBOX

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


def get(job):
    path, url, data = job
    if path.exists():
        return f"kept {path.name}"
    path.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "helsinki-map-build/1.0", "Accept": "*/*"})
    for wait in (5, 20, 60, None):  # the servers are busy at times
        try:
            body = urllib.request.urlopen(req, timeout=300).read()
            break
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503, 504) or wait is None:
                raise
            time.sleep(wait)
    path.write_bytes(body)
    return f"got  {path.name} {len(body) // 1024} kB"


e0, n0, e1, n1 = BBOX
jobs = [(
    CACHE / f"{name}.json",
    f"{GEO}/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:3879"
    f"&typeNames=avoindata:{name}&bbox={e0},{n0},{e1},{n1},EPSG:3879", None) for name in LAYERS]
jobs += [(
    CACHE / "dem" / f"{e}_{n}.tif",
    f"{GEO}/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=avoindata__Korkeusmalli_2021_1m"
    f"&format=image/tiff&subset=E({e},{e + 800})&subset=N({n},{n + 800})", None)
    for e in range(e0, e1, 800) for n in range(n0, n1, 800)]
# Pictures to check the heights against by eye: shaded relief of the 2017 laser survey, and the base map's contours, walls and cliffs.
CHECKS = {} if not HOME else {"taka": (-1050, 0, -650, 600), "lansi": (-1500, 0, -950, 650), "sarki": (-430, 1050, 170, 1450)}  # x0, z0, x1, z1 in the game
jobs += [(
    CACHE / "check" / f"{layer}_{place}.png",
    f"{GEO}/wms?service=WMS&version=1.3.0&request=GetMap&layers=avoindata:{layer}&styles=&format=image/png&crs=EPSG:3879"
    f"&bbox={N0 - z1},{E0 + x0},{N0 - z0},{E0 + x1}&width={(x1 - x0) * 3}&height={(z1 - z0) * 3}", None)
    for layer in ("Kantakartan_maastotiedot", "Vinovalovarjoste_2017_MDHS_05m") for place, (x0, z0, x1, z1) in CHECKS.items()]
jobs.append((CACHE / "osm.json", "https://overpass-api.de/api/interpreter",
             urllib.parse.urlencode({"data": OSM}).encode()))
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
with ThreadPoolExecutor(4) as pool:
    for line in pool.map(get, jobs):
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
