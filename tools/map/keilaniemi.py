"""Keilaniemi and Karhusaari, the part of Otaniemi's map south of z = 180: what is set by hand there, in metres of that map. `otaniemi.py` adds everything here to its own; any name from the list at the end may be added."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon

# Name for the building at a point, chosen in src/world/keilaniemi/names.ts: (name, x, z). The offices are drawn on what the city has measured: see keilaniemi_roofs.py, which prints the points.
NAMES = [
    ("Finago Tower", 207, 728), ("Kone Building", 91, 1040), ("Keilasatama 5", 173, 960), ("Keilaniemen Portti", 14, 1025), ("Keilaniementori 3", 266, 711), ("Keilalampi", 164, 827), ("Karhusaaren huvila", 470, 1587),
    ("Keilaranta 1, torni", 205.5, 620), ("Keilaranta 1, siipi", 235.7, 596.2), ("Keilaranta 3", 299.4, 563.4), ("Keilaranta 5", 353.7, 546), ("Keilaranta 7", 403.9, 530.4), ("Keilaranta 9", 515.2, 549.9),
    ("Keilaranta 4", 294.7, 469.7), ("Keilaranta 6", 353.6, 453.8), ("Keilaranta 8", 411.7, 413.2), ("Keilaranta 10", 395.9, 297.9), ("Keilaranta 12", 357.9, 315),
    ("Keilaranta 14", 312.3, 356.4), ("Keilaranta 14, pohjoinen", 326, 330.3), ("Keilaranta 16", 246.2, 398.4), ("Keilaranta 16, itäinen", 277.6, 364.6), ("Keilaranta 18", 204.2, 424.9), ("Keilaniementie 10", 116.7, 508.3),
    ("Keilaranta 13", 538.6, 381.4), ("Keilaranta 15", 533.9, 337.1), ("Keilaranta 17", 522.1, 292.3), ("Keilaranta 19", 523.1, 247.5), ("Keilaranta 21", 565.2, 231.3), ("Keilaranta 23", 609.3, 226.9), ("Keilaranta 11", 492.8, 428.9),
    ("Miestentie 5", 175.8, 296.7), ("Miestentie 7", 213.8, 291.5), ("Miestentie 9", 245, 265.5), ("Miestentie 3", 104.3, 350.3),
    ("Keilaniemen metroasema, etelä", 91, 716.7), ("Keilaniemen metroasema, pohjoinen", 132.5, 617.7), ("Keilaniemen sähköasema", 100.3, 847.8), ("Keilaterassi, länsi", 126.8, 762.1), ("Keilaterassi, itä", 163.3, 713.2),
    ("Keilalahdentie 2", 76, 1137.3), ("Keilalahdentie 4", 92.3, 1301.5), ("Keilalahdentie 6", -20.2, 1244.3), ("Keilaranta 10, kansi", 418.3, 303), ("Keilaranta 12, kansi", 358.3, 348.7),
]
# Outlines and heights instead of the map's, by those names: Espoo's building register, and the pages named in src/areas/keilaniemi.ts.
_portti = [(5.8, 1022.2), (0.3, 1044.5), (-1.5, 1049.5), (-30.6, 1103.6), (-29.5, 1105.5), (-22.1, 1098.6), (-3.9, 1079.1), (7, 1067.4), (14.2, 1059.5), (19.6, 1053.5), (21, 1051.2), (32.1, 1006.9), (40.2, 976.6),
           (58.2, 957), (59.6, 954.4), (60.2, 951.5), (60, 948.6), (58.9, 945.9), (57.3, 943.5), (55, 941.6), (52.3, 940.3), (49.4, 939.9), (46.4, 940.3), (43.7, 941.4), (41.3, 943.4), (23.1, 963.1), (20.2, 967.2), (18.2, 972.1), (13.7, 990.3)]
OUTLINES = {
    "Finago Tower": {"h": 83.6, "f": 20}, "Kone Building": {"h": 72.6, "f": 18, "p": [[93.38, 1020.53], [77.28, 1026.9], [89.27, 1057.04], [105.36, 1050.63]]}, "Keilasatama 5": {"h": 45, "f": 9}, "Keilalampi": {"h": 16.1, "f": 4}, "Keilaniemen sähköasema": {"p": [[round(x, 2), round(z, 2)] for x, z in Point(105.5, 847).buffer(12.1, quad_segs=8).exterior.coords[:-1]], "h": 9},
    "Keilaniemen Portti": {"p": [list(q) for q in _portti], "h": 56, "f": 16, "y": 2026}, "Keilaniementori 3": {"p": [[264.6, 722.9], [281.3, 716.3], [271.6, 691.8], [246.0, 701.9]], "h": 52, "f": 15, "y": 2026},
}
PITS = []         # buildings in the data that are not: a point in each
DUG = [           # ground that was a building site when the survey was flown, or that it does not show: (outline, [(x, z, height), ...])
    ([(141.2, 737), (158, 736), (153.5, 741.5), (151.4, 747.5), (153.6, 753.5), (159.5, 760), (155.5, 764.5), (141.3, 749.3)], [(142, 738, 7.35), (142, 748, 7.45), (155, 737, 7.4), (146.5, 743.5, 8.55), (147.5, 750, 8.6), (153, 758, 8.1), (151.4, 746, 7.6), (156, 763, 7.4)]),
    # The quay goes on level beneath Keilasatama 5, as far as the dark hall on its ground floor.
    ([(142, 899.3), (153.5, 894.7), (204.6, 1013.4), (193.2, 1018)], [(154, 897, 2.3), (175, 950, 2.35), (197, 1005, 2.25), (145, 905, 2.4), (167, 958, 2.4), (188, 1010, 2.35)]),
]
KETTLE = None
MAPPED_WALLS = LineString([(78.36, 536.16), (80.03, 522.49), (83.97, 501.23)]).buffer(0.6)  # the edge of a pit that has been filled in
OWN_FENCES = {61430537, 582688096}  # ids of ways in OpenStreetMap that are drawn by hand: the rail of tubes along the southern shore path, see BARRIERS
OWN_YARDS = []            # outlines within which nothing is furnished by rule
CLEAR = [(11.4, 1057.5, 6.5), (68.7, 980, 1), (65.7, 987.3, 1)]  # room to keep free of trees: (x, z, radius). Pines that made way for Keilaniemen Portti, and two trees on its stairs
TREES = []        # (x, z, kind, height, crown radius)
_GRAVEL, _PAVER, _PLANTS, _WOOD = 5, 4, 11, 15
GROUND = [        # (surface class, outline), later ones on top. After the city's photo of 2026
    # Cleared sites where houses are still to come: between the wall of the park and the metro, and on the filled ground by the sea.
    (_GRAVEL, Polygon([(78, 540), (92, 566), (108, 566), (136, 552), (143, 562), (138, 580), (112, 632), (107, 647), (62, 648)])), (_GRAVEL, Polygon([(60, 664), (86, 671), (92, 684), (66, 741), (84, 750), (86, 772), (70, 798), (67, 815), (66, 842), (58, 868), (40, 888), (4, 890), (22, 820), (30, 782), (46, 712)])),
    (_GRAVEL, Polygon([(230, 768), (246, 745), (250, 726), (284, 718), (274, 690), (247, 700), (236, 676), (262, 652), (298, 652), (292, 668), (302, 700), (318, 770), (331, 790), (320, 832), (300, 842), (276, 856), (232, 850), (214, 790)])), (_GRAVEL, Polygon([(156, 884), (190, 872), (232, 856), (278, 860), (276, 864), (230, 860), (158, 888)])),
    (_GRAVEL, Polygon([(214, 452), (236, 444), (268, 432), (278, 452), (294, 502), (240, 523), (232, 516)])),
    # Keilaniementori: slabs of stone from the street to the tower, beds of grasses, and a low hill of boards.
    (2, Polygon([(139.4, 692.6), (129.4, 721.5), (124.3, 734.3), (109, 770.3), (114.7, 772.2), (124.9, 748), (127.7, 741.6), (130.2, 736.1), (133.5, 728.4), (139, 715.4), (151, 688), (147, 687)])),
    (_PAVER, Polygon([(152, 687), (160, 688), (180, 688), (187, 706), (193, 722), (204, 762), (196, 772), (158, 768), (126.6, 749), (129.6, 742.2), (131.6, 736.7), (134.9, 729), (140.7, 716.2)])),
    (_PLANTS, Polygon([(150.5, 687.5), (140.5, 711), (151, 714.5), (154, 707), (152.5, 691)])), (_PLANTS, Polygon([(136, 727), (140, 716), (147, 724), (146.5, 728)])), (_PLANTS, Polygon([(181, 735.5), (186.5, 730.5), (193, 739), (188, 742)])), (_PLANTS, Polygon([(155.5, 766), (162, 760.5), (167.5, 760.5), (167, 766)])),
    (_WOOD, Polygon([(140.7, 736.5), (158, 735.5), (163, 735.5), (156, 741), (152, 742.5), (150.8, 748), (153, 754), (160, 760.4), (155.5, 765.5), (140.8, 749.5)])),
]
FLOORS = []       # boarded terraces: {"o": outline, "y": height, "holes": [[x, z, r], ...]}
STAIRS = []       # (foot, top, width, steps), laid on the ground as surveyed
BLOCK = []        # lines that stop people
REDRAWN = {}      # ways mapped wrong: id -> (points, width)
MOVED = {}        # streets drawn beside themselves: id -> (x, z, share at the first point, at the last)
BORES = [         # ways through banks: (their numbers in OpenStreetMap, clear width)
    ([27310928, 17486333], 9.0),  # Karhusaarenpiha and its pavement, below Länsiväylä
    ([17486331], 4.4),  # path below Länsiväylä on Karhusaari
]
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()

# These may be left out altogether; what they hold is described where they are read (search the tools for the name).
SHUT = {132848898, 196902750, 1066671646}  # corridors of glass between the parts of Nokia House, mapped as footbridges, and the gangway to the raft
# The raft with the padel court is no land, though survey and register have it so (`raft` in src/world/keilaniemi/places.ts).
STRAITS = [([(549.4, 321.7), (584, 318.9)], 8.8)]
FACTS = [         # what small houses are clad in: (x, z, {field: value})
    (203, 561, {"m": "metal", "c": "#3b4246"}), (192, 584, {"m": "metal", "c": "#34383a"}), (126, 806, {"m": "metal", "c": "#8b9193"}), (107, 803, {"m": "metal", "r": "flat", "c": "#33383a"}), (121, 624, {"m": "metal", "c": "#33383a"}),
    (403, 1547, {"m": "wood", "c": "#d3c39c"}), (453, 1561, {"m": "plaster", "c": "#8a8378"}), (195, 1558, {"m": "metal", "c": "#2f3335"}), (433, 1594, {"m": "wood", "c": "#7a3a2c"}), (169, 1521, {"m": "wood", "c": "#b9ab86"}),
    (315, 1406, {"h": 3, "m": "wood", "c": "#7d6a55"}), (289, 1396, {"h": 3, "m": "wood", "c": "#8d7a62"}), *[(x, z, {"n": "Laguuni", "h": 3, "m": "wood", "c": "#8d7a62"}) for x, z in [(333, 1386), (347, 1386.8), (355, 1375), (367, 1373), (373, 1358.8), (374, 1361)]],  # those on the jetty: `lagoon` in places.ts
    # Sheds, a stair and shelters of steel with flat roofs; the rest are huts of wood.
    *[(x, z, {"m": "metal", "r": "flat", "c": c}) for x, z, c in [(24, 790, "#6f7678"), (-11, 904, "#777e80"), (23, 730, "#3a3f42"), (20, 823, "#6f7678"), (94, 1178, "#8d979b"), (-45, 1187, "#8d979b"), (118, 863, "#7d8385"), (161, 668, "#9aa5a8"), (346, 613, "#c9a63a"), (291, 525, "#a5673a")]],
    (210.5, 756, {"h": 6.4, "m": "metal", "r": "flat", "c": "#8f9698"}),  # a shaft of air at the foot of Finago Tower, 13.8 m above the sea in the city's data
]
# The wall of concrete that holds the park over the ring road, straight from end to end: the survey is from the time it was built.
_WALL = [(75, 545, 14.7, 6.0), (68.5, 600, 14.7, 6.1), (60, 650, 14.4, 6.2), (49, 700, 14.0, 6.35), (38.5, 750, 13.8, 6.9), (24.5, 805, 13.4, 7.0), (12, 852, 12.8, 6.3)]  # x, z, height above it and below it
DUG = DUG + [([(x + 1.7, z) for x, z, *_ in _WALL] + [(x - 8, z) for x, z, *_ in _WALL[::-1]], [(x - d, z, top) for x, z, top, _ in _WALL for d in (0, 6)]),
             ([(x, z) for x, z, *_ in _WALL] + [(x + 14, z) for x, z, *_ in _WALL[:1:-1]] + [(88, 646), (102, 600), (116, 566), (104, 548)], [(x + d, z, foot) for x, z, _, foot in _WALL for d in (2, 12)] + [(95, 600, 6.1), (104, 566, 6.1), (92, 550, 6.0)])]
MADE = [[(x + 18, z) for x, z, *_ in _WALL] + [(x - 9, z) for x, z, *_ in _WALL[::-1]]]
# The wall below the parking deck of Keilasatama, with the promenade and a row of eight trees at its foot.
# Its rail ends at a corner, (170.9, 1021.5), from which a stair of 28 steps climbs between the wall and the hall of Keilasatama 5 (kanta:Rakenne 701130 and 808360).
def _exact(points):
    """Heights to give `made_good`, which takes a soft mean of all, so that its ground passes through these."""
    k = np.array(points, float)
    w = 1 / ((k[:, None, 0] - k[None, :, 0]) ** 2 + (k[:, None, 1] - k[None, :, 1]) ** 2 + 4.0)
    return [(float(x), float(z), float(y)) for (x, z, _), y in zip(points, np.linalg.solve(w / w.sum(1, keepdims=True), k[:, 2]))]


_UP = lambda s, o: (170.5 - 0.368 * s + 0.93 * o, 1020.2 - 0.93 * s - 0.368 * o)  # metres up the stair, and from the wall towards the hall
DUG = DUG + [([(105, 1046), (171.6, 1019.2), (167.8, 1009.6), (102.4, 1036)], [(103, 1040, 6.85), (134, 1027.5, 6.83), (165, 1015, 6.8), (105, 1046, 6.8), (136, 1033.5, 6.8), (169, 1020, 6.8), (167, 1012, 6.95)]),
             ([(104.6, 1045), (170.6, 1020.6), (175.6, 1018.4), (172.6, 1009.8), (193, 1001), (204.6, 1013.4), (202, 1022.5), (180, 1031), (107.6, 1052.4)],
              [(106, 1048, 2.9), (138, 1035, 2.85), (169, 1023, 2.85), (107, 1052, 2.6), (139, 1039, 2.6), (170, 1026.5, 2.6), (174, 1021, 2.75), (178, 1019, 2.7), (178, 1026, 2.6), (188, 1024, 2.4), (198, 1019, 2.3), (185, 1010, 2.5), (176, 1012, 2.6)]),
             ([_UP(-1.6, -0.4), _UP(9.6, -0.4), _UP(9.6, 5.4), _UP(-1.6, 5.4)], _exact([(*_UP(s, o), 2.86 + 4.21 * min(max(s / 9.25, 0), 1)) for s in (-1.6, 0.4, 2.7, 5, 7.3, 9.4) for o in (0.4, 3.6)]))]
MADE = MADE + [[(100, 1036), (165, 1010), (178, 1006), (182, 1024), (108, 1054)]]
TREES = TREES + [(x, z, "leaf", 5.5, 2.3) for x, z in [(111, 1048), (120, 1044.5), (128.5, 1041), (136.5, 1037.7), (145, 1034.3), (153.5, 1030.9), (162, 1027.5), (169.8, 1024.8)]]
# Länsiväylä over Karhusaarenpiha: the survey leaves the bridges out, so the road is carried across from its two sides.
_SIDES = [(224.2, 1421, 5.42, 244.2, 1427, 5.34), (221.9, 1429, 5.25, 241.9, 1435, 5.29), (219.6, 1437, 4.88, 239.6, 1443, 4.83), (217.3, 1445, 4.70, 237.3, 1451, 4.71), (215, 1453, 5.12, 235, 1459, 4.7), (212.7, 1461, 4.84, 232.7, 1467, 4.5)]
DUG = DUG + [([(225.6, 1417.6), (245.6, 1423.4), (231.6, 1471.6), (211.6, 1465.8)], [p for a, b, c, d, e, f in _SIDES for p in ((a, b, c), (d, e, f))])]
# The path that dives under Länsiväylä on Karhusaari: earth over the whole of its bore, so that both mouths stand in upright walls.
_AT = lambda s, t: (425.8 - 0.357 * s + 0.934 * t, 1490.3 + 0.934 * s + 0.357 * t)
DUG = DUG + [([_AT(2.5, -5), _AT(36, -5), _AT(36, 5), _AT(2.5, 5)], [(*_AT(s, t), y) for s, y in [(3, 4.75), (10, 5.0), (20, 5.2), (30, 5.15), (36, 5.0)] for t in (-4, 4)])]
# Keilaniementie 10 was a pit when the survey was flown. Heights measured by the city in 2022 (kerbs, walls and stairs of its base map): a terrace level with the park, a strip a metre lower along the house, and the court to the east by the street.
_TERRACE = Polygon([(75, 544), (76.5, 539.5), (81, 537.5), (84.5, 531.5), (88, 531), (98.5, 533), (114.3, 536.5), (126.5, 531.5), (124.2, 535.2), (119.4, 545.4), (116, 546.6), (110.6, 549), (107.2, 553), (105, 557.6), (101.4, 566.6), (92, 562.6), (85, 557.4), (86, 546)])
_LOW = Polygon([(83.7, 531.5), (85, 520), (86, 513.5), (89, 503), (90.5, 496), (99, 491), (102, 494), (94, 514), (98.5, 528.5), (114, 535), (136, 525.5), (138, 527), (126, 533.3), (123, 539.5), (116, 542.4), (99.5, 535.8), (93.8, 533.4), (88, 531.5)])
_STREETSIDE = Polygon([(98, 486), (107, 485.5), (118, 486), (131, 490), (142, 494), (155, 508), (160, 520), (158, 545), (151, 548), (150, 566), (142, 582), (136, 579), (138, 553), (126, 546.2), (118.6, 545.6), (125.3, 533.2), (136, 528), (148, 522), (148.5, 515), (128, 503.5), (100, 493)])
DUG = DUG + [
    # The lawn and the path beside it, where a trench of the pit is left in the survey.
    ([(74.5, 499), (79, 489.5), (89, 485.8), (99, 485.2), (103, 491), (94.5, 513), (91, 531), (84, 535), (80, 539), (74.5, 541)], [(76, 499, 14.6), (78, 497, 14.3), (84, 494, 13.9), (90, 492, 13.4), (88, 487, 13.5), (95, 486, 13.0), (101, 486, 12.5), (93, 493, 12.9), (92, 497, 12.7), (90, 505, 12.6), (87, 514, 12.7), (86, 522, 13.1), (84, 532, 14.1), (82, 534, 14.2), (77, 536, 14.4), (76, 503, 14.7), (76, 512, 14.7), (76, 524, 14.7)]),
    (list(_TERRACE.buffer(1.3, join_style="mitre").exterior.coords), [(76, 542, 14.5), (81, 538, 14.3), (84, 535, 14.2), (88, 536, 13.9), (87, 546, 13.7), (86, 555, 13.65), (92, 561, 13.7), (100, 553, 13.65), (101, 565, 13.7), (104, 556, 13.65), (107, 545, 13.65), (100, 540, 13.7), (113, 543, 13.7), (118, 544, 13.7), (122, 538, 13.5), (110, 539, 13.7)]),
    (list(_STREETSIDE.exterior.coords), [(101, 486, 12.5), (107, 487, 12.1), (111, 488, 11.7), (118, 491, 11.1), (122, 493, 10.8), (130, 496, 10.1), (130, 502, 10.0), (138, 500, 9.4), (141, 501, 9.2), (145, 503, 8.8), (148, 507, 8.5), (149, 513, 8.1), (153, 510, 7.9), (157, 515, 7.5), (153, 523, 7.3), (149, 528, 7.1), (138, 528, 8.2), (140, 533, 7.0), (130, 538, 6.9), (124, 536, 7.0), (122, 545, 7.0), (131, 547, 6.9), (139, 550, 6.8), (148, 538, 6.8), (149, 542, 6.7), (156, 536, 6.8), (150, 564, 6.4), (146, 572, 6.3), (140, 578, 6.4)]),
    (list(_LOW.exterior.coords), [(84, 531, 14.0), (85, 526, 13.5), (86, 520, 13.0), (87, 514, 12.7), (89, 507, 12.6), (91, 499, 12.6), (98, 492, 12.7), (93, 529, 12.7), (99, 532, 12.8), (110, 537, 12.7), (118, 540, 12.6), (124, 535, 12.7), (130, 530, 12.7), (96, 520, 12.6)]),
    # The cleared site south of it, up to the face of the wall that carries the terrace.
    (list(Polygon([(76, 543), (90, 543), (104, 546), (117, 544), (120, 546.4), (126, 546.6), (139, 551), (146, 552), (148, 562), (146, 580), (114, 636), (92, 642), (76, 646), (78, 600)]).difference(_TERRACE.buffer(-0.6, join_style="mitre")).exterior.coords)[:-1], [(84, 552, 6.2), (90, 580, 6.2), (84, 610, 6.2), (80, 640, 6.3), (100, 640, 6.4), (114, 625, 6.5), (128, 600, 6.5), (138, 578, 6.4), (111, 605, 6.1), (112, 562, 6.4), (124, 556, 6.7), (138, 558, 6.7), (145, 566, 6.4)]),
]
_SLABS = _TERRACE.union(_LOW)
# Asphalt or slabs along the top and foot of a wall make its face concrete; between grass and gravel it would be drawn as rock.
_EDGE = [LineString([(x + 1.3, z) for x, z, *_ in _WALL]).buffer(1.0), LineString([(125, 535), (119.2, 545), (110.4, 548.6), (106.8, 552.8), (104.6, 557.4), (101.1, 566), (92.2, 562), (85.6, 557), (86.6, 545.4), (75, 543.5)]).buffer(1.2)]
_SITE = Polygon([(80, 548), (86, 561), (101, 567), (104, 557), (108, 550), (119, 546), (140, 547), (146, 560), (141, 580), (112, 602), (80, 602)])
GROUND = GROUND + [(_GRAVEL, _SITE), (_PAVER, _SLABS)] + [(13, g) for g in _EDGE]
# A shaft beside the old warehouse on Karhusaari, which would pull the bore's floor down with it.
DUG = DUG + [([(403.6, 1534.4), (409.4, 1534.4), (412.5, 1538), (412.5, 1541.5), (411, 1547), (404, 1547)], None)]
# The street below the parking deck of Keilasatama lies between two walls, and Keilalahdentie runs down beside it to the west. The national model of the ground is from before either: these are the kerbs and spot heights the city measured in 2017-2026.
_UPPER = [(84, 925, 8.4), (80.5, 942, 8.0), (75, 958, 7.5), (70, 969, 6.9), (65, 980, 6.4), (61, 983, 6.2), (57, 994, 5.7), (55, 1003, 5.5), (52, 1009, 5.3), (45, 1026, 5.1), (39, 1041, 5.0), (35, 1049, 4.9), (28, 1059, 4.8)]  # its kerb on the side of the wall
_FOOT = [(105.4, 893), (101.5, 903), (97.6, 914), (92.2, 926), (87.6, 936), (79.6, 955), (71.9, 975), (67, 986.5), (62.6, 995), (55, 1012), (47.8, 1028.5), (42.4, 1041), (33.5, 1060)]  # face of the wall between them
_DECK = [(120.9, 898), (119, 904.8), (112.3, 910.2), (110, 914), (105, 925), (100, 936), (95, 947.5), (90, 961), (85, 972), (80, 983), (75, 994), (70.6, 1005)]  # edge of the deck
DUG = DUG + [
    ([(x + 1.4, z + 0.6) for x, z in _FOOT[2:]] + [(22, 1062), (23, 1052), (34, 1010), (42, 989), (46, 978), (60, 961), (62, 950), (62, 938), (67, 926), (80, 918)], [(76, 926, 8.7), (72, 938, 8.2), (66, 953, 7.4), (64, 962, 7.2), (53, 988, 5.8), (47, 994, 5.6), (44, 985, 6.0), (42, 1008, 5.4), (36, 1012, 5.4), (31, 1041, 4.9), (25, 1050, 4.8), *_UPPER, *[(x + 5, z + 2, y - 0.1) for x, z, y in _UPPER[:9]]]),
    (_FOOT + [(43, 1061), (52, 1042), (58, 1030), (66, 1012)] + [(x + 0.6, z + 0.3) for x, z in _DECK[::-1]] + [(121.5, 891), (124, 880), (126, 870), (116, 868), (112, 880)],
     [(115, 875, 3.0), (120, 874, 3.0), (111, 882, 3.4), (122, 884, 2.8), (108, 889, 3.5), (119, 893, 2.5), (116, 900, 2.3), (106, 897, 3.6), (103, 906, 3.6), (109, 909, 3.0), (99, 914, 3.5), (89, 936, 3.5), (93, 935, 3.1), (92, 939, 3.2), (98, 934, 3.1), (84, 957, 3.0), (79, 966, 2.9), (84, 967, 2.9), (73, 975, 3.0), (64, 995, 2.6), (71, 1003, 2.9), (69, 1007, 2.9), (56, 1012, 2.7), (64, 1017, 2.8), (52, 1026, 2.7), (49, 1029, 2.7), (54, 1030, 2.7), (43, 1044, 2.7), (39, 1055, 2.8), (46, 1048, 2.7)]),
]
MADE = MADE + [[(x + 14, z + 3) for x, z in _FOOT] + [(x - 3, z - 1) for x, z in _FOOT[::-1]]]
GROUND = GROUND + [(_PLANTS, Polygon([(104.4, 890), (100.6, 903), (96.6, 914), (87.5, 915), (88, 902), (95, 888)])), (_PLANTS, Polygon([(83.5, 927), (87, 929), (78.4, 952.5), (76.8, 959), (78.6, 951)])), *[(13, LineString([(x - 0.7, z - 0.3) for x, z in _FOOT[2:-1]]).buffer(0.9))]]
# Miestentie 9: the model takes the deck for cars on its north side for ground, and drew a bank up to it. Street and yard as measured.
DUG = DUG + [([(231, 242), (247, 241.2), (268.5, 235.6), (269.6, 240), (273, 252.2), (282, 249.5), (287, 230), (262, 227.8), (234, 234.5)],
              [(236, 233, 8.9), (233, 239, 8.95), (242, 235, 8.7), (246, 239, 8.75), (250, 233, 8.7), (254, 236, 8.65), (260, 230, 8.5), (264, 234, 8.4), (269, 228, 8.3), (272, 232, 8.2), (275, 231, 8.1), (276, 236, 8.15), (273, 241, 8.0), (274, 246, 8.05), (277, 250, 8.1), (282, 240, 8.0), (284, 232, 8.0)])]
# Miestentie 5 and 7: the yard between them, with its parking, lies on a deck at 12 m, which the model leaves out; the street in front of its wall is where the kerbs are.
_YARD = [(174.5, 258.8), (186, 255.6), (206, 249.6), (225, 244.2), (232.5, 247), (235, 262), (226, 270), (206, 268), (207, 283), (183, 288), (176, 262)]
DUG = DUG + [
    ([(178, 239), (200, 235), (216, 234), (234, 233), (232, 242), (223.5, 246.4), (206, 251.6), (186, 257.4), (178, 259)],
     [(179, 241, 10.5), (187, 239, 10.2), (188, 242, 10.2), (186, 255, 10.6), (182, 254, 10.7), (195, 251, 10.2), (192, 238, 10.1), (204, 244, 9.9), (203, 236, 9.9), (210, 246, 9.6), (217, 240, 9.5), (217, 235, 9.5), (224, 243, 9.2), (227, 239, 9.1), (231, 238, 9.0), (232, 234, 9.0)]),
    (_YARD, [(178, 259, 11.9), (194, 255, 12.1), (212, 250, 12.2), (224, 247, 12.3), (231, 250, 12.3), (232, 262, 12.3), (188, 266, 12.1), (190, 272, 12.1), (187, 282, 12.1), (202, 279, 12.1), (200, 262, 12.1), (216, 256, 12.2)]),
    # Beside both entrances of the metro: the pits they were built in have been filled.
    ([(103, 634), (112, 621), (124, 606), (134, 612), (134, 634), (118, 652), (104, 652)], [(106, 634, 6.4), (112, 626, 6.5), (120, 612, 6.3), (130, 632, 6.1), (122, 646, 6.1), (112, 650, 6.1), (106, 646, 6.2), (110, 640, 6.2)]),
    ([(59, 752), (58, 736), (80, 675), (102, 676), (103, 722), (86, 745), (82, 753), (72, 757)], [(62, 752, 5.6), (62, 733, 6.0), (70, 713, 5.9), (79, 693, 5.9), (84, 680, 6.0), (96, 680, 6.4), (100, 690, 6.6), (100, 710, 6.7), (98, 726, 6.7), (88, 742, 6.8), (80, 746, 6.5), (76, 751, 6.0), (74, 725, 6.0), (66, 745, 5.9), (86, 690, 6.2), (90, 700, 6.4)]),
]
MADE = MADE + [list(Polygon(_YARD).buffer(3).exterior.coords)]
# The lane south of Keilaranta 1 ends at an upright wall, and so does the yard of Finago Tower; the cleared site lies four metres lower. The model joins them by a slope.
_LEDGE = [(221.5, 675.5), (216, 661.5), (220, 659.3), (230, 654.6), (240, 650), (248, 646.6)]
DUG = DUG + [
    ([(223, 675.5), (217.8, 662.2), (220.6, 660.7), (230.6, 656), (240.6, 651.4), (249, 647.8), (247.5, 641), (232, 647), (214, 653), (206, 662), (209, 677)],
     [(212, 656, 6.1), (215, 663, 6.5), (219, 674, 6.7), (212, 670, 6.8), (222, 656, 6.2), (225, 652, 6.1), (232, 650, 5.8), (237, 646, 5.5), (240, 648, 5.5), (247, 643, 5.4), (247, 646, 5.4)]),
    ([(x + 0.4, z + 0.5) for x, z in _LEDGE] + [(256, 652), (258, 664), (240, 684), (227, 686)], [(224, 675, 2.4), (220, 664, 2.5), (224, 660, 2.4), (232, 656, 2.3), (242, 651.5, 2.4), (249, 649, 2.5), (254, 653, 2.2), (228, 668, 2.2), (240, 664, 1.6), (252, 662, 1.5), (240, 680, 1.4), (229, 683, 2.1)]),
]
MADE = MADE + [list(LineString(_LEDGE).buffer(4).exterior.coords)]
GROUND = GROUND + [(_GRAVEL, Polygon([(x + 0.6, z + 0.8) for x, z in _LEDGE] + [(256, 652), (258, 664), (240, 686), (227, 686)])), (13, LineString([(x + 0.4, z + 0.6) for x, z in _LEDGE]).buffer(0.9))]
# South of Finago Tower the square goes on level to a wall (kanta:Rakenne 7511051); the cleared site begins at its foot, more than five metres lower.
_RIM = [(199, 773.4), (197.7, 772.2), (216.58, 764.62), (214.7, 759.8), (215.3, 758.3), (223.3, 755.1)]
DUG = DUG + [
    ([(189, 772), (197.4, 773.8), (218.4, 765.6), (217, 758.4), (223, 756.4), (222, 752), (206, 752), (200, 762)], [(195, 767, 7.2), (194, 771, 7.15), (204, 760, 7.4), (212, 763, 7.4), (206, 767, 7.35), (198, 770, 7.2), (215, 763, 7.4), (209, 754, 7.4), (213, 757, 7.4), (220, 754, 7.4)]),
    ([(200.2, 776), (198.6, 772.4), (217.3, 764.9), (215.5, 760), (216, 758.6), (224.3, 755.4), (230, 748), (246, 742), (246, 790), (216, 800), (209, 796)], [(202, 775, 1.7), (207, 770, 1.7), (217, 766.5, 1.75), (218, 760, 1.8), (226, 757, 1.8), (234, 752, 1.6), (240, 770, 1.4), (228, 775, 1.7), (214, 780, 1.8), (212, 792, 1.7), (232, 790, 1.4)]),
]
MADE = MADE + [list(LineString(_RIM).buffer(4).exterior.coords)]
GROUND = GROUND + [
    (_GRAVEL, Polygon([(199, 774), (198.4, 772.6), (217.2, 765), (215.6, 760.4), (225, 755.6), (222, 748), (226, 746), (246, 740), (250, 770), (246, 800), (224, 830), (217.6, 829), (220.8, 827.6)])),
    (_PAVER, Polygon([(191, 747), (199, 745), (206, 752), (214, 756), (215.2, 760), (216.58, 764.62), (197.7, 772.2), (189, 771), (194, 762)])),
    # Two beds of dry grass on it, and a small one by the wall.
    *[(7, Polygon(p)) for p in ([(192.9, 745), (196.9, 746.7), (202, 753.6), (201.1, 759.6), (199.7, 758.7), (194, 753)], [(204.3, 753.6), (207.7, 757), (209.4, 759.6), (212.6, 759.3), (205.7, 762.1)], [(207.7, 763.6), (214, 761), (215.5, 764.2), (210, 766.4)])],
    (13, LineString(_RIM[1:4]).buffer(0.8)),
]
# Below the ramp bridge the slip road and the path go on from one side to the other: the map leaves a gap there, as the city's base map draws nothing under a bridge.
GROUND = GROUND + [(1, Polygon([(-134, 1300.2), (-127, 1301), (-116, 1305.6), (-104, 1310.8), (-98, 1312.3), (-94, 1320.2), (-104, 1318.2), (-118, 1314), (-130, 1311), (-134, 1310.3)])),
                   (2, Polygon([(-134, 1296), (-128, 1295.9), (-118, 1290), (-106, 1290.8), (-104, 1298.4), (-112, 1301), (-118, 1300.6), (-127, 1300.2), (-134, 1299.3)]))]
# The boarded jetty of the wakeboarders in the lagoon: the city's map has it as land, so it got a lawn. Its top is that of every jetty (`TOP` in src/world/north/jetties.ts).
_JETTY = Polygon([(310.3, 1402.5), (318.9, 1398), (317.6, 1395.5), (328.45, 1390.4), (325.57, 1384.6), (336.27, 1379.23), (347, 1373.8), (357.8, 1368.5), (359.3, 1371.3), (369.4, 1366.1), (380.7, 1360.5), (383, 1364.8), (372.9, 1369.6), (374.4, 1375), (363.5, 1380), (362, 1377.2), (351.6, 1382.4), (352.9, 1385.4), (342, 1390.7), (340.7, 1387.8), (330.2, 1393.2), (319.3, 1398.8), (314, 1404)])
DUG = DUG + [(list(_JETTY.buffer(0.5, join_style="mitre").exterior.coords), [(x, z, 0.75) for x, z in _JETTY.exterior.coords[:-1]])]
GROUND = GROUND + [(_WOOD, _JETTY)]
# Terraces of slabs on the garages of Keilaranta 4 and 6, level with the street behind; the model shows the yard below them.
_ROOFS = [Polygon([(315, 409), (324.6, 443), (339.4, 482.2), (364.6, 472), (358, 465), (348, 474), (331, 432), (335, 421), (362, 411), (368, 401), (330, 404)]), Polygon([(366, 421), (372, 410), (377, 402), (384.6, 424.6), (369.4, 430.6)])]
DUG = DUG + [(list(g.exterior.coords), [(*g.representative_point().coords[0], 9.6)]) for g in _ROOFS]
MADE = MADE + [list(g.buffer(3).exterior.coords) for g in _ROOFS]


def _stair(p, q, r, s, first, last, n):
    """A flight from the city's outline of it: the two ends of its lowest and of its highest edge, their heights, and the number of steps."""
    a, b = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), ((r[0] + s[0]) / 2, (r[1] + s[1]) / 2)
    e, l = (last - first) / (n - 1), math.dist(a, b)
    return {"a": [round(a[0], 2), round(a[1], 2), round(first - e, 2)], "b": [round(b[0] + (b[0] - a[0]) / (n - 1), 2), round(b[1] + (b[1] - a[1]) / (n - 1), 2), last], "w": round(math.dist(p, q), 2), "n": n, "l": l}


# Stairs whose outlines and heights the city has measured (kanta:Rakenne 701130), where the model of the ground is too smooth to show them; drawn by `stairs` in src/world/keilaniemi/places.ts.
_FLIGHTS = [
    _stair((133.5, 728.4), (130.2, 736.1), (135.2, 729.2), (131.9, 736.8), 6.65, 7.08, 4), _stair((139.0, 715.4), (140.4, 712.1), (141.0, 716.3), (142.4, 712.9), 6.67, 7.15, 4),
    _stair((127.7, 741.6), (124.9, 748.0), (129.6, 742.4), (126.9, 748.9), 6.71, 7.2, 4), _stair((192.1, 740.0), (193.9, 744.6), (190.4, 741.2), (192.1, 745.6), 6.75, 7.2, 4),
    _stair((94.4, 532.3), (99.8, 534.6), (93.5, 534.4), (98.8, 536.8), 12.85, 13.69, 6), _stair((138.2, 527.3), (138.6, 528.5), (125.1, 532.5), (125.5, 533.5), 7.2, 12.71, 36),
    _stair((72.0, 974.5), (69.8, 973.7), (67.6, 985.9), (65.5, 985.1), 3.1, 6.25, 28),
]
FLIGHTS = [{k: v for k, v in f.items() if k != "l"} for f in _FLIGHTS]
# The last of them climbs in a cleft of the wall, from the street to the one above.
DUG = DUG + [([(68.4, 973.8), (69.5, 969.6), (77, 972), (75.3, 977.4), (73.6, 976.9), (69.4, 988), (65, 986.4)], [(73, 974, 2.98), (71.8, 971.4, 2.98), (71.4, 972.8, 2.98), (70.9, 974.3, 2.98), (69.8, 977, 3.6), (68.8, 979.8, 4.3), (67.8, 982.6, 5.0), (66.7, 985.5, 5.75)])]
KEPT = [[(65, 986.2), (67, 986.6), (67, 988.3), (65, 988.3)]]  # the landing at its top, a metre from the edge of the wall: the build would take it for a heap
DUG = DUG + [(KEPT[0], [(66, 987, 6.1), (65.5, 987.8, 6.05)])]
# Level ground at the foot and at the top of those on the square, from which the build slopes the ground between.
for _f in _FLIGHTS[:4]:
    (_ax, _az, _ya), (_bx, _bz, _yb), _w = _f["a"], _f["b"], _f["w"]
    _l = math.dist((_ax, _az), (_bx, _bz))
    _at = lambda s, t, o=(_ax, _az), u=((_bx - _ax) / _l, (_bz - _az) / _l): (o[0] + u[0] * s - u[1] * t, o[1] + u[1] * s + u[0] * t)
    DUG = DUG + [([_at(-3.4, -_w / 2 - 1), _at(1.0, -_w / 2 - 1), _at(1.0, _w / 2 + 1), _at(-3.4, _w / 2 + 1)], [(*_at(-2, 0), _ya)]), ([_at(0.2, -_w / 2 - 1), _at(_l + 3.4, -_w / 2 - 1), _at(_l + 3.4, _w / 2 + 1), _at(0.2, _w / 2 + 1)], [(*_at(_l + 2, 0), _yb)])]
# The masts of the square, and lamps along the way between the hall and the columns of Keilasatama 5.
LAMPS = [(108.6, 659.5), (130.4, 659.9), (124.3, 677), (103.8, 687.3), (174.8, 746.6), (165.3, 760), (157.6, 734.9), (139.8, 749.5), (150.3, 761), (173.9, 739.5)] + [(round(144.9 + 0.37 * v, 1), round(897.95 + 0.929 * v, 1)) for v in range(12, 125, 16)]
# Over the mouth of the tunnel in the park, between the ends of the mapped walls: without it people walk off the grass into the cutting.
BARRIERS = [{"k": "rail", "p": [[31.9, 562.8], [31.9, 565.2], [42.4, 565.2], [42.33, 564.4]]}]
# A rail of galvanised tubes between the southern shore path and its bank of stones (photos of 2024-2026), where the map says fence.
BARRIERS += [{"k": "rail", "p": [[x, z] for x, z in p]} for p in (
    [(151.3, 1350.3), (155.4, 1362.9), (157.5, 1363.8), (189.6, 1366.3), (201.3, 1367.2), (209.5, 1368.4), (215.7, 1369.8), (223.1, 1372.1), (261.4, 1385.4), (287.5, 1396.6), (294.9, 1399.7)],
    [(296.8, 1400.5), (304, 1403), (309.4, 1404.9)], [(316, 1407.2), (322, 1409.6), (373.6, 1428.2), (378, 1431.2), (380.2, 1433.5), (397.5, 1458.1), (399.8, 1460.6), (404.2, 1463.2), (440.1, 1476.3), (470.9, 1491), (514, 1512.4)])]
# How wide the other mapped flights are, from the same outlines: the map does not say.
WIDTHS = {27150896: 3.3, 552647285: 3.6, 673923176: 4.5, 718180086: 2.9, 913300755: 3.0, 913300760: 1.5, 948672047: 10.4, 948681087: 4.0, 961973618: 5.0, 1024360963: 3.9, 1066671659: 4.0}
# Banks of blasted stone between the shore path and the water, which the map paves to the edge (photo of 2026): lines along the water.
_BANKS = [
    ([(129, 1175), (137, 1191), (150, 1223), (164, 1259), (171, 1276), (177, 1291), (178, 1297), (173, 1307), (169, 1317), (173, 1321), (178, 1321), (184, 1316), (191, 1316), (200, 1319), (206, 1327), (207, 1338), (201, 1348), (191, 1352), (181, 1350), (174, 1343), (172, 1332), (165, 1328), (162, 1332), (156, 1347),
      (155, 1353), (161, 1358), (179, 1361), (201, 1363), (227, 1369), (251, 1378), (271, 1385), (288, 1392)], 3.4),
    ([(320, 1405), (339, 1412), (356, 1418), (375, 1425), (384, 1434), (395, 1450), (407, 1459), (427, 1467), (447, 1476), (472, 1489), (498, 1502), (514, 1510)], 4.2),
    ([(336, 791), (322, 750), (305, 712), (296, 692), (289, 669), (295, 657), (330, 643), (372, 627), (414, 611)], 4.6),
]
_STRIPS = [LineString(p).buffer(r) for p, r in _BANKS]
RUBBLE = [list(g.exterior.coords) for g in _STRIPS]
# The way down to the cellar of Keilaterassi: from the street to a door 1.6 m lower, between a wall that holds the garden and a lower one. The survey has a slope of
# rubble in its place, and spikes under the house. Kerbs, walls and lower edge as the city measured them.
_CELLAR_WALL = [(153.7, 686.7), (156.4, 685.6), (161.9, 689.3), (165.8, 699.1), (166.2, 700.2)]
DUG = DUG + [
    ([(152.4, 685.6), (156.5, 683.8), (163.1, 688.3), (167.2, 698.6), (167.9, 701), (166, 704), (157, 704), (155.5, 697), (154, 691)], [(155, 687, 7.6), (157, 694, 7.6), (160, 690.5, 7.7), (160.3, 693, 7.7), (162, 696.7, 7.7), (160.6, 699.7, 7.52), (165.7, 699.6, 7.48), (158, 702, 7.55), (164, 702.5, 7.5)]),
    ([(151, 678), (169, 675.5), (168.2, 683.5), (164.5, 688), (161.8, 689.9), (156.3, 686.1), (152.6, 687.4), (150.5, 686.5)], [(158.5, 685, 6.32), (156.4, 684.8, 6.35), (153, 685.5, 6.32), (153, 681, 6.2), (160, 681, 6.2), (166, 680, 6.2), (162, 688, 6.18), (161.5, 685.5, 6.22), (166.5, 683.5, 6.22)]),
    ([(161.4, 689.0), (165.3, 699.2), (167, 704.5), (176, 701), (173.7, 696.2), (169.4, 685.6), (168, 682), (163, 686)], [(163.2, 689.6, 6.05), (168, 685.5, 6.05), (164.9, 693, 5.65), (170, 690.6, 5.65), (166.2, 696.4, 5.15), (171.6, 694.1, 5.15), (167, 699.7, 4.62), (173, 697.3, 4.62), (170, 698.5, 4.62), (168, 702.5, 4.6), (174, 700.2, 4.6)]),
]
_CELLAR = Polygon([(162.2, 689.4), (166.6, 700.4), (173.6, 697.7), (168.6, 685.6), (165.5, 686.4)])
MADE = MADE + [list(_CELLAR.buffer(1.8).exterior.coords)]
GROUND = GROUND + [(13, _CELLAR), (13, LineString([(x - 0.35, z + 0.5) for x, z in _CELLAR_WALL[1:4]]).buffer(0.55))]
# Stones upon stones, with gravel in the gaps: nothing grows between them (`rubble` in src/world/boulders.ts).
GROUND = GROUND + [(_GRAVEL, g) for g in _STRIPS]
# The round fill off Nokia House is a deck of pale concrete.
GROUND = GROUND + [(_PAVER, Point(189, 1333.6).buffer(14.6))]
# Pines and alders on the islet in Keilalahti, where no tree was measured: outline and mean height.
WOODS = [([(364, 1312), (378, 1309), (392, 1322), (404, 1341), (418, 1348), (428, 1362), (430, 1380), (412, 1392), (396, 1380), (386, 1358), (374, 1334)], 9)]
# BANKS BARRIERS BASE FACTS FLIGHTS KERBLESS LAMPS MADE NO_CUTS NO_LAMPS OWN_PLOTS OWN_STEPS PLAYED ROCKS RUBBLE RUNWAYS SHORTEST SHUT STRAITS TRACK_LINES WIDTHS WOODS
WHOLE = {n for n, *_ in NAMES}  # their models draw the whole building, whatever parts it has in the data
