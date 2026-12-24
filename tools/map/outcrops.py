"""Where bare rock breaks through.

OpenStreetMap draws outcrops with a few straight lines. In truth rock shows on
steps and knolls, and soil gathers in the hollows between, so the outline is
taken from the shape of the ground, with the drawn areas telling how much to expect.
"""
import contourpy
import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import Polygon


def bareness(survey, drawn, land):
    """Above 0 where rock is bare. `survey` has a height per metre, `drawn` marks the areas drawn as rock; the sea keeps rock beside it clean."""
    fine, mid, wide = (ndimage.gaussian_filter(survey, s) for s in (0.7, 2.2, 6.0))
    gz, gx = np.gradient(fine)
    steep = np.hypot(gx, gz)
    bulge = np.clip(fine - mid, -0.3, 0.3) * 1.6 + np.clip(mid - wide, -0.8, 0.8) * 0.42
    rng = np.random.default_rng(3)
    noise = sum(a * ndimage.zoom(rng.standard_normal((survey.shape[0] // s + 2,) * 2).astype(np.float32), s, order=1)[:survey.shape[0], :survey.shape[1]] for s, a in ((9, 0.10), (4, 0.07), (2, 0.04)))
    inside = np.clip((ndimage.distance_transform_edt(drawn) - ndimage.distance_transform_edt(~drawn)) / 7, -1, 1)
    return ndimage.gaussian_filter(np.clip(steep, 0, 1.2) * 0.75 + bulge + noise, 0.6) - 0.30 + 0.30 * inside + 0.32 * np.clip(1.3 - ndimage.distance_transform_edt(land) / 14, 0, 1) * drawn


def outlines(field, x0, z0, least=2.0):
    """Polygons where the field is above 0; its first cell's middle is at x0, z0."""
    points, offsets = contourpy.contour_generator(z=np.pad(field, 1, constant_values=-1.0), fill_type="OuterOffset").filled(0.0, 1e9)
    out = []
    for p, o in zip(points, offsets):
        rings = [p[a:b] + [x0 - 1, z0 - 1] for a, b in zip(o[:-1], o[1:])]
        g = Polygon(rings[0], [r for r in rings[1:] if len(r) > 8]).simplify(0.12)
        out += [q for q in shapely.get_parts(shapely.make_valid(g)) if q.geom_type == "Polygon" and q.area > least]
    return out
