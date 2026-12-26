"""Works out what a new area needs from the point in its middle, to be copied into the files named.

    uv run tools/map/place.py munkkiniemi 60.198 24.876 1200    # name, latitude and longitude of the middle, half the width in metres

With the name of an area that exists and nothing more it prints that one again, to check the sums.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["pyproj"]
# ///
import json
import sys
import urllib.parse
import urllib.request

from pyproj import Transformer

from area import AREAS

name, *rest = sys.argv[1:] or sys.exit(__doc__)
turn = lambda a, b: Transformer.from_crs(a, b, always_xy=True).transform
if rest:
    lat, lon, half = (float(v) for v in rest)
    if half % 400 or half <= 0:
        sys.exit("Half the width must be a multiple of 400.")
    e, n = (round(v / 50) * 50 for v in turn(4326, 3879)(lon, lat))
    half = int(half)
elif name in AREAS:
    e, n, half = AREAS[name][:3]
else:
    sys.exit(__doc__)


def cover(x0, z0, x1, z1, to, margin=0):
    """West, south, east, north in another system of what covers a square given in the game's metres."""
    p = [turn(3879, to)(e + x, n - z) for k in range(21) for x, z in ((x0 + (x1 - x0) * k / 20, z0), (x0 + (x1 - x0) * k / 20, z1), (x0, z0 + (z1 - z0) * k / 20), (x1, z0 + (z1 - z0) * k / 20))]
    return min(q[0] for q in p) - margin, min(q[1] for q in p) - margin, max(q[0] for q in p) + margin, max(q[1] for q in p) + margin


def degrees(b, m):
    return f"{b[1] - m:.4f},{b[0] - 2 * m:.4f},{b[3] + m:.4f},{b[2] + 2 * m:.4f}"


w, s, o, t = cover(-half, -half, half, half, 3067, 32)
forest = (int(w // 16) * 16, int(s // 16) * 16, int(-(-o // 16)) * 16, int(-(-t // 16)) * 16)
r = half + 4500
print(f'''tools/map/area.py, in AREAS:
    "{name}": Area({e:_}, {n:_}, {half}, "{degrees(cover(-half, -half, half, half, 4326), 0.0007)}", {forest},
        ({-r}, {-r}, {r}, {r}), "{degrees(cover(-r, -r, r, r, 4326), 0.001)}",
        near_osm="{degrees(cover(-half - 2000, -half - 2000, half + 2000, half + 2000, 4326), 0)}"),

src/world/crossings.ts, in AREA_IDS and OFFSET:
    {name}: [{AREAS["lauttasaari"].e - e}, {n - AREAS["lauttasaari"].n}]
''')
for other, a in AREAS.items():
    if other != name:
        x, z = min(e + half, a.e + a.half) - max(e - half, a.e - a.half), min(n + half, a.n + a.half) - max(n - half, a.n - a.half)
        print(f"{other}: " + (f"overlaps by {x} m from west to east and {z} m from south to north" if min(x, z) > 0 else f"apart by {-min(x, z)} m: no way can lead over"))
# Each town has its own data: a square that reaches into another needs its module, or an outline of what is known.
mid = turn(3879, 4326)(e, n)
TOWNS = {"Helsinki": None, "Espoo": "espoo"}
b = degrees(cover(-half, -half, half, half, 4326), 0)
try:
    ask = urllib.parse.urlencode({"data": f'[out:json][timeout:60];(rel["boundary"="administrative"]["admin_level"="8"]({b});is_in({mid[1]},{mid[0]}););out tags;'}).encode()
    found = json.loads(urllib.request.urlopen(urllib.request.Request("https://overpass-api.de/api/interpreter", ask, {"User-Agent": "helsinki-map-build/1.0"}), timeout=90).read())
    towns = sorted({t["tags"].get("name", "?") for t in found["elements"] if t.get("tags", {}).get("admin_level") == "8"})
    if not towns:
        raise ValueError("no answer")
except (OSError, ValueError) as error:
    sys.exit(f"Which towns the square lies in could not be asked ({error}): run this again, or look at a map before going on.")
print("Lies in", ", ".join(towns) + ".")
if need := [TOWNS[t] for t in towns if TOWNS.get(t)]:
    print(f"""Add sources=({", ".join(f'"{m}"' for m in need)},) to its line.""")
if other := [t for t in towns if t not in TOWNS]:
    print(f"No tool here has the data of {', '.join(other)}: write one like espoo.py, or set `surveyed` and `known` so that the map ends before the border.")
if "Helsinki" in towns and len(towns) > 1:
    print("Look at the seam between the towns first when the map is built.")
