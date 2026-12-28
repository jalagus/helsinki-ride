"""Munkkiniemi: what is set by hand there, in metres of its own map (see `sights` in hand.py)."""
from shapely.geometry import Polygon

NAMES = []        # name for the building at a point, chosen in landmarks.ts: (name, x, z)
OUTLINES = {}     # its outline and other facts instead of the map's, by that name: {"p": [...], "h": 6, ...}
OWN_STACKS = [(-4.2, -851)]  # towers and chimneys modelled by hand: a point in each
PITS = [(805, 51)]  # buildings in the data that are not: a point in each. Lyhyt saari is a sculpture
_terrace = [(-107.2, 59.9), (-100.8, 62.6), (-108.2, 75.9), (-121.3, 82.6), (-124.2, 75.8), (-116.3, 68.2), (-113.3, 70.2)]  # before the church, to the inner edge of the footway in the city's plan; the fence in the photo stood further out
# Ground that was a building site when the survey was flown, or was never ground: (outline, [(x, z, height), ...]), or None for the heights round it.
DUG = [
    # The footbridge over Huopalahdentie and its stairs, which the survey took for an embankment across the road.
    (list(Polygon([(357, -323), (369.5, -325.8), (366.5, -339.5), (372.5, -340.5), (376, -328.3), (401.5, -333.5), (406, -317), (401, -316), (398, -327), (376, -323), (358, -318.5)]).buffer(2.5, join_style="mitre").exterior.coords)[:-1], None),
    # Under the narrow steps from the street up to that terrace: the survey has the bank beside them.
    ([(-102.42, 60.59), (-103.8, 62.8), (-106.01, 61.42), (-104.63, 59.22)], [(-103.58, 59.99, 4.0), (-104.8, 61.94, 5.05)]),
]
KETTLE = None
MAPPED_WALLS = Polygon()  # walls and fences within this are drawn by hand
OWN_FENCES = set()        # ids of ways in OpenStreetMap that are drawn by hand
OWN_YARDS = []            # outlines within which nothing is furnished by rule
# Trees the survey of plants called birch, pine or alder where the city's register of trees has the lindens and maples of the avenue: (x, z, height, crown radius), 0 for none.
_NOT_LINDEN = [(-57.8, -58.8, 14.2, 2.6), (-54.3, -58.5, 18.8, 3.5), (344.3, 123.4, 10.8, 3.0), (327.2, 105.7, 5.9, 2.2), (135.0, 21.1, 11.4, 2.8), (-47.3, -42.5, 18, 3.2), (118.8, 38.2, 9.6, 2.6), (20.6, -0.4, 6, 1.8), (-58.1, -64.5, 0, 0), (-112.5, 78.1, 0, 0)]
# Room to keep free of trees: (x, z, radius). Everything in src/world/munkki/things.ts has some; the test compares them.
CLEAR = [(386.9, 835, 7.5), (104.3, -205, 5), (-381.6, -122, 3), (435.3, 761.4, 3.4), (74.4, 655.4, 3.6), (348.8, 424.8, 2.8), (-82.2, 614.4, 4.8), (-23.3, 1017.3, 2.6), (124.7, 51.2, 3.2),
         (436.7, 873.9, 2.8), (718.2, -1146.3, 2.8), (-743.5, -840.8, 2.8), (-790.2, -829, 2.8), (1091.4, 1176.6, 2.8), (-1138, -914, 4), (1058.9, -378.4, 3.4), (703.5, 496.2, 3.6),
         (462.6, 187.2, 3), (477.6, 151.9, 3), (-3.9, 278.1, 3.4),
         *[(x, z, 0.2) for x, z, *_ in _NOT_LINDEN], (38.6, 138.4, 1), (36.3, 142, 1), (34, 139, 1),  # the last three: saplings before the garage of the Aalto house, which stands open in photographs
         (-102.95, 63.6, 3), (300, 1118, 6), (303, 1126, 5)]  # the bells of the church and the yard of the Iron Age village
TREES = [(x, z, "leaf", h, r) for x, z, h, r in _NOT_LINDEN if h] + [(-105.9, 67.2, "leaf", 10.5, 3.2), (-112.7, 76.2, "leaf", 11.5, 3.3), (-117.2, 78.4, "leaf", 11, 3.1)]  # (x, z, kind, height, crown radius); the last three: lindens on the terrace of the church, from photographs
# Beds of the trams that are laid apart from the lanes, as the city's plan of its streets has them (Ajorata, muu).
_BEDS = [
    [(54.9, -2.4), (47.1, -3.5), (39, -3.3), (33.7, -2.7), (28.6, -1.7), (22.5, 0.5), (32.2, 5.2), (32.1, 4.5), (32.5, 4.2), (38.4, 3.3), (43.4, 3.1), (50, 3.6), (53.2, 4.1), (56.8, 4.9), (62.6, 6.9), (186.9, 57.3), (188.9, 51.8), (62.4, -0.1)],
    [(197.9, 61.8), (312, 108.3), (314.5, 102.6), (200.1, 56.4)],
    [(321.9, 112.4), (435, 158.3), (437.3, 152.9), (324.1, 106.6)],
    [(445, 162.9), (478.4, 176.9), (481.1, 170.3), (447.5, 156.5)],
    [(529.7, 196.8), (529, 198.5), (597.4, 225.3), (637.4, 242), (709.7, 271), (729.6, 279.4), (746.9, 287.3), (763.8, 296.1), (802.2, 319.5), (817.4, 331.1), (832.1, 343.6), (860.7, 370.3), (862.7, 371.5), (869.6, 371), (869.8, 370), (869.4, 369), (836.4, 339.2), (821.3, 326.4), (815, 321.5), (803.5, 312.9), (787, 301.2), (774.7, 293.6), (750.2, 280.6), (732.7, 272.5), (708.7, 262.5), (597.7, 217.5), (533.2, 190.4), (532.2, 191.6), (514.4, 184.4), (512.4, 189.7)],
    [(-125.6, 263.6), (-128.3, 265.7), (-126.6, 276.8), (-126.9, 277.6), (-128, 278), (-122.8, 281.2)],
    [(951.9, -1151), (947.5, -1154.2), (944.7, -1155.6), (941.7, -1156.6), (938.6, -1157.2), (935.4, -1157.4), (932.2, -1157.2), (929.1, -1156.6), (926.1, -1155.6), (923.3, -1154.2), (920.6, -1152.4), (916.7, -1148.6), (914.7, -1144.1), (918, -1143.2), (921.2, -1147.4), (925.3, -1150.6), (930.1, -1152.6), (935.3, -1153.3), (940.5, -1152.6), (945.3, -1150.6), (949.5, -1147.4), (951.2, -1145.4), (953.4, -1141.9), (954.2, -1139.5), (954.8, -1136.5), (955, -1133), (956, -1132.4), (955.8, -1130.8), (954.9, -1131.3), (954.3, -1128.2), (953.3, -1125.1), (948, -1112.2), (947.8, -1112.3), (946.5, -1116.8), (943.7, -1121.5), (939.8, -1125.4), (935.1, -1128.2), (929.8, -1129.6), (924, -1129.6), (918.5, -1128.1), (914.6, -1126), (914.7, -1123.3), (915.1, -1121.9), (917.3, -1123.5), (919.8, -1124.8), (924.1, -1126), (926.9, -1126.2), (929.4, -1126), (932.2, -1125.4), (935.4, -1124), (937.6, -1122.6), (939.3, -1121.1), (942.1, -1117.4), (943.2, -1115.1), (944.3, -1111), (944.5, -1108.7), (943.9, -1104.2), (943, -1101.6), (941.8, -1100.5), (945.8, -1099.5), (958.7, -1129.9), (958.7, -1135.5), (957.9, -1140), (956.9, -1143.2), (955.3, -1146.3)],
    [(912.4, -1124.8), (914.5, -1134.3), (914.2, -1144.2), (910.1, -1128.8), (909.4, -1124.9), (909.4, -1120.5), (913.1, -1124.7)],
    [(910.8, 407.2), (909.3, 408.7), (879.5, 380.2), (875.5, 384.1), (904.8, 412.2), (903.1, 414.1), (962.2, 468.4), (979, 483.5), (993, 495.5), (1033.8, 528.6), (1035.2, 526.9), (1070.7, 554.6), (1074.9, 550.6), (1038.6, 522.5), (1040.7, 519.7), (1008.7, 496.1), (999.9, 489.1), (981, 472.9), (966.3, 459.7)],
    [(1088.6, 570.3), (1127.8, 599), (1135, 604.3), (1145, 611), (1167.5, 625.4), (1266.5, 696.8), (1317.1, 734.7), (1321, 728.9), (1172.2, 621.1), (1161.3, 613.5), (1144.7, 602.9), (1134.2, 595.6), (1089.1, 561.1), (1085.5, 566.2), (1089.2, 569.1)],
]
PAVER, GRAVEL, LAWN, MEADOW, FOREST, COBBLE = 4, 5, 6, 7, 8, 3
# (surface class, outline), later ones on top. Outlines from the city's aerial photo.
GROUND = [
    *[(COBBLE, Polygon(p)) for p in _BEDS],
    (GRAVEL, Polygon([(250.3, -350.5), (262, -351.5), (300, -355.8), (313, -357.8), (322, -357), (332, -351), (340, -344), (344, -334), (347, -325), (349, -311.4), (254.4, -298.3), (252.8, -313.3), (250, -338.4)])),  # the sand field by Huopalahdentie
    (PAVER, Polygon(_terrace)),
    # The bank beside the underpass of Paciuksenkatu: paving on so steep a slope looked torn.
    (LAWN, Polygon([(730, 299.5), (727, 306), (725.5, 310), (722, 318), (718, 327), (723, 328), (726.5, 320), (730, 312.5), (731, 309.5), (732, 306.5), (734.5, 302.5)])),
    (COBBLE, Polygon([(434.1, 760.1), (436.5, 760.1), (436.6, 762.8), (434.1, 762.7)])),  # setts round Teetä kahdelle
]
# Below what the map knows: round Kalastajatorppa it calls the whole plot of the hotel an asphalt yard.
BASE = [
    (LAWN, Polygon([(-219, 640), (-172, 640), (-160, 672), (-147, 700), (-136, 716), (-124, 738), (-110, 755), (-150, 790), (-200, 775), (-222, 745)])),
    (FOREST, Polygon([(-195, 642), (-179, 640), (-171, 650), (-158, 676), (-153, 690), (-158, 693), (-175, 693), (-188, 700), (-190, 712), (-186, 720), (-200, 722), (-218, 716), (-219, 683), (-195, 683)])),
    (MEADOW, Polygon([(-159, 641), (-157, 655), (-150, 673), (-143, 688), (-136, 700), (-127, 712), (-119, 722), (-110, 735), (-103, 744), (-96, 752), (-88, 735), (-94, 700), (-98, 692), (-105, 680), (-117, 668), (-130, 660), (-143, 657), (-143, 642)])),
]
# Bare rock between the road and the offices.
ROCKS = [[(-154, 647), (-147, 650), (-141, 671), (-146, 677), (-151, 664)], [(-119, 671), (-112, 676), (-110, 690), (-112, 702), (-104, 716), (-99, 733), (-107, 735), (-119, 718), (-133, 703), (-139, 692), (-124, 696), (-118, 684)]]
FLOORS = []       # boarded terraces: {"o": outline, "y": height, "holes": [[x, z, r], ...]}
# (foot, top, width, steps), laid on the ground as surveyed: up to the church's terrace from the footway, and from the street in two runs.
STAIRS = [((-105.65, 72.25), (-108.86, 70.4), 4.5, 7), ((-103.58, 59.99), (-104.8, 61.94), 1.6, 8), ((-105.55, 63.13), (-106.18, 64.14), 1.6, 3)]
BLOCK = [[(-107.2, 59.9), (-105.22, 60.74)], [(-103.33, 61.53), (-100.8, 62.6), (-104.9, 69.95), (-107.85, 68.26)], [(-110.15, 72.46), (-107.2, 74.15), (-108.2, 75.9), (-121.3, 82.6)],
         [(-102.8, 63.05), (-101.59, 63.75), (-102.14, 64.7), (-103.35, 64.0), (-102.8, 63.05)],  # the mast of its bells
         [(421.8, 967.0), (423.6, 970.4), (418.1, 973.3), (416.3, 969.9)]]  # lines that stop people: the wall of that terrace, the mast, and the south porch of Tamminiemi (`tamminiemi` in munkki/landmarks.ts)
NO_CUTS = [list(Polygon(_terrace).buffer(2.5).exterior.coords)]  # steps in the survey that get no wall by rule: the terrace has its own, and the rule laid a second one across its stairs
# The white wall round the yard of the Aalto house, with its gateway (aerial photo, photographs).
BARRIERS = [{"k": "wall", "m": "render", "h": 2.1, "p": [[48.0, 145.6], [51.6, 139.0], [55.9, 140.3], [55.8, 141.1], [56.6, 141.3]]}, {"k": "wall", "m": "render", "h": 2.1, "p": [[58.4, 141.8], [58.8, 141.3], [63.6, 142.6], [63.5, 143.4], [65.4, 144.0], [65.6, 143.4], [69.4, 144.4], [66.4, 148.0]]}]
REDRAWN = {}      # ways mapped wrong: id -> (points, width)
ENDED = {33282522: 6}  # ways that end sooner than mapped: how many points stay. A drive that was linked to the yard below through a wall of 3 m
MOVED = {}        # streets drawn beside themselves: id -> (x, z, share at the first point, at the last)
BORES = [         # ways through banks: (their numbers in OpenStreetMap, clear width)
    ([385796113, 1196555235], 7.0),  # cycleway and pavement below Paciuksenkatu
    ([25761368], 8.0),  # cycleway below Huopalahdentie; the map gives the width
]
# Left out: 4234714 below Turunväylä at [-494, -487], which the map has as being built and so not open.
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()
# The footbridge over Huopalahdentie and its stairs: about to be pulled down, says a note in the map; people cross at a crossing 50 m further north.
GONE = [(-1008, -336), (321, 661), (742, 992), (453, 863), (1179, -476)]  # houses still on the map where the city's photo shows none: a point in each
SHUT = {25779205, 28717613, 28717615, 28717550, 28717617, 622564943, 1299695120, 903429467, 33282519}  # the last: the outline of a paved yard, which ran along the top of its wall; before it a corridor below ground between two houses, with no bank over it, a trodden line on the grass between two carriageways, and stepping stones across the garden of a block of flats
# Roofs as the city's aerial photo shows them; the map has neither shape nor cover.
_plank, _log = {"k": ["felt", "#8f8779"], "m": "wood", "c": "#75624c"}, {"k": ["felt", "#6d675c"], "m": "wood", "c": "#6b5844"}
FACTS = [
    # The towers of Munkkiniemen portti: one pink under copper, one ochre under red sheet (photographs of HAM, the aerial photo).
    (456, 191, {"r": "hipped", "k": ["sheet", "#b5655c"], "c": "#d3b05f"}), (476, 143, {"r": "hipped", "k": ["copper", "#7fae9b"], "c": "#d9bdb8"}),
    # Huts of the Iron Age village on Pukkisaari: grey planks and logs.
    (295, 1116, _plank), (284.5, 1127, _plank), (299, 1108, _plank), (309.5, 1116, _log), (277, 1120.5, _log),
    (461, 733, {"r": "hipped", "k": ["sheet", "#59636a"]}),  # Meilahti manor
    (463, 712, {"r": "hipped", "k": ["sheet", "#5b656b"]}),  # its dance pavilion
    (-374, -78, {"r": "hipped", "k": ["tile", "#8f5a44"]}),  # the Orthodox church
]
