"""Download the open data the map is built from into tools/map/cache. Existing files are kept.

    uv run tools/map/fetch.py

Sources: City of Helsinki (CC BY 4.0), OpenStreetMap contributors (ODbL).
"""
# /// script
# requires-python = ">=3.11"
# ///
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from area import BBOX, CACHE, OSM_BBOX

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
    body = urllib.request.urlopen(req, timeout=300).read()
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
jobs.append((CACHE / "osm.json", "https://overpass-api.de/api/interpreter",
             urllib.parse.urlencode({"data": OSM}).encode()))
with ThreadPoolExecutor(4) as pool:
    for line in pool.map(get, jobs):
        print(line)
