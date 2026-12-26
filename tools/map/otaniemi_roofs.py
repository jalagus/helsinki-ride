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
from keilaniemi_roofs import parts, pieces, solids

# Name in src/world/otaniemi/names.ts -> a point in each of the city's buildings it is made of. The points are also `NAMES` in otaniemi.py.
from otaniemi import DRESSED
from shapely.geometry import Point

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
        out[name] = list(pieces(own, everything))
        print(f"{name:34s} {len(out[name]):3d} parts {sum(len(p['w']) for p in out[name]):4d} walls, top {max(q[2] for p in out[name] for q in p['r'][0]):.1f}")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("// The best known buildings of the campus as the city measured them. Written by tools/map/otaniemi_roofs.py: do not edit.\n"
                   "// Source: City of Espoo, city model, bldg:building_lod2 (CC BY 4.0, https://kartat.espoo.fi/teklaogcweb/wfs.ashx).\nimport type { Part } from '../keilaniemi/measured';\n\n"
                   "export const MEASURED: Record<string, Part[]> = {\n" + "".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, separators=(',', ':'))},\n" for k, v in out.items()) + "};\n")
    print(OUT, OUT.stat().st_size // 1000, "kB")


if __name__ == "__main__":
    main()
