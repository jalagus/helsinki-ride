"""The ground around the Lauttis shopping centre, which has two levels.

The square on Lauttasaarentie lies about four metres above Otavantie and
Kauppaneuvoksentie, and drops to them at walls and stairs. One height per grid
corner cannot hold that, so the upper level is an outline with heights of its own.
Positions are from the city's survey and OpenStreetMap.
"""

from shapely.geometry import LineString, MultiLineString, Polygon

# The shopping centre and the metro hall as people meet them at the ground: the homes above reach further out.
MALL = [(67.9, -304.2), (53.9, -301.9), (53.3, -301.8), (52.4, -301.6), (53.8, -293.3), (55.26, -284.9), (53.4, -284.7), (51.5, -284.5), (49.8, -283.8),
        (47.8, -282.6), (46.5, -280.7), (45.6, -278.2), (45.5, -275.7), (46.1, -273.2), (47.2, -271.4), (48.7, -270.0), (50.5, -269.1), (52.6, -268.6),
        (55.0, -268.6), (56.7, -269.1), (59.1, -270.8), (59.8, -267.1), (86.7, -261.5), (96.8, -263.4), (121.8, -267.8), (121.4, -270.0), (121.1, -271.8),
        (126.7, -272.7), (124.2, -286.5), (121.8, -299.9), (120.2, -309.0), (119.8, -311.4), (119.4, -314.2), (124.0, -315.1), (163.6, -321.9), (159.8, -340.4),
        (107.3, -331.2), (107.5, -330.5), (105.6, -330.2), (102.7, -329.7), (89.6, -332.1), (74.3, -335.3), (69.4, -312.0), (68.5, -307.5)]
PYLON = [(59.75, -337.5), (58.81, -332.85), (61.26, -332.35), (62.2, -337.02)]
BED = [(58.5, -338.4), (57.5, -332.2), (61.9, -331.3), (63.1, -336.6)]  # planting round the sign
TERRACES = [(59.3, -324.35), (54.9, -323.9), (53.2, -314.2), (57.3, -314.9), (58.3, -319.2)]  # planting beside the steps

# Walls along the edge of the upper level, west and east of the building.
WEST = [(59.31, -324.35), (58.3, -319.2), (57.3, -314.9), (53.2, -314.2), (53.8, -310.4), (54.2, -308.0), (52.3, -307.7), (53.3, -301.8), (52.4, -301.6), (53.8, -293.3)]
EAST = [(121.8, -299.9), (125.2, -300.5), (130.4, -301.2), (130.8, -303.1), (133.4, -303.5)]
FAR = [(172.9, -308.8), (224.5, -318.0)]
STEPS_TOP = [(60.6, -331.1), (59.31, -324.35)]
UPPER = Polygon([(58.5, -342), BED[0], BED[1], (60.6, -331.6)] + STEPS_TOP + WEST[1:] + [(60, -297), (118, -304)] + EAST + [(150, -303), (170, -306)] + FAR + [(224.5, -330), (170, -330), (150, -345)])
# Where the levels part, also under the building.
EDGE = MultiLineString([[BED[0], BED[1], (60.6, -331.6)] + STEPS_TOP + WEST[1:] + [(60, -297), (118, -304)] + EAST, FAR])
MALL_AREA = Polygon(MALL)

# Stairs: middle of the foot and of the top, width, number of steps.
STAIRS = [((55.85, -328.55), (59.95, -327.73), 6.9, 11), ((125.45, -287.4), (123.4, -300.25), 2.5, 27), ((132.35, -297.6), (131.85, -303.25), 1.9, 20)]
# The survey is of the stairs, planting or a wall here, not of either level.
NEIGHBOUR = Polygon([(135.47, -291.49), (174.84, -298.43), (172.84, -309.87), (146.0, -305.13), (145.34, -308.94), (132.81, -306.71)])
UNSURE = MALL_AREA.buffer(2.5).union(Polygon([(120, -301), (131, -301), (131, -271), (120, -271)])).union(NEIGHBOUR.buffer(0.7)).union(Polygon(BED)).union(Polygon(TERRACES)).union(EDGE.buffer(2)).union(LineString([a for a, *_ in STAIRS[:1]] + [STAIRS[0][1]]).buffer(4.5))
for _a, _b, _w, _ in STAIRS[1:]:
    UNSURE = UNSURE.union(LineString([_a, _b]).buffer(_w / 2 + 1))
MAPPED_WALLS = EDGE.buffer(1).union(MALL_AREA.boundary.buffer(1)).union(Polygon(TERRACES).buffer(1)).union(Polygon(BED).buffer(0.5))

# What people cannot walk through besides the building: walls with a drop behind them, planting, the sides of stairs.
BLOCK = [WEST, EAST[1:4], FAR + [(224.5, -323.0)], BED + BED[:1], TERRACES + TERRACES[:1], [(127.2, -287.7), (125.2, -300.5)], [(131.35, -297.6), (130.8, -303.1)]]
# Boxes with small pines along Otavantie; the city's tree register has most of them.
PLANTERS = [(53, -341.5), (57.4, -340.4), (52.2, -337.5), (50.9, -331.5), (49.6, -324.3), (47.5, -314.5), (45, -302.7), (43.2, -293.9), (40.4, -280.2), (38.8, -272.4)]


def sides(x, z, r=0.75):
    return [(x - r, z - r), (x + r, z - r), (x + r, z + r), (x - r, z + r), (x - r, z - r)]


BLOCK += [sides(x, z) for x, z in PLANTERS]

# No green here: what the city's drawing leaves open in front, along Otavantie and behind the building is paved too (aerial photo of 2026).
PAVED = [Polygon([(50, -346), (160, -346), (163.6, -322), (119, -300), (60, -264), (40, -266), (40.5, -275), (46, -315)]),
         Polygon([(119, -317), (163.6, -323), (180, -325.5), (180, -311), (173, -309.5), (133.4, -303.5), (125.2, -300.5), (120, -299.7)])]
# Paved with stone slabs all over; the city's drawing leaves parts of it out.
SQUARE = [Polygon([(63.1, -338), (74.3, -335.5), (69.4, -312), (67.9, -304.2), (54, -302), (54.2, -308), (53.2, -314.2), (57.3, -314.9), (59.3, -324.35), (60.6, -331.1)])]
SQUARE += [Polygon(sides(x, z, 1.2)) for x, z in PLANTERS]
