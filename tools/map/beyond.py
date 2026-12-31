"""The ground beyond the world's edge, coarsely, from the national elevation model: tools/map/beyond.bin.gz, from which tools/sketch.ts draws the land that goes on there.
Made once and kept, for the sheets it needs are 1 GB:   MAP_STORE=folder uv run tools/map/beyond.py
The file: west and north edge, metres of a square, columns and rows (five whole numbers of 32 bits), then a byte for each square, row by row: 0 sea, 255 not known, else metres above the sea."""
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pyproj", "tifffile", "imagecodecs"]
# ///
import gzip
import os
from pathlib import Path

import numpy as np

os.environ["AREA"] = "lauttasaari"  # the world's metres are those of the first sheet
import national  # noqa: E402
from area import E0, N0  # noqa: E402

X, Z, STEP, N = -28000, -26800, 40, 860
SEA = 0.5  # the model has the sea at up to 0.33 m, each sheet at the level of the day it was measured


def main():
    k = (np.arange(N) + 0.5) * STEP
    x, z = np.meshgrid(X + k, Z + k)
    h = national.at(E0 + x, N0 - z)
    byte = np.where(np.isnan(h), 255, np.where(h < SEA, 0, np.clip(np.round(h), 1, 254))).astype(np.uint8)
    out = Path(__file__).parent / "beyond.bin.gz"
    out.write_bytes(gzip.compress(np.array([X, Z, STEP, N, N], "<i4").tobytes() + byte.tobytes(), 9, mtime=0))
    print(f"{out}: {out.stat().st_size / 1024:.0f} KB, {np.isnan(h).mean():.0%} not known")


if __name__ == "__main__":
    main()
