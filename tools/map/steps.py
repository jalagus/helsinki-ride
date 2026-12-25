"""Steps mapped as lines outdoors, for src/world/steps.ts to lay along the slope of the ground. Those modelled by hand are left out."""
from shapely import STRtree
from shapely.geometry import LineString, Polygon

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
