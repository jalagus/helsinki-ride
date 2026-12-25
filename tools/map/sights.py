"""Names for buildings modelled by hand, and room round the memorials and works of art of src/world/monuments.ts.

Places were read from the city's aerial pictures of 2026; names of buildings are those of the city museum's survey.
"""

import pyrkka
from shapely.geometry import LineString, Point, Polygon

NAMES = [
    ("Pohjoiskaari 15", 670, -586), ("Villa Salin", -577, 294), ("Pajalahden koulu", -98, -34), ("VPK:n paloasema", -46, -27), ("Lauttasaaren kirjasto", 222, -130),
    ("Lauttasaaren yhteiskoulu", -920, -65), ("Lauttasaaren yhteiskoulu", -905, -145), ("Lauttasaaren yhteiskoulu", -950, -115), ("Merivoimien talo", 375, -727), ("Radiaattoritalo", -404, -400),
    ("Partiotalo", 157, 174), ("Marian sairaalan talo", -198, 20), ("Särkiniemen kota", -61, 1243),
]
# Rings of stone round the guns of Myllykallio, which the map has as buildings.
PITS = [(-828.2, -207), (-772.2, -276)]
# The survey of 2021 caught the square of Rumba as a building site: its ground is drawn between heights read from the streets round it.
DUG = [([(1366, -636), (1372, -647), (1390, -658.5), (1407, -672.5), (1415, -679.5), (1426, -680), (1440, -672), (1472, -647), (1472, -638), (1440, -632), (1400, -632), (1380, -630)],
        [(1366, -640, 3.1), (1375, -650, 3.15), (1385, -658, 3.25), (1395, -665, 3.15), (1405, -673, 3.25), (1415, -680, 3.2), (1427, -679, 2.95), (1437, -669, 2.7), (1447, -657, 2.6), (1457, -646, 2.6), (1470, -638, 2.55),
         (1455, -632, 3.0), (1440, -633, 3.5), (1425, -633, 3.7), (1410, -634, 3.45), (1395, -632, 3.4), (1380, -630, 3.4)])]
# The giant's kettle on the shore rock of Länsiulapanniemi, 0.6 m wide and 0.8 m deep by OpenStreetMap: room in the ground for the hole that monuments.ts draws.
KETTLE = (-1319.2, 517.9)
# Walls of the soldiers' graves and the old stone fence beside them, and what is left of the rampart's, built in monuments.ts.
MAPPED_WALLS = LineString([(-382.86, -142.86), (-359.86, -137.87), (-363.51, -121.13), (-378.97, -124.18)]).buffer(0.8).union(LineString([(-387.14, -121.43), (-369.87, -118.04)]).buffer(0.8)).union(LineString([(-384.34, -110.15), (-401.13, -113.76)]).buffer(0.8)).union(LineString([(373.57, 1287.27), (349.23, 1294.06)]).buffer(0.8)).union(LineString([(403.03, 1278.27), (385.46, 1283.58)]).buffer(0.8))
# Guns, gun pits, graves, sculptures: x, z, metres to keep clear of trees and bushes.
OWN_FENCES = {1571641710}  # in OpenStreetMap, but drawn by hand: the outdoor gym at Kasinonranta (src/world/kasinonranta.ts)
OWN_YARDS = [Polygon([(-535, 195), (-375, 195), (-375, 262), (-535, 262)])]  # nor is anything put by rule where all is placed by hand
CLEAR = [(-762.9, -260), (-828.2, -207), (-772, -276.2), (573.4, 1220), (-683.4, 52.5), (-342.9, 271.3), (-49, -766), (544.3, -440.7), (1413.2, -654.4), (1193.5, -553.5), (1158.3, -888.5), (733.4, -443.3)]
CLEAR = [(x, z, r) for (x, z), r in zip(CLEAR, [4.6, 4.2, 4.2, 4.5, 1.6, 2.4, 2.4, 1.6, 7, 5, 4, 5.6])] + [(-384.3 + 0.97 * u - 0.243 * v, -128.1 + 0.243 * u + 0.97 * v, 3.4) for u in (-1, 2) for v in (-4, 0, 4)]
# The bird tower, which the map has a few metres off. Its feet as in the aerial picture and in src/world/perch.ts:
# u along the front, v from the front inwards. Its railings are part of the model.
TOWER_NAME = "Myllykallion lintutorni"


def by_tower(u, v):
    return -811.2 + 0.6392 * u + 0.7690 * v, -204.1 + 0.7690 * u - 0.6392 * v


FEET = Polygon([by_tower(*p) for p in ((0, 0), (5.5, 0), (5.5, 5.5), (0, 5.5))])
TOWER = Point(-806.6, -203.4).buffer(8)
CLEAR += [(*by_tower(3, 3.2), 5.6), (*by_tower(2.7, -4), 4.5), (*by_tower(3, -10), 5)]  # and the open rock in front of it
TREES = [(542.9, -446.2, "spruce", 11), (-1318.1, 516.9, "spruce", 2.4)]
YARD, ROAD, PAVER, GRAVEL, LAWN, MEADOW = 0, 1, 4, 5, 6, 7
GROUND = [(GRAVEL, Point(-762.9, -260).buffer(3.6)), (GRAVEL, Point(573.4, 1220).buffer(3.4)), (GRAVEL, Polygon([(-390.4, -138), (-382.6, -136), (-378.2, -121.2), (-386, -122.8)])), (GRAVEL, Point(-342.9, 271.3).buffer(1.5)),
          (PAVER, Polygon([(1386, -638), (1419, -667), (1432, -653)]).buffer(1.5).union(Point(1413.2, -654.4).buffer(6.4))), (PAVER, Point(1193.5, -553.5).buffer(6)),
          (MEADOW, TOWER.buffer(1.5)), (YARD, Polygon([by_tower(*p) for p in ((-2.5, 6.5), (-2, -6), (7.5, -6), (6.6, -1), (6.2, 3), (5, 5), (0.5, 5.4))])), (GRAVEL, Polygon([by_tower(*p) for p in ((-2.5, 8), (-1.6, 1), (-1.5, -3), (1, -5.5), (8, -5), (8.5, -8), (6, -12), (0, -13), (-3.5, -9), (-3.6, 0), (-4, 8))])), (GRAVEL, Polygon([by_tower(*p) for p in ((-3, 5.6), (0.8, 5.5), (0.9, 6.7), (-3, 7.2))]))]

# The sports ground at Lahnalahdentie.
DUG += pyrkka.DUG
CLEAR += pyrkka.CLEAR
GROUND += pyrkka.GROUND
FLOORS, FLIGHTS, PLAYED, TRACK_LINES, OWN_STEPS, RUNWAYS, LAMPS = pyrkka.FLOORS, pyrkka.FLIGHTS, pyrkka.PLAYED, pyrkka.TRACK_LINES, pyrkka.OWN_STEPS, pyrkka.RUNWAYS, pyrkka.LAMPS
