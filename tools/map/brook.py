"""The small stream at Kasinonranta and the wooden footbridge over it.

The course is the hollow the city's height survey shows, from the culvert under the path in the north-east to the beach. The survey also
shows the deck, a metre and a half north-west of where OpenStreetMap has it. How the bridge looks is from the owner's photo; it is drawn in src/world/brook.ts.
"""

import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point

# x, z and the height of the water, from the culvert down to the sea.
COURSE = [(-335.6, 217.6, 1.13), (-336.8, 219.8, 1.12), (-339.2, 222.4, 1.10), (-341, 224.2, 1.08), (-341.7, 226.4, 1.06), (-342.5, 229.2, 1.04), (-343.6, 232.4, 1.02), (-345.6, 235, 1.01), (-347.6, 236.8, 1.0),
          (-349.2, 239.2, 0.99), (-351.6, 241.4, 0.98), (-352.6, 243.8, 0.97), (-354.2, 246.4, 0.96), (-356, 248.8, 0.95), (-358, 250.9, 0.94), (-359.7, 253.2, 0.94), (-361.1, 256, 0.93), (-362.2, 258.4, 0.92),
          (-363.4, 260.6, 0.91), (-365, 262.3, 0.90), (-366.8, 264.2, 0.87), (-368.2, 265.9, 0.82), (-370, 267.1, 0.72), (-372.2, 268.6, 0.64),
          (-374, 270.6, 0.55), (-375.5, 272.8, 0.45), (-378, 274.8, 0.34), (-381, 276.6, 0.24), (-384, 278.4, 0.14), (-387, 280.4, 0.05), (-389.8, 282, -0.03), (-392, 283.5, -0.10)]
LINE = LineString([p[:2] for p in COURSE])
DEEP, WIDE = 0.17, 0.55  # metres: the water in the middle, and half the width of the bed
# Middle of the bridge, which way it runs, half its length and half the width of its deck.
MIDDLE, ALONG, HALF_LONG, HALF_WIDE = (-365.0, 262.4), (0.669, 0.743), 2.6, 0.98
ENDS = [(MIDDLE[0] + s * HALF_LONG * ALONG[0], MIDDLE[1] + s * HALF_LONG * ALONG[1]) for s in (-1, 1)]
DECK = LineString(ENDS).buffer(HALF_WIDE, cap_style="flat")
BRIDGE_WAY, FENCES = 404008765, {1127876171, 1127876172}  # in OpenStreetMap
GRAVEL, SAND = 5, 10
# Before it reaches the sea the stream runs over open sand in a bed hardly deeper than a hand, and the path along the beach goes through it without a plank: a ford. Both from the city's photo.
OPEN = LINE.project(Point(-372.2, 268.6)), LINE.project(Point(-376.5, 273.6))  # metres along it from where the banks begin to flatten to where they are as flat as the beach
SHORE_PATH = LineString([(-370.5, 261.4), (-376.1, 269.8), (-376.1, 274.8), (-370.7, 285.7), (-368, 291)])
# On the beach the path stops at both ends of the deck, and sand and stones take over between them.
GROUND = [(SAND, SHORE_PATH.buffer(1.6)), (SAND, DECK.buffer(0.5).intersection(LINE.buffer(2.0))), (GRAVEL, LINE.buffer(WIDE + 0.12))]
TREES = [(-359.6, 260.4, "leaf", 10.5), (-357.8, 263.6, "leaf", 9),
         (-365.4, 258.9, "bush", 1.1, 0.9), (-364.2, 257.6, "bush", 0.8, 0.8)]


def shape(H, half):
    """Cut the bed and its banks into the ground."""
    x0, z0, x1, z1 = (int(math.floor(v)) + half for v in LINE.buffer(8).bounds)
    cut = np.s_[z0:z1 + 1, x0:x1 + 1]
    x, z = np.meshgrid(np.arange(x0, x1 + 1) - half, np.arange(z0, z1 + 1) - half)
    at = shapely.points(x, z)
    s, far = shapely.line_locate_point(LINE, at), shapely.distance(LINE, at)
    level = np.interp(s, [LINE.project(Point(p[:2])) for p in COURSE], [p[2] for p in COURSE])
    flat = np.clip((s - OPEN[0]) / (OPEN[1] - OPEN[0]), 0, 1)
    flat = flat * flat * (3 - 2 * flat)
    # Level in the middle, then a bank, steepest where the ground is high.
    deep, steep = DEEP - 0.10 * flat, 0.62 - 0.52 * flat
    bank = level - deep + np.clip(far - WIDE, 0, None) * steep
    share = np.clip((3.4 + 3.6 * flat - far) / (1.6 + 2.4 * flat), 0, 1)
    H[cut] = np.where(share > 0, H[cut] + (np.minimum(H[cut], bank) - H[cut]) * share, H[cut])
    # Right beside the bed the ground is never lower than the water.
    rim = (far > WIDE + 0.5) & (far < 2.4)
    H[cut] = np.where(rim, np.maximum(H[cut], np.minimum(level + 0.06 - 0.03 * flat, level - deep + (far - WIDE) * steep)), H[cut])


def bridge(H, half):
    """The deck for the game: it rises a little in the middle, from the path at both ends."""
    def ground(p, out):
        q = (p[0] + out * ALONG[0], p[1] + out * ALONG[1])
        return float(H[int(round(q[1])) + half, int(round(q[0])) + half])
    a, b = ground(ENDS[0], -1.2), ground(ENDS[1], 1.2)
    p = []
    for t in np.linspace(0, 1, 9):
        p.append((round(ENDS[0][0] + (ENDS[1][0] - ENDS[0][0]) * t, 2), round(ENDS[0][1] + (ENDS[1][1] - ENDS[0][1]) * t, 2), round(a + (b - a) * t + 0.04 + 0.64 * t * (1 - t), 2)))
    return {"o": [[round(v, 2) for v in q] for q in DECK.exterior.coords[:-1]], "p": p, "m": {}, "big": 0, "own": 1}
