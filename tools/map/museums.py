"""The two museums on Kuusisaari, Didrichsen and Villa Gyllenberg: outlines, courts, drives, lawns and planting.

Walls are those of the city's register; the rest is read from its aerial photo of 2026 and from photographs of the places. Positions must match
src/world/north/didrichsen.ts and gyllenberg.ts.
"""
import math

from shapely.geometry import LineString, Polygon

PATH, PAVER, GRAVEL, LAWN, MEADOW, FOREST, PLANTS, YARD_ASPHALT = 2, 4, 5, 6, 7, 8, 11, 13


def frame(o, to):
    """Points of a house's own axes on the map: u metres from `o` towards `to`, v to the right of that. The same as `Plan` in kit.ts."""
    k = math.dist(o, to)
    ux, uz = (to[0] - o[0]) / k, (to[1] - o[1]) / k
    return lambda u, v: (round(o[0] + ux * u - uz * v, 2), round(o[1] + uz * u + ux * v, 2))


# --- Didrichsen: u to the north-east along the court's north side, v towards the road.
D = frame((28.07, -471.81), (37.43, -479.06))
DIDRICHSEN = [D(*p) for p in [(0, -10.8), (20.9, -10.8), (20.9, -0.57), (23.15, -0.57), (23.15, 13.4), (20.65, 13.4), (20.65, 21.1), (-5.1, 21.1), (-5.1, 13.47),
                              (-1.78, 13.47), (-1.78, 15.27), (11.84, 15.27), (11.84, 0), (-8.73, 0), (-8.73, -8), (0, -8)]]
area_d = lambda *p: Polygon([D(*q) for q in p])
line_d = lambda w, *p: LineString([D(*q) for q in p]).buffer(w / 2, cap_style="flat")

# --- Villa Gyllenberg: u to the north-east along the front of the old house, v out from it to the south-east.
V = frame((-211.27, -323.58), (-200.9, -333.74))
VILLA = [V(*p) for p in [(-1, -10.2), (-1, -3.17), (0, -3.17), (0, 0), (10.4, 0), (10.4, 1.9), (14, 1.9), (14, 0), (14.3, 0), (14.3, -10.2), (10.05, -10.2), (9.97, -21.75), (5.2, -21.75),
                         (5.3, -13.45), (4.1, -13.2), (3.05, -12.5), (2.4, -11.45), (2.15, -10.2)]]
# The wall of glass towards the sea bends inwards.
BEND = [(-207.56, -364.94), (-207.11, -364.01), (-206.82, -363.02), (-206.71, -362.0), (-206.77, -360.97), (-207.0, -359.96), (-207.4, -359.01), (-207.95, -358.14), (-208.65, -357.38), (-209.46, -356.75), (-210.37, -356.26)]
GALLERY = BEND + [(-209.93, -355.78), (-211.69, -354.01), (-212.61, -354.9), (-220.37, -347.1), (-211.27, -337.97), (-208.26, -340.85), (-201.18, -333.74), (-198.42, -335.97), (-195.77, -332.84),
                  (-185.87, -341.01), (-190.22, -346.28), (-191.3, -345.74), (-192.55, -345.97), (-193.31, -346.46), (-193.93, -347.82), (-194.08, -348.89), (-189.8, -352.26), (-189.08, -351.33),
                  (-184.05, -355.33), (-189.94, -362.81), (-187.93, -364.37), (-195.6, -374.26)]

NAMES = [("Gyllenbergin galleria", -199, -362)]
OUTLINES = {"Didrichsenin taidemuseo": {"p": [list(p) for p in DIDRICHSEN], "r": "flat"}, "Villa Gyllenberg": {"p": [list(p) for p in VILLA]}, "Gyllenbergin galleria": {"p": [list(p) for p in GALLERY], "r": "flat"}}
PITS = [(18.2, -473.0)]  # the garage and kitchen, in the register a shed of its own, are part of the villa under the same roof

# What lies under the paths. OpenStreetMap has the first plot as "commercial", which elsewhere means an asphalt yard, and says nothing about the second garden.
BASE = [
    (LAWN, Polygon([(-5.3, -511.3), (-4, -512.3), (6.9, -517.3), (24.1, -527.4), (83.3, -449.7), (99.8, -428), (108.7, -416.6), (93.4, -408.8), (73.6, -398.6), (68.1, -398.1), (63.7, -400.8), (20.6, -456.3), (15.3, -452), (-21.6, -500.3)])),
    (MEADOW, Polygon([(-21.6, -500.3), (-5.3, -511.3), (6.9, -517.3), (24.1, -527.4), (39, -508), D(24, -19.4), D(-10, -19.4), (3, -477), (-3, -476)])),
    (FOREST, Polygon([(62, -463), (83.3, -449.7), (30, -520), (41, -502), (52, -488)])),
    (LAWN, Polygon([(-205, -288), (-214, -290), (-232, -300), (-250, -322), (-254, -345), (-243, -362), (-222, -378), (-206, -388), (-194, -388), (-181, -366), (-178, -346), (-186, -331), (-188, -300)])),
    (FOREST, Polygon([(-214, -290), (-232, -300), (-250, -322), (-254, -345), (-243, -362), (-236, -362), (-238, -340), (-232, -322), (-222, -308), (-215, -300)])),
    (FOREST, Polygon([(-206, -388), (-194, -388), (-181, -366), (-184, -366), (-196, -382), (-208, -380), (-224, -374), (-222, -378)])),
]
GROUND = [
    # Didrichsen: the yard before the garage, slabs under the eaves and round the pool, which lies a step lower than the lawn.
    (YARD_ASPHALT, area_d((-15.5, -7.5), (-8.7, -7.5), (-8.7, 4.5), (-13, 6), (-15, 2))),
    (PAVER, area_d((-9.5, 0), (11.84, 0), (11.84, 15.27), (-1.78, 15.27), (-1.78, 13.47), (-2.6, 13.47), (-2.6, 2), (-9.5, 2.3))),
    (LAWN, area_d((-1.6, 2.05), (10.4, 2.05), (10.4, 6.6), (-1.6, 6.6))),
    (LAWN, area_d((-2.6, 2), (-2.6, 13.4), (-5.2, 13.4), (-5.2, 21.2), (-11.5, 18), (-9, 2.4))),
    (PAVER, line_d(1.5, (13.4, 21.1), (13.4, 24.5), (9, 29))),
    # Gyllenberg: gravel before the house and round to the north, flagstones under the wall of glass and at the seat in the garden.
    (GRAVEL, Polygon([(-212.4, -323.6), (-211.2, -320.4), (-208.4, -320.6), (-204.5, -323.2), (-200, -325.4), (-196.4, -329.2), (-190, -333.6), (-185, -337.4), (-186, -340.8), (-195.6, -332.9), (-198.3, -335.9), (-201.2, -333.6), (-200.2, -332.3), (-202.6, -329.8), (-203.8, -330.7)])),
    (GRAVEL, LineString([(-181, -341.5), (-182.6, -346), (-182.7, -352), (-184.6, -360), (-188.3, -367), (-192.6, -374.5), (-197, -380.5)]).buffer(1.3)),
    (PAVER, Polygon(BEND + [(-212.3, -356.6), (-214.2, -359.5), (-214, -363), (-211.6, -365.6), (-208.4, -366)])),
    (PAVER, Polygon([(-234.6, -325.3), (-229.9, -320.8), (-225.4, -325.4), (-230, -329.8)])),
    (PAVER, LineString([(-229.6, -352.5), (-229, -345), (-227.3, -339.5), (-223.6, -333), (-219.6, -326.5), (-214.6, -322.4)]).buffer(0.5)),
    (PLANTS, Polygon([(-218.5, -366), (-224.5, -361), (-226, -354), (-222.6, -349.4), (-220.2, -351), (-217, -356), (-216.6, -361)])),
    (PLANTS, Polygon([(-204.6, -321.2), (-201.4, -323.6), (-197.6, -325), (-198.4, -321.6), (-201.6, -319.6)])),
]
CLEAR = [(36.4, -467.6, 7.6), (22, -462.5, 3.6), (28.5, -457.8, 5.6), (56, -417, 2), (80, -443, 1.5), (51, -460, 1), (86, -412, 2.6), (21, -492, 9), (30, -492, 6), (12, -484, 4),
         (-203, -312, 10.5), (-196, -322, 5), (-203, -297, 5), (-211.5, -361, 5), (-230, -325.5, 4.5), (-211, -321, 3), (-217.5, -335, 3), (-184, -347, 3), (-191, -371, 3), (-216.3, -320.4, 1)]
TREES = [(29.6, -461.3, "pine", 20.5, 2.1), (28.4, -459.6, "pine", 19.5, 2.0), (32.6, -453.6, "pine", 19, 2.2), (30.4, -450.4, "birch", 18.5, 2.2), (-3.5, -478.5, "pine", 18, 2.3),
         # Evergreen balls in the court. The slim conifers before the villa are in gyllenberg.ts: no model here is as narrow.
         (35.6, -474.6, "bush", 0.8, 0.7), (34.7, -474.9, "bush", 0.7, 0.6), (22.7, -461.4, "bush", 0.7, 0.8),
         *[(x, z, "bush", h, r) for x, z, h, r in [(-213.6, -322.4, 1.3, 1.1), (-215, -324.2, 1.5, 1.2), (-187.2, -334.2, 1.4, 1.1), (-184.9, -336, 1.6, 1.2), (-221.4, -330.6, 1.4, 1.1), (-189.6, -350.2, 1.2, 1.0), (-188, -349.4, 1.4, 1.1), (-213.2, -366.8, 1.2, 1.0)]]]
STAIRS = [((13.2, -477.2), (9.2, -474.1), 1.3, 8), ((8.8, -473.4), (11.1, -470.3), 1.8, 8), ((38.3, -500.7), (41.0, -496.9), 1.4, 10)]
# The walls of loose stones before the sea front and round the garden seat are drawn by didrichsen.ts and gyllenberg.ts.
BARRIERS = []
