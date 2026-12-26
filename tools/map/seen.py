"""Buildings one knows by sight across the water: how they look in the far shore of every map that sees them (far.py). Models of their own have them where one can ride up to them.

Places are metres of the map `area` they stand in; height is above the ground there. Colours after Keilaniemi's own models (src/world/keilaniemi/).
"""
import math

import keilaniemi
import numpy as np
from area import AREAS, E0, N0
from shapely.geometry import Point, Polygon

# How the lines of a front run, which one sees further than its colour: (direction, colour of the glass, its share of the front, metres from one line to the next, colour of the narrow ends if they are another).
# "level": ribbons of windows, "upright": ribs from the ground to the roof, "sheer": glass from edge to edge, which needs nothing more.
SHEER = ("sheer",)
NOKIA = ("level", "#6f8d92", 0.5, 3.85)

# area, point in it, height, material as in farShore.ts, colour, outline where the open map has none or a wrong one, lines
KNOWN = [
    ("otaniemi", (207, 728), 83.6, "concrete", "#c2bcae", None, ("upright", "#4f6b7a", 0.5, 4.6)),  # Finago Tower
    ("otaniemi", (173, 960), 45, "glass", "#a4d2c0", None, SHEER),  # Keilasatama 5
    ("otaniemi", (266, 711), 52, "concrete", "#cfcec8", [(264.6, 722.9), (281.3, 716.3), (271.6, 691.8), (246, 701.9)], ("level", "#4a585e", 0.55, 3.15)),  # Keilaniementori 3, finished after the survey
    ("otaniemi", (91, 1040), 72.6, "glass", "#5aa6bd", None, SHEER),  # Kone Building
    ("otaniemi", (205.5, 620), 45, "metal", "#2f58a6", None, ("upright", "#56708a", 0.55, 2.6, "#cfd0cb")),  # Keilaranta 1: panels of blue between the windows, pale at its ends
    ("otaniemi", (14, 1025), 56, "metal", "#a5824a", None, ("upright", "#4e5f63", 0.6, 3.0)),  # Keilaniemen Portti, behind a frame of gilded wood
    *[("otaniemi", p, 33, "glass", "#b4c4bf", None, NOKIA) for p in [(76, 1137.3), (92.3, 1301.5)]],  # Nokia House, glass with a pale print
    ("otaniemi", (164, 827), 16, "concrete", "#d0d3d0", None, ("level", "#4b6b7a", 0.6, 3.9)),  # Keilalampi
    *[("otaniemi", p, None, "concrete", "#e3e4e0", None, ("level", "#5b6d74", 0.45, 3.6)) for p in [(299.4, 563.4), (353.7, 546), (403.9, 530.4), (294.7, 469.7), (353.6, 453.8), (411.7, 413.2)]],  # the white offices of Keilaranta
]


def _beside(u0, u1, v0, v1):
    """A rectangle in the axes of Finago Tower, as in src/world/keilaniemi/towers.ts (`FINAGO`)."""
    ox, oz, dx, dz = 193.0, 702.6, 8.0 / math.hypot(8, 3.2), -3.2 / math.hypot(8, 3.2)
    return Polygon([(ox + dx * u - dz * v, oz + dz * u + dx * v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))])


def _falling(ring, fall, step=12):
    """A house whose roof falls, as steps of flat roofs: `fall` gives its height by z + 0.25 (20 - x), as `porttiRoof` in towers.ts."""
    p, out = Polygon(ring), []
    for q in range(int(fall[0][0]), int(fall[-1][0]), step):
        strip = p.intersection(Polygon([(-200, q - 55), (200, q + 45), (200, q + step + 45), (-200, q + step - 55)]))
        tall = float(np.interp(q + step / 2, *zip(*fall)))
        out += [(g, tall) for g in getattr(strip, "geoms", [strip]) if g.geom_type == "Polygon" and g.area > 40]
    return out


# Buildings modelled by hand whose shape no data has: outlines and heights of their parts, after the model.
PARTS = {"Finago Tower": [(_beside(0, 8.6, 0, 60), 83.6), (_beside(-7.3, 0, 8.2, 50.1), 75), (_beside(8.6, 14.9, 8.2, 50.1), 75),
                          (Polygon([(179.5, 689.5), (220.2, 673.3), (245.9, 736.8), (224.6, 745.4), (207, 703), (188.6, 711.6)]), 9)],
         "Keilaniemen Portti": _falling(keilaniemi.OUTLINES["Keilaniemen Portti"]["p"], [(936, 53), (958, 53), (975, 48), (1000, 38), (1025, 28.5), (1050, 19), (1070, 12.5), (1090, 7), (1110, 4)])}


def dress(houses, home):
    """Gives the houses in `houses` (outline, height, kind, name) what is known of them, and adds those that are missing. Returns the list and {number in it: (material, colour, lines)}."""
    looks = {}
    for area, (x, z), tall, stuff, colour, ring, lines in KNOWN:
        a = AREAS[area]
        dx, dz = a.e - E0, N0 - a.n
        at = Point(x + dx, z + dz)
        if home.contains(at):
            continue
        own = Polygon([(u + dx, v + dz) for u, v in ring]) if ring else None
        k = next((k for k, h in enumerate(houses) if h[0].contains(at)), None)
        if k is None:
            if own is None:
                continue
            k = len(houses)
            houses.append((own, tall, 1, ""))
        p, h, _, name = houses[k]
        houses[k] = (own or p, tall or h, 1, name)
        looks[k] = (stuff, colour, lines)
    return houses, looks
