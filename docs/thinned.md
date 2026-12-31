# Where the map build leaves detail out

For the pass on looks, after the heights: the owner has lifted the limits on triangles and file sizes (30 December 2026). A list of places and numbers only; nothing has been changed.
"Tolerance" is how far a line may leave the drawn one when points are taken out. How much each saves has not been measured. Lines whose points are taken out for another reason (to find a direction, to calm a line that must not zigzag) are at the end.

## Likely worth making finer

| What | Where | Number now |
|---|---|---|
| Ground: cells of 4 m get heights every metre only where the coarse ones are off by more | `NEAR` in `build.py`, used in `fine_heights()` | 0.08 m; below that the difference is dropped |
| Ground: the finest step there is | `fine_heights()`, format of `ground.bin` | 1 m, and differences in whole centimetres; the 4 m grid in steps of 2 mm |
| Surfaces: corners of triangles within a tile | `pack()` in `build.py` | 16 bits over 200 m, so 3 mm: fine as it is |
| Surfaces from afar (500 m and on) | `CALM`, `SPECK`, `from_afar()` in `tiles.py` | bends smaller than a square of 3 m and specks under 8 m2 go; corners at whole metres |
| Outlines of houses | `building_list()` in `build.py` | tolerance 0.15 m; parts of up to 6 m2 left out |
| Roofs by storey (Espoo) | `storeys()` in `espoo.py` | tolerance 0.12 m, slivers under 0.4 m wide gone |
| Surfaces shared out by the photo (Espoo) | `spread()` in `espoo.py` | tolerance 0.2 m |
| Kerbs and edges of paving, rounded | `ease_outline()` in `curves.py` | tolerance 0.03 m |
| Sandy shore | `soft_shore()` in `curves.py` | tolerance 0.02 m |
| Shoreline handed to the game | `main()` in `build.py` | tolerance 0.15 m, 0.04 m at sand; rings under 8 m left out |
| Stony shore | `stony_shore()` in `build.py` | a point every 2 m, tolerance 0.15 m for its bed |
| Bare rock | `outlines()` in `outcrops.py` | tolerance 0.12 m, pieces under 2 m2 left out |
| Banks beside streets and at underpasses | `banks()`, `mouth_banks()`, `steep_banks()` in `build.py` | tolerance 0.25, 0.2 and 0.15 m |
| Ponds and reeds | `world()` and `reeds()` in `ponds.py` | tolerance 0.1 and 0.35 m; reeds under 12 m2 left out |
| Edges of woods and groves | `groves()` in `woods.py` | tolerance 0.4 and 0.2 m, round corners in 3 steps |
| Undergrowth | `woods.py`, the loop over `rng.permutation` | one try in every square of 2 m; per hectare up to 14-654 bushes, 70-260 young trees, 4-30 logs, 3 dead trunks, times a factor for clumps. Set for looks, not for size, but the squares of 2 m put a lid on it |
| Tram rails | `rails.py` | tolerance 0.015 m |
| Land beyond the map | `far.py` | squares of 20 m, houses simplified by 2.5 m and to whole metres, only what can be seen from chosen points |

## Not for size: leave alone unless the look itself is wrong

- `straighten()` in `walls.py` (0.6 m): a wall read off the 1 m survey zigzags without it.
- `frontage()` and `front_paths()` in `plots.py` (0.12-0.15 m), `lanes()` in `sports.py` (0.35 m, to find the corners of a track), `stand()` in `roofs.py` (0.3 m, to find corners for posts).
- `clear()` and `yard_drives()` in `kerbside.py` (0.05 and 0.4 m), `off_walls()` in `build.py` (0.08 m).
- Crumbs of surface under 0.01 m2, threads of green under 10 cm wide (`tile_mesh()`, `layered()` in `build.py`): faults of the drawings, not detail.
