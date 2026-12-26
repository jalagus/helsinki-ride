"""The kinds of ways in OpenStreetMap and what the game makes of them. Every kind needs a line here: a new one stops the build, so that no road vanishes unnoticed.

The game knows fewer kinds than the map. A big road is drawn and driven like the biggest one it knows, at its own width (`way_width` in build.py).
"""
from collections import Counter

# Kinds that the game has under their own name.
KNOWN = {"motorway", "motorway_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service",
         "track", "cycleway", "pedestrian", "footway", "path", "steps"}
DRIVEN = {"motorway", "motorway_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service"}
# Others, by the kind they become. Their own is kept in the tag `was`.
AS = {"primary": "secondary", "primary_link": "secondary_link", "trunk": "motorway", "trunk_link": "motorway_link",
      "road": "unclassified", "busway": "service", "bus_guideway": "service", "bridleway": "path"}
# Nothing to ride on, or not there (yet).
NOTHING = {"platform", "corridor", "elevator", "construction", "proposed", "planned", "abandoned", "razed", "disused", "demolished", "no", "raceway",
           "rest_area", "services", "bus_stop", "emergency_bay", "emergency_access_point", "escape", "via_ferrata", "ladder", "toll_gantry", "crossing"}


def settle(ways):
    """Gives each way its kind in the game. `ways` is a list of (id, tags); the tags are changed in place."""
    unknown = Counter()
    for _, t in ways:
        kind = t.get("highway")
        if kind in AS:
            t.update(highway=AS[kind], was=kind)
        elif kind is not None and kind not in KNOWN and kind not in NOTHING:
            unknown[kind] += 1
    if unknown:
        raise SystemExit(f"Kinds of ways without a rule in tools/map/kinds.py: {dict(unknown)}. Say there what the game makes of them.")


def cars_only(t):
    """A road for cars where nobody may cycle: a motorway or anything like it, or a main road signed so. The path beside it is a way of its own in the map.
    Smaller roads are open to the player whatever the sign says, for the game would fall into pieces without them."""
    kind = t.get("was", t.get("highway"))
    if t.get("bicycle") in ("yes", "designated", "permissive"):
        return False
    return kind in ("motorway", "motorway_link", "trunk", "trunk_link") or t.get("motorroad") == "yes" or kind in ("primary", "primary_link") and t.get("bicycle") in ("no", "dismount")
