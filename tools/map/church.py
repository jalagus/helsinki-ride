"""The stairs, ramps and paving of Lauttasaari church.

Places and numbers of steps are read from the city's aerial picture of 2026 and OpenStreetMap, heights from the survey.
src/world/church.ts draws what is listed here: the ground follows the profiles, so the steps lie on it.
"""

import math

import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon

UP, IN = (-0.978, -0.209), (-0.209, 0.978)  # along the avenue towards the church, and across it to the south

class Rise:
    """Stairs that climb along `d` from `o`. `line` has the height at distances from there, `t` how far they reach to each side."""

    def __init__(self, o, d, line, t, parts):
        self.o, self.d, self.line, self.t, self.parts = o, d, line, t, parts

    def at(self, s, t):
        (ox, oz), (dx, dz) = self.o, self.d
        return ox + dx * s - dz * t, oz + dz * s + dx * t

    def height(self, s):
        return np.interp(s, [p[0] for p in self.line], [p[1] for p in self.line])

    def flights(self):
        """Foot and top with heights, width and number of steps; none for a ramp."""
        for s0, s1, t0, t1, n in self.parts:
            a, b = self.at(s0, (t0 + t1) / 2), self.at(s1, (t0 + t1) / 2)
            yield {"a": [round(a[0], 2), round(a[1], 2), round(float(self.height(s0)), 2)], "b": [round(b[0], 2), round(b[1], 2), round(float(self.height(s1)), 2)], "w": round(t1 - t0, 2), "n": n}

    def weigh(self, x, z):
        """How much the profile counts at a point, and its height there: a little lower under the steps, so that they cover it."""
        (ox, oz), (dx, dz) = self.o, self.d
        s, t = (x - ox) * dx + (z - oz) * dz, -(x - ox) * dz + (z - oz) * dx
        end = self.line[-1][0]
        out = np.maximum(np.maximum(-0.8 - s, s - end - 0.8), np.maximum(self.t[0] - 0.3 - t, t - self.t[1] - 0.3))
        y = self.height(s)
        for s0, s1, t0, t1, _ in self.parts:
            y0, y1 = self.height(s0), self.height(s1)
            y = np.where((s > s0) & (s < s1) & (t > t0 - 0.1) & (t < t1 + 0.1), y0 + (y1 - y0) * (s - s0) / (s1 - s0) - 0.09, y)
        return np.clip(1 - out / 1.4, 0, 1), y

# In front of the church: 18 low steps in two flights, with a ramp for prams on the west side.
FRONT = Rise((-503.5, -163.7), (-0.204, 0.979), [(0, 8.49), (3.97, 9.46), (5.26, 9.47), (9.23, 10.44)], (-7.0, 8.4),
             [(0, 3.97, -6.7, 6.15, 9), (5.26, 9.23, -6.7, 6.15, 9), (0, 3.97, 6.2, 7.3, 0), (5.26, 9.23, 6.2, 7.3, 0)])
# From the courtyard up to the terrace before the hall, between the hall and the bell tower.
COURT = Rise((-543.5, -162.0), (0.978, 0.209), [(0, 9.14), (2.4, 9.78), (4.79, 9.80), (7.19, 10.43)], (-6.5, 7.5),
             [(0, 2.4, -1.8, 4.9, 6), (4.79, 7.19, -0.9, 5.2, 6), (0, 2.4, -4.1, -1.85, 0), (4.79, 7.19, -3.2, -0.95, 0), (0, 2.4, -6.4, -4.15, 6), (4.79, 7.19, -6.3, -3.25, 6)])
# From the avenue into the courtyard, past the bell tower.
YARD = Rise((-532.55, -174.4), UP, [(0, 8.48), (1.2, 8.84), (5.2, 8.88), (6.2, 9.12)], (-4.8, 7.4),
            [(0, 1.2, -4.6, 2.5, 3), (5.2, 6.2, -4.0, 2.5, 2), (0.1, 6.2, 2.55, 4.8, 0), (0, 1.2, 4.85, 7.1, 3), (5.2, 6.2, 4.85, 7.1, 2)])
# Two rows of steps on the avenue.
UPPER = Rise((-474.24, -167.3), UP, [(0, 7.60), (1.3, 7.96), (4.03, 7.98), (5.33, 8.31)], (-7.7, 7.9), [(0, 1.3, -7.6, 7.8, 3), (4.03, 5.33, -7.6, 7.8, 3)])
LOWER = Rise((-450.35, -162.9), UP, [(0, 5.95), (2.55, 6.61), (3.8, 6.64), (6.35, 7.26)], (-7.6, 7.4), [(0, 2.55, -7.5, 7.3, 6), (3.8, 6.35, -7.5, 7.3, 6)])
# Behind the parish wing, up the path along the forest.
SOUTH = Rise((-597.15, -132.3), (-0.18, 0.984), [(0, 10.56), (3.9, 11.42)], (-1.3, 1.3), [(0, 3.9, -1.25, 1.25, 9)])
WEST = Rise((-589.15, -167.4), (-0.2, 0.98), [(0, 9.88), (2.5, 10.24), (3.9, 10.26), (6.2, 10.6)], (-1.1, 1.1), [(0, 2.5, -1.05, 1.05, 5), (3.9, 6.2, -1.05, 1.05, 5)])
RISES = [FRONT, COURT, YARD, UPPER, LOWER, SOUTH, WEST]
STAIRS = [f for r in RISES for f in r.flights()]

COURTYARD = Polygon([(-568.5, -194), (-530, -186), (-530, -201.5), (-518.6, -204), (-514.6, -190), (-513.6, -181), (-508.6, -179), (-509, -166), (-513, -166), (-516.4, -150), (-526, -150), (-527, -153), (-560.6, -160.6), (-563, -150), (-576.4, -153)])
AVENUE = Polygon([(-509.5, -178), (-478.2, -174.6), (-449, -168.4), (-446, -153), (-480.6, -159.8), (-497, -163)])
BED = Polygon([(-526.6, -167.2), (-514, -164.4), (-513.2, -165.2), (-515.4, -165.7), (-526.4, -167.9)])
# Water with a boulder in it: the outline of its stone rim.
POOL = [(-564.9, -182.5), (-555.1, -180.7), (-557.2, -170.7), (-566.9, -172.7)]
PAVER, PLANTS = 4, 11
# The square before the doors of the hall.
FORECOURT = Polygon([(-530.6, -132.6), (-519, -130.2), (-514.6, -150), (-527, -153)])
GROUND = [(PAVER, COURTYARD), (PAVER, FORECOURT), (PAVER, AVENUE), (PLANTS, BED)]
CLEAR = [(-527.9, -165.7, 3)]
# Low walls of stone in the courtyard; the map calls them fences.
WALLS = [[(-562.4, -187.9), (-529.05, -181.05)], [(-555.25, -167.0), (-552.1, -180.0)]]
# Walls of red granite blocks that hold up the terrace and the lawn beside the avenue, and the low one on its north side. src/world/church.ts builds them.
TERRACE_WALL = [(-541.34, -171.08), (-515.35, -165.2), (-510.95, -164.2), (-514.14, -150.14)]
LAWN_WALL = [(-428.48, -122.14), (-416.27, -119.59), (-411.16, -144.37), (-411.29, -144.71), (-428.99, -148.52), (-448.03, -152.43), (-460.9, -154.56), (-495.91, -161.87), (-499.83, -141.87)]
NORTH_WALL = [(-437.04, -166.14), (-477.94, -174.67), (-486.5, -176.61), (-497.88, -179.12), (-512.2, -182.26), (-506.88, -210.21)]
GRANITE = [TERRACE_WALL, LAWN_WALL, NORTH_WALL]
# The upper side of the first two, and how far behind the wall its height is taken from.
HELD = [(LineString(TERRACE_WALL), Polygon([*TERRACE_WALL, (-520, -149), (-543, -155)]), 3.0),
        (LineString(LAWN_WALL[3:]), Polygon([*LAWN_WALL[3:], (-499, -130), (-414, -130)]), 2.4)]
MAPPED_WALLS = LineString(WALLS[0]).buffer(0.6).union(LineString(WALLS[1]).buffer(0.6)).union(LineString([(-510.51, -164.64), (-512.28, -156.3)]).buffer(0.2)).union(
    shapely.union_all([LineString(g).buffer(0.8) for g in GRANITE])).union(Polygon([(-541.83, -168.98), (-541.95, -168.44), (-516.42, -162.14), (-516.3, -162.65)]).buffer(0.2))
# The handrail between the wide stairs and their ramp.
RAIL = [(-509.57, -164.97), (-511.45, -155.96)]
BLOCK = [[list(p) for p in line] for line in [[*POOL, POOL[0]], *WALLS, *GRANITE, [(-541.7, -168.8), (-516.36, -162.4)], [(-512.9, -164.6), (-516.1, -150.6)]]]
# The survey has a hollow along the north wall of the hall: the paving goes on level right up to it, and a little way in under the house.
UP_TO_HALL = [(Polygon([(-570, -186), (-540, -180), (-543, -168), (-543.6, -154), (-562, -158.4), (-577, -154)]), 9.08), (Polygon([(-536.4, -164), (-513, -163), (-516, -150), (-527, -150), (-537.8, -152.6)]), 10.43), (Polygon([(-533, -132), (-518.4, -129), (-514, -151), (-530, -154.4)]), 10.43)]
# The avenue runs level along the foot of the terrace wall; the survey is blurred there.
FOOT = Polygon([(-532.6, -169.1), (-510.6, -164.1), (-508.6, -164.5), (-509.4, -170.6), (-531.4, -175.4)])
LEVEL = [(COURTYARD.buffer(2), 10.48), (FORECOURT.buffer(3), 10.48), (Point(-544, -171.5).buffer(5), 9.12)]
# Where the ground follows the survey metre by metre instead of the coarse grid.
AREA = COURTYARD.union(FORECOURT).union(AVENUE).union(LineString([(-589, -169), (-598.4, -126)]).buffer(2)).buffer(1)

def shape(real, base, H, i, j, half):
    """Lay the ground of the churchyard on the survey and the profiles of its stairs."""

    x0, z0, x1, z1 = (int(math.floor(v)) + half for v in AREA.buffer(6).bounds)
    cut = np.s_[z0:z1 + 1, x0:x1 + 1]
    x, z = (i[cut] - half).astype(float), (j[cut] - half).astype(float)
    far = shapely.distance(AREA, shapely.points(x, z))
    near = np.clip(1 - far / 4, 0, 1)
    h = H[cut] + (real[cut] - H[cut]) * near
    # The survey caught the foot of the hall and of the bell tower: the paving there is level.
    for area, top in LEVEL:
        h = np.where(shapely.contains_xy(area, x, z), np.minimum(h, top), h)
    for area, low in UP_TO_HALL:
        h = np.where(shapely.contains_xy(area, x, z), np.maximum(h, low), h)
    h = np.where(shapely.contains_xy(FOOT, x, z), np.clip(h, 8.4, 8.47), h)
    for r in RISES:
        w, y = r.weigh(x, z)
        h += (y - h) * w
    H[cut] = h
    for held in HELD:
        hold(H, *held, half)


def hold(H, wall, upper, back, half):
    """A sheer step in the ground along a wall. All of it lies behind the wall's face, where a strip of soil drawn on the wall covers it."""
    x0, z0, x1, z1 = (int(math.floor(v)) + half for v in wall.buffer(6).bounds)
    cut = np.s_[z0:z1 + 1, x0:x1 + 1]
    j, i = np.mgrid[cut]
    p = shapely.points((i - half).astype(float), (j - half).astype(float))
    s = shapely.line_locate_point(wall, p)
    q = shapely.get_coordinates(shapely.line_interpolate_point(wall, s)).reshape(*s.shape, 2)
    n = np.stack([i - half, j - half], -1) - q
    d = np.hypot(n[..., 0], n[..., 1])
    side = np.where(shapely.contains_xy(upper, i - half, j - half), 1.0, -1.0)
    n = n / np.maximum(d, 1e-6)[..., None] * side[..., None]
    d = d * side
    old = H[cut].copy()

    def at(far):
        """The ground that far on the upper side of the nearest point of the wall."""
        a, b = q[..., 0] + n[..., 0] * far + half - x0, q[..., 1] + n[..., 1] * far + half - z0
        return ndimage.map_coordinates(old, [b, a], order=1, mode="nearest")

    mid = (s > 0.05) & (s < wall.length - 0.05)
    H[cut] = np.where(mid & (d > 0.95) & (d < back), at(back), np.where(mid & (d > -1.8) & (d <= 0.95), at(-1.8), old))
