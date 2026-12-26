"""The built part of Lehtisaari: which house is of which kind, the chapel's yard, the cleared site of the shopping centre, the sports ground, playgrounds and the Bronze Age grave.

Read from the city's photo of 2026 and from photographs of the places. Positions must match src/world/north/lehtisaari.ts, slabs.ts, kentta.ts and cairn.ts.
"""
import math

from shapely.geometry import LineString, Point, Polygon

YARD, ROAD, PATH, COBBLE, PAVER, GRAVEL, LAWN, MEADOW, FOREST, ROCK, SAND, PLANTS = range(12)
RUBBER = 17


def frame(o, to):
    """Points of a house's own axes on the map, as `Plan` in kit.ts: u metres from `o` towards `to`, v to the right of that."""
    k = math.dist(o, to)
    ux, uz = (to[0] - o[0]) / k, (to[1] - o[1]) / k
    return lambda u, v: (round(o[0] + ux * u - uz * v, 2), round(o[1] + uz * u + ux * v, 2))


A = frame((-230.56, -35.57), (-220.30, -37.01))  # the chapel
F = frame((-164.5, -38.8), (-108.2, -47))        # the sports ground
LONG, WIDE = 57.2, 34.5
area = lambda f, *p: Polygon([f(*q) for q in p])
box_ = lambda f, u0, u1, v0, v1: area(f, (u0, v0), (u1, v0), (u1, v1), (u0, v1))

# --- Houses. The register has no colour for most, and the same word for brick and for concrete slabs.
WHITE, YELLOW, SQUARE = "Lehtisaaren nauhaikkunatalo", "Lehtisaaren parveketalo", "Lehtisaaren atriumtalo"
PALE = {"m": "plaster", "c": "#ecebe6"}
FACTS = [
    *[(x, z, {"n": WHITE}) for x, z in [(-540, 36), (-579, 76), (-542, 94), (-505, 112), (-463, 38), (-411, 1), (-284, 220), (-240, 241)]],
    *[(x, z, {"n": YELLOW}) for x, z in [(-284, 134), (-133, 108), (-192, 184)]],
    (-123, 271, {"m": "brick", "c": "#b98f76", "k": ["felt", "#6f4a42"]}), (-148, 302, {"m": "brick", "c": "#b98f76", "k": ["felt", "#6f4a42"]}),
    *[(x, z, PALE) for x, z in [(-419, 282), (-433, 216), (-376, 206), (-424, 128), (22, 227), (58, 129), (-500, -58), (-441, -86), (-558, -47), (-587, -73)]],
    (-223, 24, {"n": "Lehtisaaren terassi"}), (-190, 22, {"n": "Lehtisaaren terassi"}),
    (-245, -62, {"n": "Lehtisaaren kauppatalo", "p": [  # without the glass bridge, which leaves the way below it open
        [-210.53, -80.03], [-236.61, -76.35], [-236.08, -72.63], [-277.67, -66.76], [-277.11, -62.78], [-282.37, -62.03], [-279.14, -39.13], [-266.22, -40.95], [-268.42, -56.52], [-251.56, -58.9],
        [-251.27, -56.87], [-242.97, -58.04], [-243.26, -60.07], [-233.75, -61.41], [-234.26, -65.03], [-226.74, -66.09], [-226.45, -64.06], [-218.15, -65.23], [-218.44, -67.26], [-208.92, -68.61]]}),
]
# Houses of one storey on a square, by the corner on the left as seen from their garden's far end, and the next one along the garden side.
SQUARES = {(3, 2): ((0.14, -9.37), (14.4, -2.36)), (33, 6): ((29.81, -6.24), (44.09, 1.24)), (62, 9): ((59.61, -2.88), (73.84, 4.24)), (90, 16): ((87.45, 4.04), (101.76, 11.36)), (115, 29): ((112.36, 16.68), (126.65, 23.98)),
           (34, 46): ((36.91, 58.38), (22.76, 51.19)), (63, 52): ((65.8, 63.99), (51.52, 56.77)), (81, 77): ((84.16, 89.57), (69.88, 82.29)), (100, 106): ((105.53, 117.72), (87.81, 108.62)), (128, 84): ((139.75, 81.22), (132.47, 95.48))}
FACTS += [(x, z, {"n": SQUARE}) for x, z in [*SQUARES, (-5, 42), (138, 58)]]
BARRIERS = []
# Before each a drive to the street and slabs to the door; their walls are drawn with the house (north/atrium.ts), whose `SQUARES` has the same numbers: depth, way in on the left, the drive.
FRONTS = {(3, 2): (18.6, 0, 10.4, 15.4, 27), (33, 6): (18.6, 0, 0.6, 6, 28), (62, 9): (18.7, 0, 0.6, 6, 27), (90, 16): (18.6, 0, 0.6, 5.4, 23.6), (115, 29): (18.7, 0, 0.6, 6.4, 23.6),
          (34, 46): (18.8, 1, 5, 11, 24), (63, 52): (18.8, 1, 0.6, 5.4, 25), (81, 77): (19, 1, 9.8, 15, 32), (100, 106): (15.1, 0, 14.4, 19, 21), (128, 84): (18.7, 0, 3, 8, 26)}
YARDS = []
for at, (a, b) in SQUARES.items():
    G, w, (deep, left, d0, d1, far) = frame(a, b), math.dist(a, b), FRONTS[at]
    YARDS.append((13, box_(G, d0, d1, deep - 0.1, far + 0.3)))
    u0, u1 = (-1.8, -0.1) if left else (w + 0.1, w + 1.8)
    YARDS += [(PAVER, box_(G, u0, u1, deep - 4.4, deep + 2.1)), (PAVER, box_(G, min(u0, d1 - 0.1), max(u1, d0 + 0.1), deep + 0.7, deep + 2.1).difference(box_(G, d0, d1, 0, 60))), (PLANTS, box_(G, 0.3, w - 0.3, deep, deep + 0.7).difference(box_(G, d0 - 0.2, d1 + 0.2, 0, 60)))]
OUTLINES = {}

# --- The chapel: broad steps up to its doors, sand to play on, beds, and the bell tower behind its walls.
STAIRS = [(A(17.0, 26.2), A(17.0, 22.3), 2.4, 9)]  # drawn by `chapelSteps` in lehtisaari.ts
FLOORS = [{"o": [[round(v, 2) for v in A(*p)] for p in [(6.6, 16.2), (8.9, 16.2), (8.9, 19.9), (15.6, 19.9), (15.6, 16.2), (18.5, 16.2), (18.5, 22.3), (6.6, 22.3)]], "y": 5.03, "holes": []}]  # slabs under the roof before the doors
GROUND = [
    (PAVER, box_(A, 15.6, 18.4, 22, 35.5)), (SAND, area(A, (5.6, 24.4), (15.4, 24.4), (15.4, 31.6), (5.6, 31.6))), (PLANTS, box_(A, 6.7, 15.4, 22.2, 24.4)), (PLANTS, box_(A, 9, 15.5, 17, 19.8)),
    (PLANTS, area(A, (18.3, 26.8), (25, 28.4), (25, 35), (18.3, 35))), (PLANTS, box_(A, 25.6, 27.4, 14, 35)), (PLANTS, area(A, (26.8, -6), (29.4, -6), (29, 12.5), (25.8, 12.5))),
]
CLEAR = [(*A(17, 24.5), 2.6), (*A(17, 30), 2.4), (*A(20.1, 31.4), 3.6), (*A(9, 28.5), 4), (*A(13, 28.5), 3.6), (*A(12, 18.3), 5)]
TREES = [(*A(12.3, 18.2), "bush", 3.0, 2.5), (*A(10.4, 18.4), "bush", 2.4, 1.6), (*A(14.3, 18.6), "bush", 2.2, 1.4), (*A(23.4, 33.3), "spruce", 12.5, 2.7)]

# --- Drives and slabs before the square houses.
GROUND += YARDS
# No asphalt runs down the bank under the bridge to Laukkaluoto.
GROUND.append((GRAVEL, Polygon([(297.7, 1105.2), (293.0, 1104.5), (293.7, 1100.0), (298.4, 1100.7)])))
# The path as wide as the bridge to Otaniemi, up to where the map ends.
GROUND.append((PATH, Polygon([(-781.6, 33.9), (-791.9, 35.8), (-790.8, 40.1), (-780.7, 37.4)])))

# --- The square before the tower of 2023: slabs with beds in them.
GROUND += [(PAVER, Polygon([(-274.6, 14.5), (-251, 11), (-249.5, 25), (-254.2, 26.4), (-259, 23.2), (-273.6, 31.6)])), (PLANTS, Polygon([(-274, 16), (-271, 15.6), (-271.4, 23), (-273.4, 23.4)])),
           (PLANTS, Polygon([(-267, 14.6), (-262.6, 14.2), (-262.2, 17), (-264.6, 18.8), (-267.2, 17)])), (PLANTS, Polygon([(-258.6, 19.6), (-251.8, 17.2), (-251.4, 19), (-258.4, 21.4)]))]
CLEAR += [(-262, 20, 9)]
TREES += [(-272.4, 19, "leaf", 5.5, 1.5), (-264.6, 16.2, "leaf", 5, 1.5)]

# --- Slabs along the shop windows.
S = frame((-282.37, -62.03), (-209.82, -72.27))
GROUND += [(PAVER, area(S, (5.3, -9.5), (30, -9.5), (47.3, -11.6), (73.7, -11.6), (73.7, -7.6), (47.3, -7.6), (47.3, -3.8), (5.3, -3.8)))]

# --- The site of the shopping centre: pulled down in 2025, levelled with sand and crushed stone, a little below the street.
LOT = [(-371.5, -6), (-358, -11), (-340, -12.5), (-322, -14.5), (-308, -16), (-303.6, -8), (-301.6, 12), (-299.4, 34), (-297.6, 52), (-318, 57), (-342, 61), (-360, 62.5), (-367, 50), (-369.5, 26), (-372.5, 8)]
wavy = lambda x, z, r, s: Polygon([(x + math.cos(a / 14 * math.tau) * r * (1 + 0.22 * math.sin(a * 2.3 + s)) * 1.3, z + math.sin(a / 14 * math.tau) * r * (1 + 0.22 * math.sin(a * 1.7 + s))) for a in range(14)])
GROUND += [
    (GRAVEL, Polygon(LOT)),
    *[(SAND, wavy(*p).intersection(Polygon(LOT))) for p in [(-352, 8, 9, 0), (-324, 22, 10.5, 2), (-350, 40, 8, 4), (-318, -2, 6, 1), (-333, 46, 6, 5), (-311, 41, 5, 3)]],
    # A ditch drains it into a green pool in the south.
    (MEADOW, LineString([(-351, -4), (-345.5, 2.5), (-340.6, 9), (-338.6, 17), (-338.8, 24), (-341, 31), (-342.8, 38)]).buffer(0.75)), (MEADOW, wavy(-342.5, 45.5, 4.4, 1)),
    *[(MEADOW, wavy(*p)) for p in [(-366.5, 20, 2.2, 1), (-304, 22, 1.5, 2), (-361, 56, 2.6, 3), (-329, 55.5, 1.6, 0), (-306, 5, 1.3, 4), (-345, -9.5, 2, 2)]],
]
DUG = [([A(5, 14.5), A(20, 14.5), A(20, 24.2), A(5, 24.2)], [(*A(u, v), 5.0) for u in (6, 12, 18) for v in (16, 20, 24)]),  # the floor before the chapel's doors
       ([(-370.5, -5), (-358, -10), (-340, -11.5), (-322, -13.5), (-309, -15), (-305, -8), (-303, 12), (-300.8, 34), (-299.5, 50), (-318, 55), (-342, 59), (-359, 61), (-365.5, 50), (-368, 26), (-371, 8)],
        [(-370, 0, 3.4), (-358, -9, 2.8), (-340, -11, 2.8), (-322, -13, 3.0), (-308, -12, 3.3), (-350, 0, 2.6), (-330, 0, 2.8), (-312, 4, 2.9), (-368, 25, 3.0), (-352, 20, 2.75), (-344, 20, 2.75), (-338.6, 18, 2.35), (-334, 18, 2.8), (-341, 31, 2.4), (-325, 20, 2.95), (-310, 22, 3.2),
         (-364, 44, 3.7), (-352, 38, 3.1), (-340.5, 40, 2.7), (-325, 38, 3.35), (-309, 40, 4.0), (-360, 58, 5.2), (-343, 56, 4.6), (-326, 53, 4.6), (-310, 52, 5.1), (-303.5, 20, 3.9), (-301.5, 38, 4.9)])]
CLEAR += [(x, z, 11) for x in range(-362, -306, 12) for z in range(4, 52, 12)]
# The orange net along its south-west corner is drawn in lot.ts.

# --- The sports ground: the turf itself is laid in kentta.ts, so nothing may grow under it. Hedges between it and what is beside it.
PLAY = Polygon([(-104.2, -33.6), (-85.2, -36.2), (-86.8, -31.5), (-90.6, -27.2), (-92.4, -21.4), (-101.9, -20.3)])
GROUND += [
    (RUBBER, box_(F, -0.1, LONG + 0.1, -0.1, WIDE + 0.1)), (PLANTS, box_(F, LONG + 0.6, LONG + 3, 0, WIDE - 1)), (PLANTS, box_(F, 0, 44, -2.6, -0.8)), (GRAVEL, box_(F, 46, 51, -3.2, -0.3)), (PLANTS, box_(F, 13, LONG, WIDE + 2.2, WIDE + 4)), (GRAVEL, box_(F, 8, 13, WIDE + 0.3, WIDE + 5)),
    (RUBBER, Polygon([(-105.2, -47.9), (-91.6, -50), (-89.6, -38.4), (-103.8, -36.2)])), (RUBBER, PLAY), (PLANTS, Polygon([(-104.6, -35.8), (-88.6, -38), (-86.4, -36.6), (-104.2, -34)])),
    (GRAVEL, Polygon([(-101.9, -20.3), (-92.4, -21.4), (-92.6, -11), (-99.8, -10.4)])), (LAWN, Polygon([(-85.2, -36.2), (-80.5, -37), (-71, -20), (-68.5, -13.6), (-92.6, -11), (-92.4, -21.4), (-90.6, -27.2), (-86.8, -31.5)])),
]
BARRIERS += [{"k": "rail", "p": [[-105.4, -48.1], [-91.4, -50.2], [-89.3, -38.6]], "h": 1}]
CLEAR += [(*F(u, v), 6) for u in range(3, 58, 7) for v in range(3, 34, 7)] + [(*F(u, 36.2), 2) for u in (18, 39)] + [(-97, -43, 7), (-97, -30, 6), (-91, -31.5, 2.4), (-94, -21, 3.5), (-90, -16, 2), (-88, -20, 1.6), (-90, -12.8, 1.6)]

# --- Playgrounds: at Hiidenkiuas, and by the long house on Papinpöydänkuja.
GROUND += [
    (GRAVEL, Polygon([(-461.6, 139.2), (-473.6, 129.8), (-482.4, 141.5), (-490.5, 151), (-496.5, 163), (-505, 178.5), (-494.8, 187.2), (-487, 176), (-478, 166), (-474, 154), (-465.6, 149.4)])),
    (SAND, Polygon([(-477.4, 136.6), (-472.8, 132.4), (-463.8, 138.8), (-466.6, 144), (-472, 147.2), (-480.6, 144.8)])), (SAND, Polygon([(-499, 172.6), (-491.6, 173), (-488.4, 175.6), (-494.6, 185.8), (-503.4, 179)])),
    (RUBBER, wavy(-494, 168.5, 3.3, 1)), (SAND, box_(frame((-487.2, 152.6), (-485.4, 154.4)), -1, 5, -3.6, 1.6)),
    # The map has a playground by the long house as well, but in the photo of 2026 only rough grass under pines is left of it.
    (MEADOW, Polygon([(-249, 143), (-229, 143.5), (-223.5, 151), (-226, 156), (-233, 164), (-240, 166.5), (-249, 160)])),
]
CLEAR += [(-472, 139, 6), (-467, 140, 3), (-484.5, 153.5, 4.5), (-487.6, 160.6, 3), (-494, 168.5, 4), (-496.8, 178.2, 4.5), (-478.4, 143.2, 3.4), (-490, 174.8, 3), (-471.4, 145.6, 2.4)]
BARRIERS += [{"k": "fence", "p": [[-489.2, 177.4], [-494.8, 186.6], [-504.4, 179.4], [-500.4, 171.6]], "h": 1.85}, {"k": "fence", "p": [[-478.2, 135.8], [-473, 131.4], [-462.8, 138.8], [-466, 144.6]], "h": 1.85}]

# --- The Bronze Age grave: open ground round the stones.
CAIRN = Point(-304.9, 175.1)
GROUND += [(GRAVEL, CAIRN.buffer(4.5))]
CLEAR += [(-304.9, 175.1, 7.6), (-303, 186, 5), (-303.5, 181.4, 2.2)]

# --- Car parks, bays as painted: beside the chapel, and the deck by Lehdesniityntie, whose walls get their rails by rule (guards.py).
YARD_ASPHALT = 13
BESIDE = [(-202.1, -46), (-190.6, -46), (-189.8, -40.4), (-184, -40.4), (-180, -11.8), (-184.9, -10.9), (-184.6, -5.5), (-186.5, -3), (-188, -1), (-200, -1), (-200, -6.5), (-193.6, -7.5), (-192.5, -10), (-192.6, -12.3), (-197.4, -11.4), (-201.6, -41)]
DECK = [(-262, 127.6), (-262, 115.6), (-234, 113.5), (-233.3, 109.8), (-227.6, 107.2), (-211.3, 105), (-199.7, 123), (-211.1, 135.9), (-214, 133.4), (-216.5, 135.8), (-216.2, 139), (-214.6, 142), (-218.4, 144), (-221.6, 135), (-222.2, 129), (-223.5, 122.4)]
BAYS = [{"o": BESIDE, "rows": [((-201.1, -39.8), (-197.4, -11.6), 12, (4.7, -0.8)), ((-184.1, -40), (-180.2, -11.9), 12, (-4.9, 0.7))]},
        {"o": DECK, "rows": [((-226.4, 107.5), (-213.6, 105.7), 5, (0.55, 4.4)), ((-210.6, 106.8), (-203.3, 118), 4, (-1.4, 3.9)), ((-201.4, 124.2), (-209.6, 133.9), 5, (-3.4, -2.8)), ((-258.5, 115.8), (-235.7, 114.1), 9, (1.3, 4.4))]}]
GROUND += [
    (YARD_ASPHALT, Polygon(BESIDE)), (YARD_ASPHALT, Polygon(DECK)), (PAVER, Polygon([(-216.5, 135.8), (-214, 133.4), (-211.1, 135.9), (-213.9, 139.8), (-216.2, 139)])),
    (PLANTS, Polygon([(-200, -11.2), (-197.4, -11.4), (-192.6, -12.3), (-192.6, -10), (-193.8, -7.6), (-199.9, -6.5)])), (PLANTS, Polygon([(-184.8, -10.8), (-180, -11.6), (-177.5, -8.6), (-184.5, -5.6)])),
]
BARRIERS += [{"k": "fence", "p": [[-216.1, 138.9], [-216.4, 135.8], [-214, 133.5], [-211.4, 135.7]], "h": 1.5}]  # round the bins
BARRIERS += [{"k": "wall", "p": [[-204.0, 8.6], [-207.4, 16.4]], "h": 0.4, "m": "render"}]  # beside the way down to the tower, with stands for bicycles
CLEAR += [(x, z, 3.2) for x, z in [(-199, -38), (-198, -30), (-197, -22), (-196, -15), (-187, -38), (-186, -30), (-185, -22), (-184, -15), (-223, 110), (-216, 109), (-209, 113), (-205, 121), (-206, 128)]]

# --- The square before the chapel: setts from wall to wall, three young trees in iron grids, and the slope beside it left rough. Benches, posts and cycle stands are in lehtisaari.ts.
GROUND += [
    (MEADOW, Polygon([(-205, 5.4), (-203.6, 8.4), (-207.4, 17), (-214.5, 21), (-216, 13), (-213.4, 13)])), (PAVER, Polygon([(-205.2, 5.4), (-202.6, 2.2), (-199.3, 0.9), (-196.9, 1.3), (-192.9, 8.4), (-202, 14.4), (-207.2, 16.6), (-203.9, 8.4)])),
    (COBBLE, Polygon([(-222, 5.2), (-213, 3.8), (-205, 2.6), (-204.7, 5.8), (-209.5, 9.8), (-213.4, 13.4), (-217.4, 9.9), (-219.5, 7)])), (PAVER, Polygon([(-215.2, -5), (-206.6, -5.4), (-205.8, -2.6), (-215.2, -2.2)])),
]
CLEAR += [(-213, 8, 5.5), (-208, 5, 3), (-201, 8, 6), (-206, 12.5, 2)]
TREES += [(-215.4, 7.7, "leaf", 5, 1.3), (-211.8, 7.3, "leaf", 5.2, 1.3), (-213.7, 9.3, "leaf", 4.8, 1.2)]

OWN_YARDS = [Polygon(LOT), box_(F, -4, LONG + 40, -8, WIDE + 6), Polygon([(-510, 125), (-455, 125), (-455, 192), (-510, 192)]), Polygon([(-252, 142), (-216, 142), (-216, 170), (-252, 170)]), box_(A, -16, 32, -24, 40)]
MAPPED_WALLS = box_(F, -3, LONG + 3, -3, WIDE + 3).union(Polygon(LOT).buffer(12)).union(box_(A, 4, 27, 20, 37))

# Nothing grows up through the boats on land; places as in shores.ts.
CLEAR += [(x, z, 1.9) for x, z in [(-637.1, 111.3), (-632.5, 112.1), (-629.9, 111.7), (-629.1, 115.2), (-625.9, 113.7), (-634.5, 108.3), (-634.8, 114), (-626, 110.3), (-638.2, 117.3)]]
