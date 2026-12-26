"""Save the city's aerial photo of a place, north up, with a grid in the game's metres to read positions from.

    uv run tools/map/aerial.py -474 220 40            # 40 x 40 m around x -474, z 220
    uv run tools/map/aerial.py -474 220 40 out.jpg
    uv run tools/map/aerial.py -474 220 40 out.jpg 2023    # an earlier year: colours, and what has come or gone since

City of Helsinki, orthophotos, 5 cm, and in Espoo the City of Espoo, 10 cm (both CC BY 4.0). For measuring only: nothing from the photo goes into the game.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "numpy", "scipy", "shapely>=2.1"]
# ///
import io
import sys
import urllib.request

from PIL import Image, ImageDraw

from area import CACHE, E0, HERE, N0

# Years the city serves, and what their layers are called.
YEARS = {"2017": "2017_8cm", "2018": "2018", **{y: f"{y}_5cm" for y in ("2019", "2021", "2022", "2023", "2024", "2025", "2026")}}
if "espoo" in HERE.sources:  # Helsinki's photo ends at the border; Espoo has its own, 10 cm
    import espoo
    YEARS = espoo.PHOTOS
year = sys.argv[5] if len(sys.argv) > 5 else max(YEARS)
if year not in YEARS:
    sys.exit(f"No photo of {year}. There are: {', '.join(YEARS)}")
x, z, size = (float(a) for a in sys.argv[1:4])
px = min(2000, int(size * 20))  # no finer than the photo
e, n, r = E0 + x, N0 - z, size / 2
url = (f"https://kartta.hel.fi/ws/geoserver/avoindata/wms?service=WMS&version=1.3.0&request=GetMap&layers=avoindata:Ortoilmakuva_{YEARS[year]}&styles=&format=image/jpeg"
       f"&crs=EPSG:3879&bbox={n - r},{e - r},{n + r},{e + r}&width={px}&height={px}")
if "espoo" in HERE.sources:
    url = espoo.photo_url(e - r, n - r, size, px, year)
body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "helsinki-map-build/1.0"}), timeout=60).read()
image = Image.open(io.BytesIO(body)).convert("RGB")
image = image.resize((1600, 1600)) if px < 1600 else image
draw, k = ImageDraw.Draw(image), image.width / size
step = next(s for s in (1, 2, 5, 10, 20, 50, 100, 200) if size / s <= 12)
for a0, across in ((x - r, True), (z - r, False)):
    a = (a0 // step + 1) * step
    while a < a0 + size:
        p = (a - a0) * k
        draw.line([(p, 0), (p, image.height)] if across else [(0, p), (image.width, p)], fill=(255, 230, 60), width=1)
        draw.text((p + 3, 3) if across else (3, p + 2), f"{'x' if across else 'z'} {a:g}", fill=(255, 60, 40), font_size=20)
        a += step
out = sys.argv[4] if len(sys.argv) > 4 else CACHE / "check" / f"aerial_{x:g}_{z:g}.jpg"
CACHE.joinpath("check").mkdir(parents=True, exist_ok=True)
image.save(out, quality=90)
print(out)
