"""Writes src/world/otaniemi/measured.ts: the roofs of the best known buildings of the campus as the city measured them, and of their walls the parts that can be seen.

    AREA=otaniemi uv run tools/map/otaniemi_roofs.py

Source: City of Espoo, city model, bldg:building_lod2 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx). Positions are metres on Otaniemi's map, heights metres above the sea.
"""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "shapely>=2.1"]
# ///
import json
from pathlib import Path

from area import CACHE
from keilaniemi_roofs import once, parts, pieces, solids

# Name in src/world/otaniemi/names.ts -> a point in each of the city's buildings it is made of. The points are also `NAMES` in otaniemi.py.
from otaniemi import DRESSED
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

# What the city's model leaves out though its photo shows it: roof, and walls as in `pieces` (the building lies to the right of each, seen from outside). `holes` below finds such places.
MISSING = {"Kandidaattikeskus": [  # one sector of the fan over the great hall
    {"r": [[[31.79, -493.33, 28.09], [31.93, -501.74, 35.82], [36.5, -501.45, 35.72], [36.04, -493.05, 28.1]]], "s": 1,
     "w": [[31.93, -501.74, 35.82, 36.5, -501.45, 35.72, 15.73], [36.5, -501.45, 35.72, 36.2, -499.5, 33.95, 15.73]]}]}


def holes(name, own):
    """Says where a building is open to the sky: gaps between its roofs that a wall stands beside."""
    roof = unary_union([Polygon([q[:2] for q in p["r"][0]]).buffer(0.05) for p in own if len(p["r"][0]) > 2])
    for g in getattr(roof, "geoms", [roof]):
        for r in g.interiors:
            h = Polygon(r)
            if h.area > 1.5 and not h.buffer(-0.4).is_empty:
                print(f"   {name}: nothing over {h.area:.0f} square metres at {h.representative_point().x:.0f}, {h.representative_point().y:.0f}: a yard, or a piece the model lacks?")


OUT = Path(__file__).resolve().parents[2] / "src" / "world" / "otaniemi" / "measured.ts"


def main():
    known = list(solids(CACHE / "espoo" / "bldg_building_lod2.xml"))
    found = {}
    for name, places in DRESSED.items():
        faces = []
        for x, z in places:
            hit = [f for _, f in known if any(g.contains(Point(x, z)) for g, _ in f)]
            assert hit, (name, x, z)
            faces += max(hit, key=lambda f: sum(g.area for g, _ in f))
        found[name] = parts(faces)
    everything = [p for ps in found.values() for p in ps]
    out = {}
    for name, own in found.items():
        out[name] = once(list(pieces(own, everything)) + MISSING.get(name, []))
        holes(name, out[name])
        print(f"{name:34s} {len(out[name]):3d} parts {sum(len(p['w']) for p in out[name]):4d} walls, top {max(q[2] for p in out[name] for q in p['r'][0]):.1f}")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("// The best known buildings of the campus as the city measured them. Written by tools/map/otaniemi_roofs.py: do not edit.\n"
                   "// Source: City of Espoo, city model, bldg:building_lod2 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx).\nimport type { Part } from '../keilaniemi/measured';\n\n"
                   "export const MEASURED: Record<string, Part[]> = {\n" + "".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, separators=(',', ':'))},\n" for k, v in out.items()) + "};\n")
    print(OUT, OUT.stat().st_size // 1000, "kB")


if __name__ == "__main__":
    main()
