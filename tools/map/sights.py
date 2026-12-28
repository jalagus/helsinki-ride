"""Names for buildings modelled by hand, and room round the memorials and works of art of src/world/monuments.ts.

Places were read from the city's aerial pictures of 2026; names of buildings are those of the city museum's survey.
"""

import pyrkka
from shapely.geometry import LineString, Point, Polygon

NAMES = [
    ("Pohjoiskaari 15", 670, -586), ("Villa Salin", -577, 294), ("Pajalahden koulu", -98, -34), ("VPK:n paloasema", -46, -27), ("Lauttasaaren kirjasto", 222, -130),
    ("Lauttasaaren yhteiskoulu", -920, -65), ("Lauttasaaren yhteiskoulu", -905, -145), ("Lauttasaaren yhteiskoulu", -950, -115), ("Merivoimien talo", 375, -727), ("Radiaattoritalo", -404, -400),
    ("Partiotalo", 157, 174), ("Marian sairaalan talo", -198, 20), ("Särkiniemen kota", -61, 1243), ("Aallonmurtajan loisto", 756, 604.1),
]
# Rings of stone round the guns of Myllykallio, which the map has as buildings.
PITS = [(-828.2, -207), (-772.2, -276)]
# The survey of 2021 caught the square of Rumba as a building site: its ground is drawn between heights read from the streets round it.
DUG = [([(1366, -636), (1372, -647), (1390, -658.5), (1407, -672.5), (1415, -679.5), (1426, -680), (1440, -672), (1472, -647), (1472, -638), (1440, -632), (1400, -632), (1380, -630)],
        [(1366, -640, 3.1), (1375, -650, 3.15), (1385, -658, 3.25), (1395, -665, 3.15), (1405, -673, 3.25), (1415, -680, 3.2), (1427, -679, 2.95), (1437, -669, 2.7), (1447, -657, 2.6), (1457, -646, 2.6), (1470, -638, 2.55),
         (1455, -632, 3.0), (1440, -633, 3.5), (1425, -633, 3.7), (1410, -634, 3.45), (1395, -632, 3.4), (1380, -630, 3.4)])]
# So it did the plot beside it, dug 7 m deep for the glass building and for the lane on its east side.
DUG += [([(1427, -681), (1430, -687.5), (1438, -696), (1446, -703.5), (1454, -709.5), (1462, -713), (1470, -718), (1478, -725.5), (1484, -731), (1493, -731), (1500, -722), (1499, -700), (1500, -690), (1500, -662),
          (1505, -660), (1505, -646), (1498, -641), (1472, -639.5), (1455, -640.5), (1440, -660), (1432, -674)],
         [(1430, -687.5, 3.1), (1438, -696, 3.1), (1446, -703.5, 3.1), (1454, -709.5, 2.9), (1462, -713, 2.8), (1470, -718, 2.9), (1478, -725.5, 2.8), (1486, -732, 2.65), (1494, -728, 2.8), (1498, -711, 3.0), (1498, -690, 2.7),
          (1499, -675, 2.6), (1500, -660, 2.6), (1504, -652, 2.7), (1496, -641, 2.5), (1480, -640, 2.45), (1469, -639, 2.5), (1455, -641, 2.5), (1449, -650, 2.55), (1440, -662, 2.65), (1431, -675, 2.9)])]
# Quays of the old coal harbour: the map paves them out to a straight edge, and the survey has the bank of loose stone that lies there, with the water behind it.
DUG += [([(1436, -352), (1438, -346.5), (1447, -343), (1458, -335), (1471, -339), (1469, -346), (1464, -350), (1450, -353)], [(1440, -352, 2.6), (1452, -351, 2.65), (1463, -348, 2.8), (1459, -338, 2.9), (1468, -341, 2.9)]),
        ([(1468, -343), (1470, -358), (1471, -371), (1480, -371), (1480, -347), (1476, -342)], [(1470, -346, 2.85), (1470, -358, 2.5), (1472, -369, 2.55), (1476, -345, 2.9), (1479, -349, 2.9), (1479, -368, 2.55)]),
        ([(1380, -330), (1402, -333), (1413, -333), (1413, -322), (1395, -319), (1380, -317)], [(1382, -330, 2.5), (1396, -332, 2.45), (1410, -334, 2.45), (1392, -323, 2.45), (1408, -326, 2.45)])]
# The giant's kettle on the shore rock of Länsiulapanniemi, 0.6 m wide and 0.8 m deep by OpenStreetMap: room in the ground for the hole that monuments.ts draws.
KETTLE = (-1319.2, 517.9)
# Walls of the soldiers' graves and the old stone fence beside them, and what is left of the rampart's, built in monuments.ts.
MAPPED_WALLS = LineString([(-382.86, -142.86), (-359.86, -137.87), (-363.51, -121.13), (-378.97, -124.18)]).buffer(0.8).union(LineString([(-387.14, -121.43), (-369.87, -118.04)]).buffer(0.8)).union(LineString([(-384.34, -110.15), (-401.13, -113.76)]).buffer(0.8)).union(LineString([(373.57, 1287.27), (349.23, 1294.06)]).buffer(0.8)).union(LineString([(403.03, 1278.27), (385.46, 1283.58)]).buffer(0.8))
# Guns, gun pits, graves, sculptures: x, z, metres to keep clear of trees and bushes.
GONE = [(257, -110), (4, 162),  # sheds still on the map, but the photo shows bare gravel and the sand of a playground
        # Seen as bare ground in the city's photo of 2026 and missing from its register: Salmisaari, beside the padel courts, a boat yard, sheds in yards and north of the church.
        (1360.1, -808.2), (-769.1, -808.9), (792.0, 735.5), (-374.5, -496.1), (-478.5, -94.6), (-405.9, 184.6), (-1166.5, -1077.8), (-544.9, -218.3),
        (612.7, 1162.1), (-774.5, -285.7)]  # the footbridge to the winter swimmers' pier, which is in `piers`, and a ruin without a roof
CLOSED = ['Kaapelitehdas', 'Oikeustalo']  # ways through them stay shut: their models have no opening
# Not to be ridden, by their number in OpenStreetMap: the trodden ring of 11 m inside the gun's pit at Veijarivuori, which led through the legs of the gun;
# and a slit between two air shafts of the metro, where the houses leave no room.
SHUT = {504768803, 1135483102, 1190832062}
# Strips between a road and a path that no drawing describes and that are grass or earth in the city's photo of 2026; all others beside pavements are paved.
VERGES = [(-70, 427), (416, 388), (283, 476), (444, 317), (-12, 556)]
OWN_FENCES = {1571641710}  # in OpenStreetMap, but drawn by hand: the outdoor gym at Kasinonranta (src/world/kasinonranta.ts)
# What a building really is, by a point in it. The shed on the terrace above Meripuistotie's yard was drawn over the edge, so the retaining wall there ran through it.
FACTS = [(658.6, -411.5, {"p": [[658.46, -414.66], [655.19, -414.01], [656.83, -405.85], [660.1, -406.5]]})]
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
# Asphalt at the end of Kyyluodontie, which the register calls stone dust; read from the city's photo.
GROUND += [(ROAD, Polygon([(-1139.8, 253.5), (-1143.5, 258), (-1142.5, 263), (-1141, 266.5), (-1138, 268.3), (-1135.8, 265), (-1135.8, 260), (-1133, 254.5), (-1135, 250)]))]
# Mown grass between the footway and the house at Katajaharju, mapped as nothing in particular.
GROUND += [(LAWN, Polygon([(-1168.9, -953.2), (-1161, -953.2), (-1156, -928), (-1164.8, -928)]))]
# Asphalt right up to the doors of the fire station, where the register leaves a strip; read from the city's photo.
GROUND += [(ROAD, Polygon([(-57, -23.8), (-28.5, -17.6), (-28.8, -15.6), (-44, -18.2), (-57, -20.5)]))]
# Mapped as a wall 4 m high beside Lauttasaarentie; the city's photo shows a wooded slope there and no shadow of a wall.
MAPPED_WALLS = MAPPED_WALLS.union(LineString([(-864.06, -527.3), (-915.82, -536.69)]).buffer(0.8))
# Grass right up to the skate bowl and the padel courts beside the running track; the slabs themselves are the game's (src/world/skate.ts, padel.ts).
GROUND += [(LAWN, Polygon([(-757.5, -604), (-752, -611.4), (-741.5, -611.7), (-729, -608), (-729, -592.5), (-757.5, -592.5)])), (LAWN, Polygon([(-753.4, -826.8), (-717.8, -798.8), (-731.4, -781.2), (-764.6, -807.4)]))]
CLEAR += [(-508, -153.5, 5)]  # the foot of the church's steps: no lamp by rule in the middle of them
# The carved log on Sisä-Hattu lies on trodden ground beside the path.
CLEAR += [(-372, 1326.6, 3)]
GROUND += [(GRAVEL, Polygon([(-374.6, 1322.5), (-368.6, 1323.5), (-369.4, 1328.4), (-373.9, 1329)]).buffer(0.6))]
FLOORS, FLIGHTS, PLAYED, TRACK_LINES, OWN_STEPS, RUNWAYS, LAMPS = pyrkka.FLOORS, pyrkka.FLIGHTS, pyrkka.PLAYED, pyrkka.TRACK_LINES, pyrkka.OWN_STEPS, pyrkka.RUNWAYS, pyrkka.LAMPS
# Only sand with tufts of grass round the mouth of the brook, where the shape of the ground looked like bare rock; from the city's photo.
MADE = [[(-397, 271), (-391, 271.5), (-374, 277), (-366, 283), (-364, 291), (-372, 293), (-392, 293), (-397, 285)]]
GROUND += [(10, Polygon(MADE[0]))]
