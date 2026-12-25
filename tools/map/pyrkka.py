"""The sports ground at Lahnalahdentie ("Pyrkkä"): what the open data leaves out of its field and track, and the exercise stairs up the old ski jump hill.
Read from the city's aerial photos (red track: 2017-2025) and the owner's photo of the stairs. src/world/pyrkka.ts draws the stairs, masts and sand; positions must match."""
import math

from shapely.geometry import LineString, Polygon

RUBBER, GRAVEL, SAND = 17, 5, 10

# The mapped pitch is all the turf inside the track. This is the football field drawn on it.
PLAYED = {"Lauttasaaren urheilukenttä": [(-714.4, -709.0), (-639.7, -651.0), (-673.3, -607.7), (-747.7, -665.9)]}
# Across the lanes of the long straight: finish, 80 m and 100 m.
TRACK_LINES = [[(-684.3, -610.7), (-687.8, -606.4)], [(-747.7, -659.8), (-751.2, -655.3)], [(-763.2, -672.0), (-766.6, -667.8)]]
# Numbers of the lanes before the finish, a metre high, as strokes in a box of 0.45 x 1.
DIGITS = [[[(0.05, 0.8), (0.25, 1), (0.25, 0)]], [[(0, 0.8), (0.12, 1), (0.36, 1), (0.45, 0.8), (0.42, 0.55), (0, 0), (0.45, 0)]],
          [[(0, 0.88), (0.15, 1), (0.36, 0.98), (0.44, 0.78), (0.34, 0.56), (0.18, 0.53), (0.36, 0.5), (0.45, 0.26), (0.34, 0.03), (0.13, 0), (0, 0.13)]], [[(0.35, 0), (0.35, 1), (0, 0.33), (0.45, 0.33)]]]


def _digit(k):
    """Upright for those who come running."""
    (x0, z0), (x1, z1) = TRACK_LINES[0]
    l = math.dist((x0, z0), (x1, z1))
    ax, az = (x1 - x0) / l, (z1 - z0) / l  # outwards across the lanes; the way of running is square to it
    s = l * (k + 0.5) / 4 - 0.22
    return [[(x0 + ax * (s + u) + az * (v - 1.35), z0 + az * (s + u) - ax * (v - 1.35)) for u, v in stroke] for stroke in DIGITS[k]]


TRACK_LINES += [stroke for k in range(4) for stroke in _digit(k)]
RUNWAYS = [[(-700.3, -711.7), (-640.3, -665.1), (-642.4, -662.3), (-702.6, -709.5)]]
PIT = [(-707.2, -717.8), (-700.3, -711.9), (-702.6, -709.5), (-709.7, -714.8)]

# The way up: middle of the foot, both bends, and the edge of the platform at the top; heights of the treads at each.
WIDE = 2.66
COURSE = [(-837.35, -673.05), (-842.1, -658.8), (-857.9, -641.6), (-878.75, -638.0)]
HEIGHTS = [5.80, 10.42, 17.97, 27.36]
COUNTS = [31, 52, 65]  # 148 in all
BENDS = [0, 0.36, 0.52, 0]  # what a landing takes from the flights on both sides of a bend
TOP = [(-882.3, -641.75), (-879.3, -642.15), (-878.7, -636.6), (-881.45, -636.2)]


def _flights():
    out = []
    for k, (a, b) in enumerate(zip(COURSE, COURSE[1:])):
        l = math.dist(a, b)
        u = ((b[0] - a[0]) / l, (b[1] - a[1]) / l)
        p, q = BENDS[k], l - BENDS[k + 1]
        out.append({"a": [round(a[0] + u[0] * p, 2), round(a[1] + u[1] * p, 2), HEIGHTS[k]], "b": [round(a[0] + u[0] * q, 2), round(a[1] + u[1] * q, 2), HEIGHTS[k + 1]], "w": WIDE, "n": COUNTS[k]})
    return out


FLIGHTS = _flights()


def _landing(f, g):
    """The wedge between two flights: their edges, and the point where the outer sides meet."""
    def ends(s, at):
        l = math.dist(s["a"][:2], s["b"][:2])
        ux, uz = (s["b"][0] - s["a"][0]) / l, (s["b"][1] - s["a"][1]) / l
        return [(s[at][0] - uz * o, s[at][1] + ux * o) for o in (-WIDE / 2, WIDE / 2)], (ux, uz)
    (l0, r0), (ax, az) = ends(f, "b")
    (l1, r1), (bx, bz) = ends(g, "a")
    left = ax * bz - az * bx < 0  # turns towards the first side
    p, q = (r0, r1) if left else (l0, l1)
    t = ((q[0] - p[0]) * bz - (q[1] - p[1]) * bx) / (ax * bz - az * bx)
    corner = (p[0] + ax * t, p[1] + az * t)
    ring = [l0, corner, l1, r1, r0] if not left else [l0, l1, r1, corner, r0]
    return [(round(x, 2), round(z, 2)) for x, z in ring]


# `up`: on posts, so the ground beneath keeps its own shape.
FLOORS = [{"o": _landing(FLIGHTS[k], FLIGHTS[k + 1]), "y": HEIGHTS[k + 1], "holes": [], "up": 1} for k in range(2)] + [{"o": TOP, "y": HEIGHTS[3], "holes": [], "up": 1}]

# The heights were surveyed with the stairs in place: beneath them the ground is that of the hill on both sides.
_LINE = LineString(COURSE + [(-879.9, -639)])
DUG = [(list(LineString([(-837.6, -672.3), *COURSE[1:3], (-878.6, -638.1)]).buffer(2.7, cap_style="flat", join_style="mitre").exterior.coords)[:-1], None)]
GROUND = [(GRAVEL, LineString(COURSE).buffer(1.55, cap_style="flat", join_style="mitre")), (GRAVEL, Polygon([(-841.6, -676.5), (-840.2, -672.4), (-835.0, -670.6), (-832.6, -676), (-832.4, -683), (-838.5, -683.8)])),
          (GRAVEL, Polygon([(-885.5, -640.6), (-879, -642.6), (-878, -636), (-885.5, -635.6)])), (SAND, Polygon(PIT))]
CLEAR = [(p.x, p.y, 1.7) for p in (_LINE.interpolate(d) for d in range(0, int(_LINE.length) + 1, 2))] + [(-838.5, -678, 2.5), (-835.5, -678.5, 2.5)]
OWN_STEPS = {26026735}
LAMPS = [(-834.5, -674.4)]
