"""Downloads what the draft of Espoo is made from (draft.py). Files that are there are kept.

    MAP_STORE=/folder/for/big/files uv run tools/map/draft_fetch.py

Sources: OpenStreetMap contributors (ODbL), through Overpass in squares of 4 km; the national elevation model (National Land Survey, CC BY 4.0, copy at CSC); land cover and tree crowns by height
(HSY 2024, CC BY 4.0), as pictures with a point every 2 m; the register of buildings and the outlines of water (City of Espoo, CC BY 4.0).
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "shapely>=2.1", "pyproj"]
# ///
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import national
from draft_area import E0, HALF, N0, RAW, STORE, cells

BIG = 4000
AGENT = {"User-Agent": "helsinki-map-build/1.0", "Accept": "*/*"}
OVERPASS = "https://overpass-api.de/api/interpreter"
WMS = "https://kartta.hsy.fi/geoserver/wms?service=WMS&version=1.1.1&request=GetMap&styles=&format=image/png&transparent=true&srs=EPSG:3879&width={w}&height={w}&bbox={e},{n},{e1},{n1}&layers=asuminen_ja_maankaytto:{l}"
COVER = {"t2": "latvuspeitto_puusto_2_10m_2024", "t10": "latvuspeitto_puusto_10_15m_2024", "t15": "latvuspeitto_puusto_15_20m_2024", "t20": "latvuspeitto_puusto_yli20m_2024", "rock": "maanpeite_avokalliot_2024",
         "field": "maanpeite_pellot_2024", "bare": "maanpeite_paljas_maa_2024", "low": "maanpeite_muu_avoin_matala_kasvillisuus_2024", "hard": "maanpeite_muu_vetta_lapaisematon_pinta_2024", "wet": "maanpeite_vesi_2024"}
WFS = "https://kartat.espoo.fi/teklaogcweb/wfs.ashx?service=WFS&version=1.1.0&request=GetFeature&typeName={}&bbox={}"


def lonlat(x0, z0, size):
    """South, west, north, east of a square, a little wider."""
    from pyproj import Transformer
    x, z = np.array([x0, x0 + size, x0, x0 + size]), np.array([z0, z0, z0 + size, z0 + size])
    lon, lat = Transformer.from_crs(3879, 4326, always_xy=True).transform(E0 + x, N0 - z)
    return f"{lat.min() - 5e-4:.4f},{lon.min() - 1e-3:.4f},{lat.max() + 5e-4:.4f},{lon.max() + 1e-3:.4f}"


def osm(x0, z0, size):
    return f"""[out:json][timeout:180][bbox:{lonlat(x0, z0, size)}];
(way["highway"];way["building"];relation["building"];way["natural"];relation["natural"];way["landuse"];relation["landuse"];way["leisure"];relation["leisure"];way["man_made"="bridge"];way["man_made"="pier"];way["waterway"];
way["railway"];way["amenity"="parking"];node["place"];node["natural"~"^(bay|cape|peak|strait)$"];node["railway"="station"];);
out body geom;"""


def get(path, url, data=None, wait=0.0):
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    for pause in (15, 45, 90, 180, None):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=AGENT), timeout=300) as r:
                body = r.read()
            if path.suffix == ".json" and "remark" in (d := json.loads(body)):
                raise ValueError(d["remark"])
            if path.suffix == ".png" and body[:4] != b"\x89PNG" or path.suffix == ".tif" and body[:2] not in (b"II", b"MM") or path.suffix == ".xml" and b"Exception" in body[:2000]:
                raise ValueError(f"not what was asked for: {body[:200]!r}")
            break
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as e:
            if pause is None:
                raise SystemExit(f"{path.name}: {e}. Nothing is kept of it; try again. Asked: {url[:300]}") from e
            time.sleep(pause)
    part = path.with_name(path.name + ".part")
    part.write_bytes(body)
    part.replace(path)
    print("got", path.name, len(body) // 1024, "kB", flush=True)
    time.sleep(wait)


def main():
    if not STORE.exists():
        raise SystemExit(f"{STORE} is not there: MAP_STORE names the folder for downloads")
    squares = cells(BIG)
    for x, z in squares:
        get(RAW / "osm" / f"{x}_{z}.json", OVERPASS, urllib.parse.urlencode({"data": osm(x, z, BIG)}).encode(), 3)
    # The coast of the whole sheet, also outside the city.
    get(RAW / "coast.json", OVERPASS, urllib.parse.urlencode({"data": f'[out:json][timeout:180][bbox:{lonlat(-HALF - 3000, -HALF, 2 * HALF + 6000)}];way["natural"="coastline"];out body geom;'}).encode())
    for k in national.CITY_SHEETS:
        get(RAW.parent / "national" / f"{k}.tif", f"{national.URL}{k[:2]}/{k[:3]}/{k}.tif")
    jobs = [(RAW / "cover" / f"{k}_{x}_{z}.png", WMS.format(w=BIG // 2, e=E0 + x, n=N0 - z - BIG, e1=E0 + x + BIG, n1=N0 - z, l=l)) for x, z in squares for k, l in COVER.items()]
    jobs += [(RAW / "espoo" / f"{l.replace(':', '_')}_{x}_{z}.xml", WFS.format(l, f"{E0 + x},{N0 - z - BIG},{E0 + x + BIG},{N0 - z}")) for x, z in squares for l in ("GIS:Rakennukset", "GIS:Vesialueet")]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda j: get(*j, wait=0.2), jobs))


if __name__ == "__main__":
    main()
