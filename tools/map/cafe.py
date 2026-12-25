"""The café at Kasinonranta: its outline, the boarded terrace in front of it and the alders that grow through the boards.

Read from the city's aerial photo of 2026 and from photographs of the terrace. Which trunk stands where is hidden by the crowns in the photo and partly guessed.
Positions must match src/world/cafe.ts.
"""

from shapely.geometry import Point, Polygon

NAME = "Kahvila Kasinonranta"
# The hall along the terrace and the kitchen wing behind it, which the map has as a shed of its own.
OUTLINE = [(-385.76, 171.11), (-377.61, 186.34), (-365.82, 180.03), (-370.10, 172.02), (-378.03, 176.27), (-381.89, 169.04)]
WING = (-369.6, 177.4)
DECK = Polygon([(-391.2, 173.6), (-386.7, 171.0), (-385.76, 171.11), (-377.61, 186.34), (-370.2, 182.37), (-370.2, 195.1), (-391.3, 195.1)])
FLOOR = 1.55
# Grass round trunks, left open in the boards: x, z, radius.
ISLANDS = [(-384.9, 178.9, 0.95), (-387.6, 183.7, 1.15), (-383.4, 184.8, 0.8), (-390.1, 193.0, 1.05), (-378.4, 189.2, 0.9), (-378.0, 193.0, 0.9), (-372.0, 188.4, 0.8)]
TREES = [(-384.9, 178.9, "alder", 16.4, 3.0), (-388.0, 183.5, "alder", 17.0, 3.1), (-387.2, 184.1, "alder", 15.8, 2.8), (-383.4, 184.8, "alder", 16.2, 3.4), (-390.4, 192.8, "alder", 15.2, 2.8), (-389.7, 193.3, "alder", 14.4, 2.6),
         (-378.4, 189.2, "alder", 15.6, 3.0), (-378.0, 193.0, "alder", 14.7, 2.9), (-372.0, 188.4, "alder", 14.2, 2.8)]
LAWN, GRAVEL = 6, 5
GROUND = [(GRAVEL, DECK.buffer(0.6)), (GRAVEL, Polygon([(-391, 172.8), (-395.5, 175), (-398.5, 179), (-402, 183), (-404, 189), (-404, 196), (-391, 196)]))] + [(LAWN, Point(x, z).buffer(r + 0.25)) for x, z, r in ISLANDS]
FLOORS = [{"o": [list(p) for p in DECK.exterior.coords[:-1]], "y": FLOOR, "holes": [list(p) for p in ISLANDS]}]
