"""The ground around Lauttasaari manor: a garden terrace held up by stone walls, with steps down to Otavantie.

Same parts as in lauttis.py. Positions are from OpenStreetMap, the city's survey and its aerial pictures.
"""

import math

from shapely.geometry import LineString, MultiPoint, Polygon

HOUSE = [(-9.8, -213.8), (-24.2, -197.3), (-22.4, -195.7), (-24.7, -193.1), (-16.8, -186.4), (-14.6, -189.0), (-13.3, -187.8), (1.0, -204.2)]
# Foot, top, width, number of steps: to the terrace, from the garden to the yard, the gate on Otavantie, and the red villa's gate.
STAIRS = [((4.6, -186.3), (2.0, -188.7), 3.4, 10), ((-31.2, -197.1), (-27.9, -200.5), 1.9, 17), ((9.9, -178.8), (8.0, -181.0), 3.2, 6), ((-13.75, -270.5), (-13.6, -267.3), 1.5, 6)]


def edges(a, b, w):
    """Left and right corner of the foot, then of the top."""
    l = math.dist(a, b)
    nx, nz = -(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2
    return [(round(x + s * nx, 2), round(z + s * nz, 2)) for x, z in (a, b) for s in (-1, 1)]


FRONT, YARD = edges(*STAIRS[0][:3]), edges(*STAIRS[1][:3])
FRONT.sort(key=lambda p: p[1]), YARD.sort(key=lambda p: p[1])
EAST = [(-5.9, -218.6), (11.0, -204.0), (3.7, -195.9), (4.0, -194.1), (3.8, -192.3), (3.15, -189.95)]
SOUTH = [(0.85, -187.45), (-0.1, -186.8), (-2.1, -186.0), (-4.2, -186.3), (-4.7, -186.6), (-8.4, -182.8), (-12.4, -186.5), (-13.4, -187.9)]
YARD_SIDE = [(-24.2, -197.3), (-27.2, -199.85)]
WEST = [(-28.6, -201.15), (-31.4, -203.6), (-41.2, -212.1), (-40.5, -216.8), (-29.1, -230.2), (-19.9, -222.1)]
RING = EAST + SOUTH + [(-15.0, -190.5), (-22.6, -197.0)] + YARD_SIDE + WEST
UPPER = Polygon(RING + [(-13, -220)])
EDGE = LineString(RING)
UNSURE = Polygon(HOUSE).buffer(1.5).union(EDGE.buffer(1.3)).union(LineString(STAIRS[0][:2]).buffer(2.2)).union(LineString(STAIRS[1][:2]).buffer(1.5))
MAPPED_WALLS = EDGE.buffer(1.3).union(LineString([(-9.9, -213.8), EAST[0]]).buffer(0.5))
BLOCK = [[(-9.9, -213.8)] + EAST, SOUTH, YARD_SIDE, WEST]
for _a, _b, _w, _ in STAIRS[:2]:
    c = edges(_a, _b, _w)
    BLOCK += [[c[0], c[2]], [c[1], c[3]]]
POOL = (-28.3, -214.5)
BLOCK.append([(round(POOL[0] + 1.6 * math.cos(k * math.pi / 5), 2), round(POOL[1] + 1.6 * math.sin(k * math.pi / 5), 2)) for k in range(11)])
# The walled garden is gravel, with stone slabs round the pool.
GARDEN = Polygon([(-20.2, -221.6), (-29.1, -229.4), (-39.9, -216.6), (-40.5, -212.4), (-31.2, -204.4), (-24.3, -198.0), (-10.2, -214.2), (-13.5, -219)])
SLABS = Polygon([(-29.2, -221.8), (-22.8, -215.8), (-28.4, -209.4), (-34.4, -215.4)])
# Park trees seen from the air but missing from the city's register: x, z, kind, height.
TREES = [(0.6, -182.4, "leaf", 16), (10.4, -219, "leaf", 16), (13.4, -218, "leaf", 15), (12.6, -206, "leaf", 14), (5.2, -259, "spruce", 19), (4.2, -250, "spruce", 21), (3.6, -242, "spruce", 20),
         (3.2, -234, "spruce", 18), (-4, -233.4, "spruce", 12), (-0.4, -221.5, "spruce", 18), (-20, -236, "leaf", 13), (-30.8, -244.6, "leaf", 11), (-20, -266, "leaf", 14), (-36.8, -236.6, "spruce", 6),
         (-12.5, -243, "leaf", 9), (-43.4, -215.8, "leaf", 17), (-43, -209.5, "leaf", 17), (-34.6, -200.4, "leaf", 16), (-40, -193.5, "leaf", 15), (-45.8, -196.6, "leaf", 16), (-49.6, -184, "leaf", 15), (-30.4, -185.6, "leaf", 13), (24.6, -259.6, "leaf", 15)]
# Clipped hedges with their height: inside the terrace wall, and the four corners of the pool garden.
HEDGES = [([(-5.4, -217.6), (9.9, -204.1), (3, -196.2), (3, -193.6), (2.6, -191.4)], 1.0), ([(0, -187.9), (-2.1, -186.9), (-4.4, -187.2), (-5, -187.5), (-8.4, -184.1), (-11.6, -187)], 1.0),
          ([(-31, -220.4), (-28.9, -222.8), (-26.5, -220.9)], 0.55), ([(-33.5, -212.6), (-36, -214.7), (-34, -217)], 0.55), ([(-24.6, -208.6), (-26.8, -206.1), (-29, -208.1)], 0.55), ([(-22.1, -216.8), (-19.6, -214.7), (-21.4, -212.4)], 0.55)]
SHAFTS = [(-39.7, -259.6), (-80.1, -242.1)]  # air shafts of the metro


def _porch(u, o):
    return round(-13.3 + 0.657 * u + 0.754 * o, 2), round(-187.8 - 0.754 * u + 0.657 * o, 2)


BLOCK += [[_porch(u, 0.3), _porch(u, 2.3)] for u in (7.9, 13.9)]
for _x, _z, _r in [(-14, -251.1, 0.8), (-14.2, -248.6, 0.8), (-11.4, -253.2, 0.8), (-10.9, -245.6, 0.8), (-22.5, -222.3, 0.4), (-33.6, -208.4, 0.4)]:
    BLOCK.append([(_x - _r, _z - _r), (_x + _r, _z - _r), (_x + _r, _z + _r), (_x - _r, _z + _r), (_x - _r, _z - _r)])
