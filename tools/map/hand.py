"""What is set by hand in the area being built. The places of Lauttasaari are nothing anywhere else; `sights` is the area's own module, with the same names in it."""
from importlib import import_module

from shapely.geometry import Polygon
from shapely.geometry.base import BaseGeometry

from area import HOME, ID


class Nothing:
    """Stands in for a module: its lists are empty, its outlines have no area and its functions do nothing."""

    def __init__(self, name):
        self.of = import_module(name)

    def __getattr__(self, name):
        v = getattr(self.of, name)
        return Polygon() if isinstance(v, BaseGeometry) else (lambda *_: None) if callable(v) else type(v)() if isinstance(v, (list, set, dict)) else None


bjerges, brook, cafe, church, lauttis, manor = (import_module(m) if HOME else Nothing(m) for m in ("bjerges", "brook", "cafe", "church", "lauttis", "manor"))
try:
    sights = import_module("sights" if HOME else ID)
except ModuleNotFoundError as error:
    if error.name != ID:
        raise
    raise SystemExit(f"{ID} has no module of its own yet: copy tools/map/blank.py to tools/map/{ID}.py first.") from None
SITES = (lauttis, manor) if HOME else ()  # places where the ground has two levels


def given(name):
    """Something an area may have in its module, or an empty list."""
    return getattr(sights, name, [])
