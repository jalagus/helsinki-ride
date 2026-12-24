"""Names for buildings modelled by hand, and room round the memorials and works of art of src/world/monuments.ts.

Places were read from the city's aerial pictures of 2026; names of buildings are those of the city museum's survey.
"""

from shapely.geometry import Point, Polygon

NAMES = [
    ("Pohjoiskaari 15", 670, -586), ("Villa Salin", -577, 294), ("Pajalahden koulu", -98, -34), ("VPK:n paloasema", -46, -27), ("Lauttasaaren kirjasto", 222, -130),
    ("Lauttasaaren yhteiskoulu", -920, -65), ("Lauttasaaren yhteiskoulu", -905, -145), ("Lauttasaaren yhteiskoulu", -950, -115), ("Merivoimien talo", 375, -727), ("Radiaattoritalo", -404, -400),
    ("Partiotalo", 157, 174), ("Marian sairaalan talo", -198, 20), ("Särkiniemen kota", -61, 1243),
]
# Rings of stone round the guns of Myllykallio, which the map has as buildings.
PITS = [(-828.2, -207), (-772.2, -276)]
# Guns, gun pits, graves, sculptures: x, z, metres to keep clear of trees and bushes.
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
TREES = [(542.9, -446.2, "spruce", 11)]
YARD, ROAD, PAVER, GRAVEL, LAWN, MEADOW = 0, 1, 4, 5, 6, 7
GROUND = [(GRAVEL, Point(-762.9, -260).buffer(3.6)), (GRAVEL, Point(573.4, 1220).buffer(3.4)), (GRAVEL, Polygon([(-390.4, -138), (-382.6, -136), (-378.2, -121.2), (-386, -122.8)])), (GRAVEL, Point(-342.9, 271.3).buffer(1.5)),
          (PAVER, Point(1413.2, -654.4).buffer(6.4)), (PAVER, Point(1193.5, -553.5).buffer(6)),
          (MEADOW, TOWER.buffer(1.5)), (YARD, Polygon([by_tower(*p) for p in ((-2.5, 6.5), (-2, -6), (7.5, -6), (6.6, -1), (6.2, 3), (5, 5), (0.5, 5.4))])), (GRAVEL, Polygon([by_tower(*p) for p in ((-2.5, 8), (-1.6, 1), (-1.5, -3), (1, -5.5), (8, -5), (8.5, -8), (6, -12), (0, -13), (-3.5, -9), (-3.6, 0), (-4, 8))])), (GRAVEL, Polygon([by_tower(*p) for p in ((-3, 5.6), (0.8, 5.5), (0.9, 6.7), (-3, 7.2))]))]
