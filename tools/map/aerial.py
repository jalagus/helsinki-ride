"""Save the city's aerial photo of a place, north up, with a grid in the game's metres to read positions from.

    uv run tools/map/aerial.py -474 220 40            # 40 x 40 m around x -474, z 220
    uv run tools/map/aerial.py -474 220 40 out.jpg

City of Helsinki, orthophoto 2026, 5 cm (CC BY 4.0). For measuring only: nothing from the photo goes into the game.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
import io
import sys
import urllib.request

from PIL import Image, ImageDraw

from area import CACHE, E0, N0

x, z, size = (float(a) for a in sys.argv[1:4])
px = min(2000, int(size * 20))  # no finer than the photo
e, n, r = E0 + x, N0 - z, size / 2
url = ("https://kartta.hel.fi/ws/geoserver/avoindata/wms?service=WMS&version=1.3.0&request=GetMap&layers=avoindata:Ortoilmakuva_2026_5cm&styles=&format=image/jpeg"
       f"&crs=EPSG:3879&bbox={n - r},{e - r},{n + r},{e + r}&width={px}&height={px}")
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
