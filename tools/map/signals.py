"""Traffic lights as OpenStreetMap has them, for src/world/signals.ts to put up masts and give each junction its turns."""
import json
from collections import defaultdict

import numpy as np
from shapely.geometry import Point

from area import CACHE

CARS = {"motorway_link", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link", "residential", "unclassified", "living_street", "service"}
ON_ROAD, CROSSING, MEETING = 0, 1, 2


def collect(osm, inside, say):
    """[[x, z, kind, dx, dz, way]]: kind 0 lights before a junction, 1 a crossing with lights, 2 lights mapped as the very point where roads meet;
    dx, dz where the road leads; way 1 if they are only for those who go that way, -1 only for those who come against it, 0 both."""
    kinds = {}
    for e in json.loads((CACHE / "osm.json").read_text())["elements"]:
        t = e.get("tags", {})
        if e["type"] != "node":
            continue
        if t.get("highway") == "traffic_signals":
            kinds[e["id"]] = (ON_ROAD, t)
        elif t.get("highway") == "crossing" and ("traffic_signals" in (t.get("crossing"), t.get("crossing:signals")) or t.get("crossing:signals") == "yes"):
            kinds[e["id"]] = (CROSSING, t)
    at = defaultdict(list)
    for w in osm.ways:
        t, pts = w["t"], w["pts"]
        if t.get("highway") not in CARS or t.get("tunnel") not in (None, "no"):
            continue
        for k, n in enumerate(w["nodes"]):
            if n not in kinds:
                continue
            a, b = np.array(pts[max(0, k - 1)], float), np.array(pts[min(len(pts) - 1, k + 1)], float)
            if np.linalg.norm(b - a) < 0.2:
                continue
            one = t.get("oneway") in ("yes", "1", "true") or t.get("junction") == "roundabout"
            at[n].append((np.array(pts[k], float), (b - a) / np.linalg.norm(b - a), int(one), 1 if 0 < k < len(pts) - 1 else 0))
    out, off = [], 0
    for n, (kind, t) in kinds.items():
        if n not in at:
            off += 1
            continue
        p, d, way, _ = max(at[n], key=lambda q: q[3])
        if not inside.contains(Point(p)):
            continue
        if kind == ON_ROAD and any(abs(float(np.dot(d, q[1]))) < 0.8 for q in at[n]):
            kind = MEETING
        only = {"forward": 1, "backward": -1}.get(t.get("traffic_signals:direction"), 0)
        out.append([round(float(p[0]), 2), round(float(p[1]), 2), kind, round(float(d[0]), 3), round(float(d[1]), 3), way or only])
    say("traffic lights", len(out), "before a junction", sum(q[2] == ON_ROAD for q in out), "crossings", sum(q[2] == CROSSING for q in out), "where roads meet", sum(q[2] == MEETING for q in out), "not on a road for cars", off)
    return sorted(out)
