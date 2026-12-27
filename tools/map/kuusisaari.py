"""What is set by hand on Kuusisaari, Lehtisaari and Kaskisaari, where the open data is wrong or not enough. Places in this area's own metres.

The same names as in `sights.py`, and some more that `build.py` asks for with `given()`. Models that go with these are in src/world/north/.
"""

from shapely.geometry import LineString, Polygon

import lehtisaari
import museums

NAMES = []        # name for the building at a point, chosen in landmarks.ts: (name, x, z)
OUTLINES = {}     # its outline and other facts instead of the map's, by that name: {"p": [...], "h": 6, ...}
PITS = []         # buildings in the data that are not: a point in each
DUG = []          # ground that was a building site when the survey was flown: (outline, [(x, z, height), ...])
KETTLE = None
MAPPED_WALLS = Polygon()  # walls and fences within this are drawn by hand
OWN_FENCES = set()        # ids of ways in OpenStreetMap that are drawn by hand
OWN_YARDS = []            # outlines within which nothing is furnished by rule
CLEAR = []        # room to keep free of trees: (x, z, radius)
TREES = []        # (x, z, kind, height, crown radius)
GROUND = []       # (surface class, outline), later ones on top
FLOORS = []       # boarded terraces: {"o": outline, "y": height, "holes": [[x, z, r], ...]}
STAIRS = []       # (foot, top, width, steps), laid on the ground as surveyed
BLOCK = []        # lines that stop people
REDRAWN = {}      # ways mapped wrong: id -> (points, width)
MOVED = {}        # streets drawn beside themselves: id -> (x, z, share at the first point, at the last)
BORES = [([23818252], 2.2)]  # underpasses: ([ids of the ways through], clear width). The dirt path below the road on the causeway
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()

# Kuusisaari's villas and embassies, and Kaskisaari's lanes: read from the city's photo of 2026 and from the street.
FACTS = [         # what a building really is, by a point in it: (x, z, {field: value})
    (615, -532, {"n": "Saksan suurlähetystö, etelä", "h": 7.4}), (622, -572, {"n": "Saksan suurlähetystö, pohjoinen", "h": 7.4}),
    (607, -593, {"n": "Saksan suurlähetystö, portti", "h": 3.2, "r": "flat"}), (596, -575, {"n": "Saksan suurlähetystö, portti", "h": 2.9, "r": "flat"}),
    (675, -698, {"u": "house", "h": 3.9}), (154, -394, {"u": "house", "h": 3.9}),
    # Two sites under a weather cover when the photo was taken: finished houses here, in the outline the city has.
    (229, -628, {"y": 2026, "m": "plaster", "k": ["felt", "#6d6f70"]}), (358, 818, {"u": "house", "h": 6.6, "y": 2026, "m": "brick", "k": ["felt", "#45474a"]}),
]
OWN_PLOTS = [     # plots whose edge to the street is drawn by hand
    [(556, -540), (583, -566), (606, -592), (606, -616), (690, -560), (690, -490), (590, -470)],  # German embassy
    [(-8, -515), (98, -515), (98, -400), (60, -400), (33, -441), (-8, -441)], [(-245, -405), (-140, -405), (-140, -295), (-245, -295)],  # the two museums, each only on its own side of the street: the villas across get paths to their doors
]
KERBLESS = [      # streets whose asphalt runs straight into the grass
    [(150, 600), (460, 600), (460, 1062), (150, 1062)],
]
NO_CUTS = [[(562, -546), (580, -565), (590, -582), (604, -600), (612, -600), (606, -580), (592, -562), (566, -538)],  # where steps in the survey are not walls: the embassy's own stand there;
           # banks of rock and wood along Lehtisaarentie and Lehdesniityntie, natural in the photo
           [(-256, 66), (-256, 71), (-266, 77), (-292, 77), (-292, 69), (-277, 67.4)], [(-355, 88), (-354, 91.5), (-367, 102), (-370, 99.5)], [(-350, 87.5), (-344, 87.5), (-337, 82), (-336.5, 78.5), (-334.5, 79), (-335, 84), (-343.5, 91.5), (-350, 91)]]
CLOSED = ['Lehtisaaren atriumtalo']  # ways through them stay shut: their model has no opening

SHUT = {645757531, 646092618, 646092619, 646092604, 646092608}  # ways behind gates that stay shut, and the glass link between two houses at Lehtisaari: not to be ridden, by their number in OpenStreetMap

# The court of the German embassy and the stone slabs before its gates; its oak.
OWN_FENCES = OWN_FENCES | {646092615, 646092614}
GROUND = GROUND + [(4, Polygon([(582.2, -558.6), (593.2, -569.6), (589.6, -573.2), (578.6, -562.2)])), (4, Polygon([(586.9, -562.2), (592.6, -567.9), (601.5, -576.5), (606, -574), (612, -556), (599.4, -549.4)]))]
NO_LAMPS = [(-202.0, -6.1)]  # lamps inside a tree or a house
CLEAR = CLEAR + [(-67, 305, 4.5), (601, -563, 5), (589, -565, 6), (585, -558, 3)]
TREES = TREES + [(601, -563, "leaf", 13.5, 5.2), (590.5, -575.5, "leaf", 14, 5), (577.5, -556.5, "leaf", 13, 5)]

# The two museums (museums.py).
BAYS = []         # car parks as painted: see bays.py
for _name in ("NAMES", "PITS", "CLEAR", "TREES", "GROUND", "STAIRS", "BAYS"):
    globals()[_name] = globals()[_name] + getattr(museums, _name)
OUTLINES = OUTLINES | museums.OUTLINES
BASE = museums.BASE  # ground that lies under the paths and above the areas of the map: (surface class, outline)
BARRIERS = globals().get("BARRIERS", []) + museums.BARRIERS  # walls and fences the map lacks: {"k": kind, "p": line, "h": height}

# Rails beside Kuusisaarentie on the banks that lead up to its two bridges (city's photo of 2026), kept clear of the paths as mapped.
BARRIERS = BARRIERS + [{"k": "rail", "p": [list(p) for p in line]} for line in (
    [(-21, -224.8), (-31, -212), (-37.2, -204.1), (-40.2, -199.8)], [(-31.7, -238.9), (-40.8, -223.2), (-48, -212.8)],
    [(836, -698.4), (866, -707.8)], [(864.3, -722.9), (843, -716.4)])]

# The lane on Kaskisaari's bridge, between the kerb of the boardwalk and the southern rail (city's photo of 2026).
WIDTHS = {4223740: 5.0}

# The built part of Lehtisaari (lehtisaari.py).
for _name in ("FACTS", "DUG", "OWN_YARDS", "CLEAR", "TREES", "GROUND", "STAIRS", "FLOORS", "BARRIERS", "BAYS"):
    globals()[_name] = globals()[_name] + getattr(lehtisaari, _name)
MAPPED_WALLS = MAPPED_WALLS.union(lehtisaari.MAPPED_WALLS)

# The south cape of Lehtisaari: below the gravel promenade the shore is rubble and grass, not a quay (city's photo of 2026).
_cape = Polygon([(20, 789), (40, 785.8), (48, 787.2), (55, 788.2), (58, 788), (58, 792), (40, 792), (20, 800)])
BASE = BASE + [(7, _cape)]
# The causeway to Otaniemi is paved from the road to the rail: no strip of grass beside the shared path. Only gaps are filled, since ways lie on top.
BASE = BASE + [(2, Polygon([(-787.5, 36), (-713.7, 17.6), (-643, 0.7), (-643, 8), (-717.6, 26.4), (-787, 43.2)]))]
GROUND = GROUND + [(7, _cape)]
# The promenade falls to the boards of the deck: the survey took the deck for ground, a metre too high.
DUG = DUG + [([(33, 779), (45, 779.3), (52, 780.5), (59, 782), (60, 790), (50, 789.2), (40, 788), (33, 787)],
              [(33, 783, 1.75), (38, 784.5, 1.5), (44, 785.4, 1.2), (50, 786.2, 0.98), (55, 787, 0.84), (59, 787, 0.78), (58, 784, 0.7), (45, 780.5, 1.1), (52, 782.5, 0.85), (40, 780, 1.25)])]
# Dry wood-ground under the birches and alders between the road and the water, not lawn.
BASE = BASE + [(8, Polygon([(-20, 716), (22, 716), (33, 733), (47, 742.5), (60, 748), (57, 757), (36, 749.6), (20, 743.6), (0, 736), (-20, 726)])), (8, Polygon([(8, 748), (24, 755), (34, 759.6), (55, 768.2), (52, 777), (20, 778), (10, 770)]))]
# Steps of timber from the end of the bridge down to the shore path; drawn by `capeSteps` in shores.ts.
STAIRS = STAIRS + [((33.4, 742.8), (31.9, 747.2), 1.5, 9)]
# The crossing of Lehtisaarentie at Lehdesniityntie: its island lies where people cross; the register has it 6 m further up the street. Lines from the city's photo of 2026.
_ISLAND = LineString([(-283.55, 52.7), (-282.8, 57.8)]).buffer(1.15)
GROUND = GROUND + [(1, Polygon([(-286.3, 45.6), (-282.6, 45.6), (-281.9, 54.9), (-285.4, 54.9)])), (12, _ISLAND), (4, _ISLAND.buffer(-0.15)),
                   # Round the mouths of the path below the road on the causeway: asphalt up to the rail, and bank beyond it.
                   (2, Polygon([(-642, 0.3), (-640, -0.1), (-636.5, -1.1), (-634.3, -1.7), (-634.3, 1.7), (-637, 2.4), (-642, 3.5)])), (8, Polygon([(-638.4, -0.8), (-638.4, -2.3), (-634.2, -3.1), (-634.2, -1.8), (-636.5, -1.2)])),
                   (8, Polygon([(-636.4, 9.9), (-631, 8.6), (-631, 12), (-633, 12), (-634.4, 10.6)])), (5, Polygon([(-639, 10.5), (-634.4, 9.7), (-634.4, 11.6), (-639, 11.6)])),
                   # South of the lane at the Tammisalmi end the register has gravel up to the kerb; in the photo it is a bank, and the drive opens 6 m further on.
                   (8, Polygon([(-23.6, 733.9), (-16.3, 738.05), (-13.3, 739.55), (-12.7, 741.3), (-12.4, 744.4), (-18.7, 741.4), (-23.5, 739.2)])),
                   # From two doors along the house to its yard: walls close the plot off from the street.
                   (4, LineString([(332.1, 800), (333.4, 801.4), (332.8, 815), (333.1, 821.6)]).buffer(0.6)), (4, LineString([(331.2, 815), (332.8, 815)]).buffer(0.6))]
CLEAR = CLEAR + [(32.7, 745, 2.2), (-658.4, -32.7, 2.6)]  # the seat on the cape; Neptune's board (north/planet.ts)
# Kuusisaarentie climbs to Otaniemensilta where the city's survey has ended: heights guessed from photos of the bridge. (line with heights, half its width)
BANKS = [([(-700, 20.2, 2.4), (-750, 32.2, 2.9), (-800, 44.3, 3.5)], 7.5)]
# Banks of blasted stone: south of the road at the outer end of the causeway to Otaniemi.
MADE = [[(-790, 10), (-690, -12), (-690, 45), (-745, 60), (-790, 60)], [(22, 726), (64, 745), (64, 756), (40, 756), (22, 750)], [(46, 768), (60, 768), (60, 785), (46, 785)]]  # ground made by people: no bare rock under it
RUBBLE = [[(-790, 24), (-770, 20), (-745, 13.5), (-720, 6), (-720, 11), (-745, 19), (-770, 26), (-790, 31)], [(-790, 48), (-765, 45.5), (-745, 42.5), (-745, 52), (-770, 52), (-780, 57), (-790, 57)], [(885, 322), (905, 326), (920, 320), (925, 328), (905, 335), (893, 331)],
          [(22, 727), (28, 731), (34, 735.5), (40, 739), (49, 744.5), (62, 747), (62, 750), (49, 747.5), (40, 742.5), (35.6, 740), (31, 739), (24, 733)], [(49.5, 779), (52.5, 771), (57, 768), (58, 776), (60, 782), (57, 783.4), (50, 782.4)],
          [(38, 776.5), (42.5, 777), (42.5, 780), (38, 779.6)], [(36, 786.6), (48, 787.5), (57, 788.4), (57, 791), (36, 791)],
          # The north bank of the causeway goes on eastwards; the bank beside the bridge to Laukkaluoto.
          [(-721, 6.5), (-709, 7.5), (-703, 6.5), (-692, 2.8), (-687, 1.5), (-687, 4.5), (-699, 8.8), (-706, 11), (-721, 13)], [(292.6, 1094.6), (295, 1094.6), (299.6, 1100), (301.2, 1106), (301.6, 1116), (299.6, 1116), (298.6, 1110), (297, 1104), (293, 1100)]]
# Bare rock on the islets, which the survey of the ground is too coarse or too old to show (city's photo of 2026).
ROCKS = [
    [(-285, 70.4), (-277, 69.6), (-269.5, 69.4), (-269, 71.6), (-277, 72.2), (-285, 73)], [(-363.5, 95.5), (-360.5, 95), (-360.8, 98.6), (-362.6, 101), (-365, 100)],  # beside the streets of Lehtisaari
    [(279, 1097), (286, 1095.4), (287.4, 1099.6), (289, 1100), (290, 1096.6), (292.4, 1096.4), (292, 1102), (287, 1103.5), (280, 1102.5)],  # and west of the bridge to Laukkaluoto
    [(-548, 738), (-520, 738), (-520, 766), (-548, 766)],
    [(866, 285), (870, 272), (880, 266), (896, 266), (903, 277), (903, 285), (890, 287), (884, 292), (890, 300), (895, 310), (897, 320), (904, 324), (893, 328), (878, 314), (870, 300)],
    [(898, 302), (903, 301), (905, 306), (900, 308)], [(905, 311), (910, 313), (908, 317), (903, 315)], [(893, 291), (899, 290), (901, 295), (895, 296)], [(907, 296), (912, 292), (921, 297), (923, 308), (918, 314), (912, 312), (910, 302)], [(922, 312), (930, 316), (934, 313), (942, 322), (943, 331), (935, 336), (926, 329)],
    [(1021, -55), (1030, -65), (1052, -67), (1062, -61), (1075, -55), (1050, -48), (1035, -42), (1024, -45)], [(1133, -79), (1144, -72), (1142, -58), (1134, -62)],
    [(-665, 862), (-650, 860), (-640, 875), (-652, 885), (-655, 898), (-680, 900), (-680, 893), (-662, 885)],
]
# Woods on the islet west of the city's border, where no tree was measured: outline and mean height.
WOODS = [([(-722, 798), (-700, 794), (-690, 820), (-678, 840), (-668, 858), (-655, 864), (-656, 886), (-684, 893), (-694, 870), (-698, 848), (-700, 838), (-722, 838)], 10),
         ([(-690, 905), (-672, 901), (-648, 912), (-640, 930), (-665, 930), (-684, 918)], 9), ([(-638, 882), (-626, 900), (-624, 920), (-634, 934), (-638, 920)], 9)]
# Water that the city's drawing leaves out beneath a bridge: Lehtisaarensalmi. (line along it, half its width)
STRAITS = [([(-67, -213), (-36, -187)], 5.6)]
SHORTEST = 5  # metres from which a bridge counts as one: that of Kärkitie is 6 m long
