"""Steps mapped as lines outdoors, for src/world/steps.ts to lay along the slope of the ground. Those modelled by hand are left out."""
import math

from shapely import STRtree
from shapely.geometry import LineString, Point

from hand import given

STONE = {"sett", "cobblestone", "unhewn_cobblestone", "rock", "stone", "paving_stones"}


def collect(ways, width, inside, own, built, known, say):
    """`own`: outlines and lines of what is made by hand, `built`: footprints, `known`: flights with a model, as in `stairs`. Returns [{p, w, m, n?, r?}]."""
    houses, out, left = STRtree(built), [], 0
    taken = STRtree([o for o in own if not o.is_empty] + [LineString([s["a"][:2], s["b"][:2]]).buffer(s["w"] / 2 + 1.5) for s in known])
    for w in ways:
        t = w["t"]
        if t.get("highway") != "steps" or w["id"] in given("OWN_STEPS"):
            continue
        line = LineString(w["pts"])
        if t.get("indoor") == "yes" or t.get("conveying") or t.get("covered") == "yes" or t.get("tunnel") not in (None, "no") or t.get("bridge") not in (None, "no") or str(t.get("layer", "0")).startswith("-") or str(t.get("level", "0")).startswith("-"):
            continue
        if line.length < 0.6 or not inside.contains(line) or len(taken.query(line, predicate="intersects")):
            left += 1
            continue
        if sum(line.intersection(built[k]).length for k in houses.query(line, predicate="intersects")) > 0.25 * line.length:
            left += 1
            continue
        s, n = t.get("surface", ""), t.get("step_count", "")
        out.append({"p": [[round(float(x), 2), round(float(z), 2)] for x, z in line.simplify(0.05).coords], "w": round(width(t), 2), "m": "wood" if s == "wood" else "stone" if s in STONE else "concrete",
                    **({"n": int(n)} if n.isdigit() else {}), **({"r": 1} if t.get("handrail") == "yes" else {})})
    say("steps", len(out), "left out", left)
    return out


LEAST, SIDE = 1.0, 1.8  # metres: the narrowest flight and the narrowest side way
STREETS = {"residential", "unclassified", "tertiary", "tertiary_link", "secondary", "secondary_link", "living_street", "pedestrian"}


def beside(flights, edges, say):
    """Steps that run along a way within its width: both widths are guesses, and whoever rides there would hit the side of the flight. The flight gets narrower first, then the way, but no street does."""
    lines, found = STRtree([LineString(f["p"]) for f in flights]), 0
    for e in edges:
        if "d" in e or e.get("t") or e["k"] in ("steps", "path"):
            continue
        way = LineString(e["p"])
        for i in lines.query(way.buffer(e["w"] / 2 + 2)):
            f, line = flights[i], lines.geometries[i]
            by = line.intersection(way.buffer((e["w"] + f["w"]) / 2, cap_style="flat"))
            by = max(getattr(by, "geoms", [by]), key=lambda g: g.length)
            if line.intersects(way) or by.geom_type != "LineString" or by.length < max(1.5, 0.4 * line.length):
                continue
            a, b = (way.interpolate(way.project(Point(by.coords[k]))) for k in (0, -1))
            if math.dist(a.coords[0], b.coords[0]) < 0.85 * by.length:  # it leads away from the way
                continue
            gap = way.distance(by)
            f["w"] = round(min(f["w"], max(LEAST, 2 * (gap - e["w"] / 2 - 0.1))), 2)
            if e["k"] not in STREETS:
                e["w"] = round(min(e["w"], max(SIDE, 2 * (gap - f["w"] / 2 - 0.1))), 2)
            found += 1
    say("steps made to fit beside a way", found)
