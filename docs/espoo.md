# Espoo: first a draft of all of it, then place by place

Asked for by the owner on 30 December 2026. Order of work, from the owner's own words:

1. A crude version of the whole of Espoo: all the roads, and roughly what is where. Crude houses are fine.
2. A list of areas with how complete each is (`docs/areas.md`), kept up to date from then on.
3. The game is about cycling: heights of ground and roads are right everywhere before anything is made prettier.
4. Then the main living areas, one after another.

## What the draft is

- One more sheet, `espoo`, that covers the city and Kauniainen inside it (border from OpenStreetMap, 300 m wider), in the block format the game already has. The game gets no second way of loading or drawing: a block of the draft is a block, only a light one.
- Its middle is at (-9600, -8400) in the world's metres, `half` 15000: x -24600 to 5400, z -23400 to 6600. ETRS-GK25: E = 25493300 + x, N = 6671600 - z. Blocks exist only inside the border, and where there is more than open sea.
- Whatever a finished sheet (`build.py`) covers is taken from that. A new finished sheet simply takes its place out of the draft at the next join. No seams are drawn by hand against the draft: ways are tied and heights flow together along the edge.
- Size does not matter (the owner, 30 December 2026: "as nice looking as it can", GitHub Pages need not carry it). The first draft was held to 25 kB a block; that limit is gone. What still counts is what loads around a rider.
- Once the heights are right the draft gets richer: ground of 1 m everywhere, true outlines of houses, all measured trees, kerbs, lane markings, lamps, signs and fences. The straightest way there is to run `build.py` over the whole city in squares that lie side by side, so that the draft is left only where no square has been made yet.
- Files of blocks that did not change stay byte for byte the same, or the history of the repository grows by the whole city each time.

## Sources

- Ways, bridges, land use, names: OpenStreetMap (ODbL). Raw answers are kept in `tools/map/cache/city/`.
- Ground: national elevation model, 2 m (National Land Survey, CC BY 4.0), as in `national.py`. It has no bridges in it.
- Water, houses, measured heights: City of Espoo (CC BY 4.0), as in `espoo.py`, where it saves guessing. Layers that ask for a login are left alone.
- Trees and rock: HSY's land cover and canopy (CC BY 4.0), as in `woods.py`.

## Heights of ways

- A way lies on the ground of the survey, evened along its line so that nobody feels the grain of a 2 m grid, and level across.
- A bridge runs evenly from bank to bank. Ways beneath keep to the ground.
- A way mapped as a tunnel under a road is a cutting there, and the road above gets a short bridge over it. Long tunnels (Ring II, metro) are left out of what can be ridden.
- Checked against what the city has measured itself (`kanta:Korkeuspiste`, street lines with heights): `tools/map/heights.py` reports by area how far off the ground and the ways are, and where the worst spots are. No area counts as done with its heights failing.

## Draft: where it stands

Stopped on 30 December 2026, for WebGPU goes first. Installed is world `119bdca2c0`, made by the tools in the repository. A newer world, `f4e3a52de7`, is better in most counts but not in all, so it was not taken in. It lies with its tools, scripts and results in `/Volumes/Untitled/helsinki-ride/scratch/agentA-tools`.

| | `119bdca2c0` | `f4e3a52de7` |
|---|---|---|
| districts that pass `heights.py` | 55 of 70 | 58 of 70 |
| points left out of the build where the way is over 0.5 m off | 0.78 % | 0.64 % |
| the same for the ground | 1.60 % | 1.45 % |
| false steep | 4257 m | 3916 m |
| ways under water, too little room under a bridge, bad bridge ends | 1, 6, 1 | 0, 2, 1 |
| **jolts** | **52** | **58** |
| **`blocks.test.ts`** | passes | **1 of 16 fails** |
| faults of `ride.mjs`, EVERY=40, same checker | 22 | 17 |

What keeps the newer one out (places in the world's metres):

- `blocks.test.ts`, ground of Otaniemi: 2 points up to 0.11 m off, the worst at 306, 1549 in the sheet's own metres, by its southern edge. Cause not found. In all, 16 blocks of Otaniemi and 3 of Munkkiniemi differ from the installed world, all in the outermost rows of those sheets.
- Luukki fails anew: a path under Vihdintie (-11827, -18798) has 1.16 m of room and a jolt, and false steep is 2.13 (was 1.73).
- Matinkylä: the cycleway under Piispansilta (-7846, -680) has 2.47 m of room and the worst jolt. Likely cause: measured points of the bridge also hold the way beneath. `scripts/p44.py` is a change against that, never run.

Districts that fail in the newer one: Luukki, Otaniemi (end of Hagalundinsilta, which its own sheet draws), Henttaa, Högnäs, Karhusuo, Matinkylä, Velskola, Kolmperä, Lakisto, Kaupunginkallio, Kauniainen, Tali shore (no city data). The worst places:

- Henttaa (-7356, -2944): the city measures 1.7 m below the national model, and only points left out of the build say so there. This is why it got worse. The world from all points should mend such places.
- Kauniainen (-10326, -6999): 0.7 to 1.0 m too high on a bridge and beside it.
- Karhusuo (-14378, -7691): the model is 2 m above the city's points and the way still 1 m.
- Högnäs (-11539, -9060): the way was pulled 1.3 m down, though the model is only 0.25 m off. At (-11191, -7677) the model itself is 1 m off.
- Kaupunginkallio (-12680, -5222): the model is 1.2 m off, the way 0.6 m.
- Kolmperä and Lakisto: mostly false steep (9.8 and 2.3), not looked into.

How to go on:

1. Bring over only these: `areas.py`, `draft.py`, `draft_area.py`, `draft_check.py`, `draft_decks.py`, `draft_edges.py` (new), `draft_fetch.py`, `draft_ground.py`, `draft_join.py`, `draft_measured.py`, `draft_ways.py`, `heights.py`, `merge.py`. The other tools in that copy are older than the repository's.
2. Mend the three points above and run `scripts/full.sh`, after setting the paths in `env.sh` (heights, game tests and sample ride: about 20 min, 7.4 GB at most when last measured).
3. Only then build what ships, with `ALL_POINTS=1` for `draft.py`, `merge.py` and `join.mjs`. That way is written but has never been run. The build without it leaves out a tenth of the points and is the only one whose heights are an independent test. Ways are moved sideways by all of the city's lines in both.

For the richer draft: the city's registers are downloaded (`cache/city/detail` on the external disk, 438 km²) and `draft_register.py` reads them: 98,051 lamp posts, 54,735 surveyed trees, 144,180 outlines of streets and parks. Nothing uses it yet. Order, by what is seen most from a bike: kerbs and road markings, lamps, ground classes at 1 m, corners and pitched roofs of houses, all trees of HSY, finer ground. A block of the draft now takes the ground worker 227 ms (median, on a busy machine); measure again with `scripts/ground.mjs`.

## Levels in the list of areas

0 nothing, 1 draft (roads, ground, crude houses), 2 heights and roads checked, 3 finished sheet from `build.py`, 4 corrected by hand: landmarks, entrances, yards, 5 inspected and nothing known to be wrong.

## Finished sheets: where they stand

Written on 30 December 2026, when work on the map was put aside for WebGPU. None of the three below is in `public/map/`. Leppävaara and Tapiola as last built, the logs and the scripts for looking into them are in `/Volumes/Untitled/helsinki-ride/scratch/agentD-sheets/` (its `README.txt` says what is what).

**Both sheets are older than the tools.** After they were built the ground was mended by the rules listed further down, tried on the ground alone (`rig.py`) and in a small square, not in a whole build. The first step on coming back: build both again (40 and 45 min, 5.4 and 7.8 GB, one at a time or two at most), then `far.py` with all sheets side by side, `settle.mjs`, `heights.py`, `audit.py` and the tests with `MAPS=<folder>`.

| | Leppävaara | Tapiola | Olari |
|---|---|---|---|
| Whole build | runs through, no step failed | runs through, no step failed | **stopped after 35 min, no sheet** |
| Ways against the city's heights: middle, 90 %, 99 % | 0.06, 0.16, 0.36 m | 0.06, 0.15, 0.31 m | not measured |
| `heights.py`, own district | fails: false steep 2.9 m/km, 4 steps, 2 deck ends | fails: 1 wet, 1 low, 2 deck ends (false steep 1.7) | not run |
| Tests with `MAPS` | 20 fail, 378 pass | 15 fail, 379 pass | not run |
| `audit.py` | 6 faults | 4 faults | not run |
| Ways steep though the model is even, before and after the mends (ground alone) | 872 m, 598 m | 728 m, 410 m | 758 m after |

`heights.py` is not wholly independent here: the city's points it asks also went into the ground.

### Leppävaara: what fails, and why

- Steps at Linnoitussilta and Pikkulinnunsilta, and most of the false slopes: `named_bridges()` took the banks before a bridge for the bridge. This is what made the heights worse from the second build to the third. Mended since.
- Kehä I at (-1132, 1456) had a step of 8 m across it, and Kurkijoenpuisto a bank along its middle: the national model was flown over building works. Outlined by hand (`STALE`), mended since on the ground alone.
- Trams: 194 kerbs across the bed near (-1483, 1166) and (-1221, 80), a track 1.4 m off its ground. At (-1221, 80) the walk below the retaining wall had pulled the station down; since the mends the station is level, but **about 5 m of ground beside that wall, x -1220, z 72 to 78, now stands 1.8 m too high**: a way's own correction is laid over its whole width and a little more, across the wall. `_laid()` in `espoo.py` ought to stop at walls as `_along()` does. A post of the tram's wires at (-1077, -59) stands in a path (`src/world/hung.ts`). The bridge at (-1085, -75) lies 7 to 8 m off in the test's reading: not looked into.
- Rails doubled at (-1304, 105) and (-227, -158); flights without room at (-1312, 100) and (-1394, -858); a step of 0.32 m on the cycleway at (-1446, 316) beside a service tunnel: not looked into.
- A wall is cut into the carriageway of Anna Sahlsténin katu at (-336, 651), beside a building site, so cars stand in it. Idea: no cut of a retaining wall inside a carriageway.
- Ponds: way over the pond at (-1580, -679), pond at the sheet's edge (1602, -321). `joined()` in `ponds.py` is meant for the first; not seen in a whole build.
- 52 and 75 places without ground under water, by the test: not looked into.
- Audit: five streams left out (two overgrown ditches, a real one that falls at (-397, 271), which the build cannot draw) and a service way 1.1 m through a house at (-436, 502).
- Houses of other maps 5 m off, in both sheets: the far land was older than its neighbours. `far.py` has since run for both with all sheets side by side (the copies have it), and the test (`farShore`) passes on all six once it has run for Otaniemi and Munkkiniemi as well: do that when these two are installed.

### Tapiola: what fails, and why

- Mankkaa, 12 steps and 6 low: Ojanhaaransilta, the same fault of `named_bridges()`. Niittykumpu, deck ends and kerbs at Haukilahdenkatu: a ramp and a street read as one deck. Both mended since on the ground alone.
- Merituulentie at (736, -4) had a hill of 7 m, from heights measured on the terrace above it. Mended since (`storeys_up()`). The terrace itself is 24 m broad and is drawn only as wide as the cycleway on it.
- Cars off the road on Visakoivunkuja (-309, -1521); 25 places where a wall stands in a lane at (1013, 641), whose cause, a hump in the ground, is mended; a bridge railing at (-1472, 682); a fence at (334, -550) and a rail at (376, 161) in a way; 3.5 % of the tram rails stand high, 3 allowed; one face that looks the wrong way; turns at (1350, -1335), (-514, 989), (-770, 1174) and (647, -1407): the last six not looked into.
- Still steep on the ground alone: ramps between walls at (-1315, 386) (real, very likely too steep in ours), Helmakuja (724, 77) and (685, 69), the car park at (-1348, 1456) whose road was dug 2.5 m deeper after the model was flown.
- Audit: water that is land at (-865, -485), 2355 m2; a cycleway 1.1 m through a house at (-1557, 60); houses in each other at (384, 43); a hump at (764, 79), since corrected by `DUG`.

### Olari: what the trial in the west showed

- First whole build of a sheet with no data from Helsinki. Everything up to the paving beside walls ran, with heights, water, ways, houses, bridges (72), roofs and markings; it then ended in `tidy.slivers()`: GEOS refused to cut two outlines whose edges all but coincide, at (-9, -1067). `nearby._mended()` now cuts such outlines again on a grid of 0.1 mm wherever the build cuts anything. Tried on an outline of that kind, **not on Olari itself**.
- So the steps after that one (triangles, ground, far land) have been seen in the west only in small squares.
- It needed 8.3 GB and is slower than the others: strips between road and pavement 397 s, bare rock 296, scraps across tram tracks 158 (there are no trams), sunken slots 142, crumbs 137, front doors 134. All of these work on the outline of the whole sheet at once.
- On the ground alone its ways keep to the city's heights as well as the others do (middle 0.021 m, 90 % 0.081 m). To look at first: Piispansilta (-249, 122), Länsiväylä's deck (638, -201), Kalastajantie (-1022, 306), Tynnyriaukio (-409, 455), footways at (956, -773) and (1485, -814).
- It is not registered. Its entry for `area.py` and those of Kilo, Mankkaa and Espoon keskus are in `next-squares/` of the folder above; data and wall colours of all four are fetched.

### Rules made for this, and what they do to the sheets that are installed

The rows are in `modelling-an-area.md` from "Steps of several metres where a bridge began" on. They hold for new sheets only (`underpass.FOUND`): the ground of Otaniemi, Kuusisaari and Munkkiniemi comes out the same to the last digit as with the tools of the third build, compared before surfaces are laid on it. Whole builds of those three with the last tools were not made.

### What is thinned to save space

The whole list is in [thinned.md](thinned.md); nothing in it has been changed yet. Most worth making finer, in this order:

- Ground: 1 m heights only where the 4 m grid is off by more than 8 cm (`NEAR` in `build.py`), and no finer than 1 m anywhere.
- Outlines of houses: tolerance 0.15 m, parts of up to 6 m2 left out; roofs by storey 0.12 m.
- Banks 0.15 to 0.25 m, bare rock 0.12 m and nothing under 2 m2, shoreline 0.15 m, stony shore a point every 2 m.
- Woods: edges 0.2 to 0.4 m; bushes, young trees and logs by a number per hectare.
- Seen from 500 m and on: bends under 3 m and specks under 8 m2 go; land beyond the map in squares of 20 m, houses there simplified by 2.5 m.

## After that: a level above Ultra

"Maximum", for a computer faster than the owner's Mac (proposed 30 December 2026, after the heights): blocks in full out to 2-3 km instead of 1, whole trees and small parts of houses much further than today's 110 and 260 m, several times the 16 cars, 5 cyclists and 9 walkers, never a lower resolution. Low and Medium stay light. No ready-made assets, as ever.
