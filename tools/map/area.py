"""The mapped area, in ETRS-GK25 (EPSG:3879) metres. Local game axes: x east, z south, origin at the centre.

Every tool works on one area at a time, chosen by the variable AREA:

    AREA=kuusisaari uv run tools/map/build.py

Adding one: `uv run tools/map/place.py` works out its line for AREAS below; the whole way is in docs/modelling-an-area.md.
"""
import os
from pathlib import Path
from typing import NamedTuple


class Area(NamedTuple):
    e: int      # east and north of the middle
    n: int
    half: int   # half the width of the square, a multiple of 400
    osm: str    # south, west, north, east for OpenStreetMap: a little more than the square
    forest: tuple    # the national forest inventory on its own grid of 16 m, in EPSG:3067: west, south, east, north of what covers the square
    far: tuple       # how far the land beyond the map is drawn, in game coordinates: x0, z0, x1, z1
    far_osm: str     # the same for OpenStreetMap
    motorway: tuple = None  # a point: a motorway on land is drawn beyond the map where it runs within 1.5 km of it
    near_osm: str = "60.14,24.78,60.20,24.90"  # around the square: here the small houses beyond the map are asked for too
    # Where the city's survey ends inside the square, as an outline, and how much is drawn: None where all is known. Between the two the shore comes from
    # OpenStreetMap and the ground carries on from the nearest known heights; what lies beyond is drawn plainly, like the far shore.
    surveyed: list = None
    known: list = None
    sources: tuple = ()  # modules with the data of another city, asked for whatever Helsinki does not have here: see espoo.py


AREAS = {
    "lauttasaari": Area(25_493_300, 6_671_600, 1600, "60.142,24.848,60.173,24.910", (380592, 6669104, 384000, 6672512),
                        (-7000, -6000, 5600, 7000), "60.094,24.750,60.213,24.982", (-1600, 60)),
    "kuusisaari": Area(25_492_000, 6_674_250, 1200, "60.1695,24.8330,60.1925,24.8785", (379792, 6672224, 382384, 6674816),  # with Lehtisaari and Kaskisaari
                       (-5700, -5600, 5700, 7000), "60.118,24.750,60.238,24.982", (-300, 2710),
                       surveyed=[(-707, -1200), (-675, 0), (-647, 1200), (1200, 1200), (1200, -1200)], known=[(-790, -1200), (-790, 1200), (1200, 1200), (1200, -1200)]),
    "munkkiniemi": Area(25_493_100, 6_676_150, 1200, "60.1866,24.8525,60.2096,24.8987", (380960, 6674096, 383504, 6676640),
                        (-5700, -5700, 5700, 5700), "60.1458,24.7705,60.2503,24.9804", near_osm="60.1693,24.8177,60.2269,24.9334"),
    "otaniemi": Area(25_490_400, 6_674_300, 1600, "60.1663,24.7967,60.1965,24.8573", (377792, 6671920, 381168, 6675296),  # with Keilaniemi; in Espoo
                     (-6100, -6100, 6100, 6100), "60.1255,24.7146,60.2373,24.9390", near_osm="60.1490,24.7619,60.2138,24.8920", known=[(-700, -1600), (-700, 1600), (900, 1600), (900, -1600)], sources=("espoo",)),
    "leppavaara": Area(25_490_900, 6_678_400, 1600, "60.2031,24.8055,60.2333,24.8662", (378416, 6676000, 381792, 6679376),  # in Espoo, its eastern edge in Helsinki
                       (-6100, -6100, 6100, 6100), "60.1623,24.7233,60.2741,24.9480", near_osm="60.1858,24.7707,60.2506,24.9009", sources=("espoo",)),
    "tapiola": Area(25_488_500, 6_673_600, 1600, "60.1600,24.7625,60.1902,24.8231", (375872, 6671264, 379248, 6674640),
                    (-6100, -6100, 6100, 6100), "60.1191,24.6804,60.2310,24.9049", near_osm="60.1427,24.7277,60.2075,24.8578", sources=("espoo",)),
}
ID = os.environ.get("AREA", "lauttasaari")
if ID not in AREAS:
    raise SystemExit(f"AREA={ID}: no such area. Known: {', '.join(AREAS)}")
HERE = AREAS[ID]
E0, N0, HALF, OSM_BBOX, FOREST_GRID, SURVEYED, KNOWN = HERE.e, HERE.n, HERE.half, HERE.osm, HERE.forest, HERE.surveyed, HERE.known
HOME = ID == "lauttasaari"  # the first one: it has modules of its own (see hand.py) and keeps some older rules
# Every `if HOME` or `if not HOME` that switches a rule, not a hand-made place, has its reason here. A new rule is for all maps: if it must stay off here, say why.
# - The city's photo (plots.photo: roofs, plots, hedges, drives, front doors, white halves of streets): made for streets of villas, and only ten buildings here are such houses. So also gabled roofs guessed for old houses.
# - Ponds (ponds.py), ground from KERBLESS and GROUND: the pond and the stream here are made by hand (manor.py, brook.py).
# - Beaches out to the shoreline, gaps at the shore, gangways to platforms: the beach and the café at Kasinonranta were fitted by hand to the shore as it is (beach.test.ts).
# Never tried here, so nothing is known against them; try each alone, and compare the pictures before and after:
# - lanes made level above underpasses (underpass.level_roads), roads levelled beneath bridges (in the survey; the surfaces there are on), motorways as the main way of a deck, streets beyond the edge (far.py);
# - the beds under tram tracks, bollards among lamps;
# - cars on the motorway (`only`: Länsiväylä is empty here), lanes held within the width (lanes.py), low trees where nothing tall was measured (woods.py);
# - ways cleared to their edge of walls that run along them, bins and benches moved out of houses, lamps by rule on dark squares (lights.py).
GRID = 4        # terrain cell, m
TILE = 200      # render tile, m
BBOX = (E0 - HALF, N0 - HALF, E0 + HALF, N0 + HALF)
CACHE = Path(__file__).parent / "cache" / ("" if HOME else ID)
OUT = Path(os.environ.get("MAP_OUT") or Path(__file__).parents[2] / "public" / "map") / ("" if HOME else ID)  # MAP_OUT: build somewhere else to compare
