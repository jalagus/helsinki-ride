"""Cutting outlines: valid ones, and quickly where one of the two covers the whole map."""
import math

import shapely
from shapely.geometry import MultiPolygon, Polygon, box


def _mended():
    """GEOS refuses to cut some outlines whose edges all but coincide, one in some hundred thousand: enough to end the build of a whole square after half an hour. Those few are cut again on a grid of a tenth of a millimetre.
    Whatever works at the first try comes out as it always did."""
    from shapely.geometry.base import BaseGeometry
    if getattr(BaseGeometry, "mended", False):
        return
    BaseGeometry.mended = True

    def again(name, plain):
        def cut(a, b, *rest, **more):
            try:
                return plain(a, b, *rest, **more)
            except shapely.GEOSException:
                if more.get("grid_size") is not None:  # who asks for a grid has a way of their own out of this (`overlay()`)
                    raise
                return plain(shapely.make_valid(a), shapely.make_valid(b), **{**more, "grid_size": 1e-4})
        cut.__name__, cut.__doc__ = name, plain.__doc__
        return cut
    for name in ("difference", "intersection", "union"):
        cut = again(name, getattr(shapely, name))
        setattr(shapely, name, cut)
        setattr(BaseGeometry, name, lambda self, other, grid_size=None, cut=cut: cut(self, other, grid_size=grid_size))
    BaseGeometry.__sub__, BaseGeometry.__and__, BaseGeometry.__or__ = BaseGeometry.difference, BaseGeometry.intersection, BaseGeometry.union


_mended()


def polys(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    return [p for part in getattr(g, "geoms", []) for p in polys(part)]


def clean(g):
    """Valid, and polygons only: repairs can leave stray lines and points behind."""
    if g.is_valid and g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    return MultiPolygon([q for p in polys(shapely.make_valid(g)) for q in polys(p.buffer(0))])


def clipped(g, b):
    """The part of `g` in a square. The quick way fails on slivers that all but vanish at its edge."""
    try:
        return shapely.clip_by_rect(g, *b.bounds)
    except shapely.GEOSException:
        return clean(g.intersection(b))


class Near:
    """A large outline, asked a place at a time: with the paving of the whole map every line that is cut by it takes a tenth of a second, and there are ten thousand."""

    def __init__(self, g, cell=100, rim=60):
        self.g, self.cell, self.rim, self.kept, self.rough = g, cell, rim, {}, {}

    def to(self, q):
        """The part of it round `q`, with more to spare than anything here reaches."""
        if q.is_empty:
            return Polygon()
        x0, z0, x1, z1 = q.bounds
        i, j = (math.floor((a + b) / 2 / self.cell) for a, b in ((x0, x1), (z0, z1)))
        b = i * self.cell - self.rim, j * self.cell - self.rim, (i + 1) * self.cell + self.rim, (j + 1) * self.cell + self.rim
        if x0 - 3 < b[0] or z0 - 3 < b[1] or x1 + 3 > b[2] or z1 + 3 > b[3]:
            return clean(clipped(self.g, box(x0 - 3, z0 - 3, x1 + 3, z1 + 3)))
        if (i, j) not in self.kept:
            c = i // 8, j // 8
            if c not in self.rough:
                w = 8 * self.cell
                self.rough[c] = clean(clipped(self.g, box(c[0] * w - 2 * self.rim, c[1] * w - 2 * self.rim, (c[0] + 1) * w + 2 * self.rim, (c[1] + 1) * w + 2 * self.rim)))
            self.kept[i, j] = clean(clipped(self.rough[c], box(*b)))
        return self.kept[i, j]
