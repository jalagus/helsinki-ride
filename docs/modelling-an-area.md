# Modelling an area of Helsinki

How to take a part of the city from open data to something that looks right, in an order that avoids doing work twice.
Every rule here comes from something that was wrong and had to be fixed, first in Lauttasaari, then on the islands north of it. When you fix something new, add its rule (see the last section).

## The idea

1. **Rules first, hand work last.** A rule in the build improves every place at once. Model by hand only what people know by sight.
2. **Measure, do not guess.** Positions come from open data or the aerial photo, looks from photographs of the real place.
3. **Look at it.** Data that passes every test can still look wrong. Take a picture, compare it with the real place, fix the worst thing, repeat.

## Steps

### 1. Choose the area and get the data

Give the area a line in `AREAS` in `tools/map/area.py` (middle, half the width in multiples of 400 m, the box for OpenStreetMap), and the piece of the forest
inventory that covers it (`FOREST_GRID`). Copy the empty lists of `tools/map/kuusisaari.py` to a module with the area's name. Then:

```bash
AREA=kuusisaari uv run tools/map/fetch.py    # each area has its own folder in tools/map/cache
AREA=kuusisaari uv run tools/map/build.py    # 80 s for 1.2 km2 of land, about 5 min for Lauttasaari
```

Without `AREA` every tool works on Lauttasaari. `MAP_OUT=<folder>` builds somewhere else, to compare: after changing a shared rule, Lauttasaari should come out as it was, or better on purpose.

Look at the finished map from above before looking at it in the game: one connected road network, no land cut off in a straight line, no slivers.

**Where each thing goes.** A map is a world of its own, with its middle at 0, 0. Neighbouring maps are joined where a bridge or road leaves one and enters the other (`src/world/crossings.ts`):
they must overlap there, by 40 m or more.

| What | Where |
|---|---|
| Corrections to the data, names, outlines, ground, terraces, trees set by hand | `tools/map/<area>.py` (Lauttasaari's are in `sights.py`, `lauttis.py` and others) |
| Starts, sights, boat routes, swans, furniture and models at fixed places | `src/areas/<area>.ts`; register it in `src/areas/index.ts` |
| Models of buildings the map has | A file in `src/world/`, chosen by name in `BY_NAME` in `landmarks.ts` |

`facades.py` reads a survey that covers Lauttasaari only, so elsewhere walls get their colour from the register and OpenStreetMap.

**At a city border** the survey, the sea and the city's drawing all end. Set `SURVEYED` to where they end and `KNOWN` to how far the area is still drawn: between them the shore comes
from OpenStreetMap and the ground carries on from the nearest known heights. Put `KNOWN` in the water, not across an island.

**Research before modelling.** List what people know the place for, with position, looks, size and a source for each fact, and check in the newest aerial photo that it still stands:
a shopping centre that every web page describes had been pulled down.

### 2. Find what is missing

```bash
uv run tools/map/empty.py                # places the data names but where nothing stands, most important first
uv run tools/map/empty.py -474 220 80    # near one point
```

Go through the list from the top. For each kind that appears more than twice, write a rule. For single things decide whether they are worth hand work.
The list knows only what OpenStreetMap knows: also look at the aerial photo of every shore, square and park.

### 3. Compare with the real place

```bash
uv run tools/map/aerial.py -474 220 40   # the city's 5 cm photo with a grid in the game's metres
AREA=lauttasaari node tools/look.mjs name '[[-484,234,3.4,-473,219,1,13.6,60]]'   # the game from the same place; needs npm run dev
```

Take each place at eye height (1.7 m) from where people pass, once from above, and at 9, 13.6, 20.7 and 23 h. In the aerial photo shadows give heights:
compare with something whose height is known, such as a lamp post. Photos are for measuring and looking only. Nothing from them goes into the game.

### 4. Fix by rule, then by hand

Work down this order, since each level hides faults in the next: ground heights → road edges and kerbs → surfaces → buildings → trees → fences and walls → furniture → people, cars and boats → light.

Hand work goes in a file of its own, with places in the map's metres and shapes that face +z. Say in the first line where the measures were read.
If the data draws the same thing, switch the data off for that place (`OWN_FENCES`, `OWN_YARDS`, `NAMES` in `sights.py`).

### 5. Check

```bash
npm run lint && npm run typecheck && npm test
```

Then walk and ride through the place in the game, by day and by night, and on Low.

## Rules

*In the build* means it happens by itself in a new area. *Check* means someone must look.

### What the data gets wrong

| Seen | Rule | Where |
|---|---|---|
| Playgrounds, courts and gyms were empty ground | Every mapped one is furnished by its kind and size | In the build: `yards.py`, `yards.ts` |
| Cars parked on tennis courts | Asphalt with a court on it is no car park | In the build: `off_cars()` |
| A hall stood on a football pitch | Leave out what is tagged `air-supported` or `seasonal=winter`, and a hall that covers an outdoor pitch exactly: it is summer in the game | In the build: `building_list()` |
| Pitches were all gravel | The city's drawing calls pitches gravel, or whatever lies round them. Trust the map's surface, then the sport | In the build: `COURT` |
| A fence with no way in | Fences open where a path goes through. Where no path is mapped, look for the gate in the photo | In the build: `gates()`; check gyms and dog parks |
| Heights included small bridges, works and pits | Take them out before anything is laid on the ground | In the build: `without_bridges()`, `tidied()`; list dug-up places in `sights.DUG` |
| Walls became slopes | Find steps in the 1 m survey and cut the ground there | In the build: `walls.py` |
| A street drawn beside its road, or bent wrongly | Compare lanes with the city's carriageway | `lanes.test.ts` finds them; correct in `MOVED` and `REDRAWN` |
| Forests too thin or of the wrong trees | Plant from the measured canopy, not from outlines | In the build: `woods.py` |
| Stairs drawn as painted slopes | Model stairs at any landmark as steps | Check every landmark |
| Beaches ended in a step of half a metre and an angular outline | Where sand meets the sea, round the shoreline and lay the sand at about 1 in 12, measured from the shoreline itself: on so gentle a slope 4 cm of height moves the water by half a metre | In the build: `curves.soft_shore()`, `beach_slope()`; `beach.test.ts` |
| A building in the map covered only half of the real one, and its wing stood beside it as a shed | Compare the outline with the roof in the aerial photo. One roof is one building | Check buildings modelled by hand; `cafe.py` shows how to join them |
| A path ran across a terrace built later | Paths go round it | In the build: `round_decks()`, for the terraces in `cafe.FLOORS` |
| A stream under a bridge was missing | Small water is often not mapped. Look where paths have bridges on land | Check |
| A garden was drawn as asphalt | The open map gives the whole plot one use (`commercial`). Give such a plot its real ground in `BASE`, which paths and `GROUND` still cover | In the area's Python module; compare the plots of museums, embassies and schools with the aerial photo |
| A stray shed stood inside a house | The register splits one roof into two buildings. Join them in `OUTLINES` and remove the other by a point in `PITS` | Check buildings modelled by hand |
| Painted boards looked like dirty bare wood | The wood texture is for bare wood. Painted boards are plain paint with thin joint lines among the fine parts | Models made by hand |
| Bridge decks too low in the middle | Take the deck from the survey where it was flown over it, and carry its slope across the water: do not guess from the two ends | In the build: `deck_profile()`; heights known better go in `GIVEN` |
| A dip or a steep kink before a bridge | Evening out took the bank up to the bridge for a heap. Put it back where the survey is as high as the deck begins | In the build: `ramps()` |
| Humps and asphalt under the end of a bridge | Survey and city drawing count the deck as ground | List bridges that start on an open shore in `OPEN` |
| A strait was closed under a road | The city's sea ends at the bridge. Look under every bridge from the water | Add it to `STRAITS` |
| Boards ran askew on a bridge | The ground's texture has fixed axes. Lay boards as geometry along the bridge | `north/bridges.ts` |
| Leaves grew through a boardwalk | Nothing grows under a deck | In the game: `Terrain.deckCovers()` |
| All garden walls were grey concrete | The survey gives a wall's height, not its material. Take the material from the neighbourhood: natural stone, render or brick | In the build: `Villas.stuff` in `plots.py` |
| Villas looked like small blocks of flats | One facade rule for every side. Give each house its street side: narrow windows and the door there, large panes to the garden | In the build: `v`; drawn by `north/villa.ts` |
| Neighbouring row houses in random colours | Houses of the same year, size and material nearby share their looks | In the build: `s` |
| A front door high above the street | Floor level came from the highest ground round the house. Take it from the ground on the door's side | `north/villa.ts` |
| A garden wall across a road | It met the road exactly where two edges join: open walls with `intersects`, not `crosses`. Leaves of open gates need room as well | In the build: `gates()` |
| One new wall repainted every fence | Never choose looks by the number in a list. Choose by position | Everywhere |
| Kerbs along private drives | No kerb outside the street register's area, but keep it along streets | In the build: `world.flush` |
| Steps could be walked but looked like a paved slope | `STAIRS` only makes them walkable. Draw each flight with `flight()` as well, and test that | Check every entry of `STAIRS` |
| Feet sank into a floor near its edge | Dug ground blends over 1.5 m inside its outline. Give a hard floor above a drop an outline in `FLOORS`, at the height it is drawn | In the area's Python module |
| A white house was taken for dark grey, and yellow brick came out orange | Judge a wall's colour from a photo in sun, start paler than the photo, and compare in the game at 13.6 h | Models made by hand |
| Floodlights drew a bank of fog | Lamp glow in the air reaches as high as the lamp. Light a pitch with several weak, low lamps | The area's `glow` |
| A beach stopped short of the water, or an odd strip ran along the shore | Outlines in the data end too early. Carry the sand to the shoreline; ground without a name takes its neighbour's | In the build |
| A causeway looked like smooth rock, an islet like a meadow | Blasted stone and small islets cannot be told from the survey | List them in `RUBBLE`, `MADE` and `ROCKS` in the area's module |
| No trees past the city's border | The canopy data ends there. Outline the woods in `WOODS` | In the area's module |
| A ledge in a road above an underpass | Headroom lifted the cover on a low bank. Dig the floor deeper, then ride both over and through it | `BORES` in the area's module |
| A bridge ended in a meadow with a tree in the lane | Draw the streets beyond the map's edge and keep trees off them | In the build: `far.py`; outside Lauttasaari only |
| Things on a shore ended up in the water | The shoreline moves in later builds. Check hand-placed things against water, trunks and stones after each build | Tests of the area |
| Faults that only show when riding | Ride every street by script along the usual line, and list steps, water, cars, trees and gates in the way | Do this after every build that moves roads |
| Wavy kerbs | The drawing has shallow notches. Even out those under 1.6 m deep and 14 m long | In the build: `unbump()` |
| Kerbs across drives or round scraps of road | No kerb between carriageway and adjoining asphalt, nor round small isolated patches | In the build |
| Sky or sea seen through the ground at a kerb | Crumbs without area counted as road. Skip them when asking what is road | In the game: `kerbFaces` in `ground.ts` |
| A dark slot along a white line | Paint takes the level of what it lies on, not always that of the road | In the game: `offRoad()` |
| Hedges, walls, trees or lamps in the riding line | Register and road lines disagree by a metre. Move barriers that lie along the street, cut the rest, and keep trunks and lamps out | In the build: `riding_room()`; not used for Lauttasaari |
| A gate leaf stood in the drive | Fit gates between the real ends of the wall, and let them slide where a leaf would reach the way | In the build: `frontage()` in `plots.py` |
| Crooked ends of walls | Walls are found piece by piece. Join ends under 1.6 m apart that go the same way | In the build |
| Hairlines of bare ground between lawn and paving | Let green beds reach 6 cm under their neighbours | In the build |
| A pale bar or a lip across a bridge or where the map stops | Shore coping was drawn through a deck lying on the shore, and the cut edge of a road was taken for a quay. No coping under a low deck, and a road that ends at the water is no quay | In the game: `buildShore` |
| A quay too high beside a deck | The survey took the deck for ground. List it in `DUG` | In the area's module |
| Houses buried at the street | Take the floor from the street side, with two tiers to the garden | Models by hand; `north/villa.ts` |
| Long blank walls | Fill the widest gap with a window until none is over about 4-5 m | `north/villa.ts` |
| Grass right up to the wall | Houses have crushed stone at their foot, laid through `covers` | `stoneStrips()` |
| Plants through boats and props, or a coloured edge round mats | Cover the ground through `covers`, add the place to `CLEAR`, and let mats reach 0.16 m past the surface below | The area's module |
| A dry-stone wall like crazy paving | Build it of separate stones with leaning faces | `north/drystone.ts` |
| Stones missing in pictures though they are in the game | The picture tool must update everything the camera culls | Done in `tools/look.mjs` |
| Stone walls like crazy paving, with wavy tops and arched ends | A pattern was painted on a face that follows the ground. Lay separate stones in courses, step the top by whole courses, end upright | In the game: `north/stonework.ts` |
| Stains and cracks ran across several stones | Shift the texture for each stone | `north/stonework.ts` |
| A gate in front of a wall | The register has a drive where the map has a wall. Keep 3 m free on both sides, else move the gate to the wall's opening, cut a straight wall, or leave it out | In the build: `plots.py` |
| Kerb ends curled up beside a pavement | Scraps of carriageway without a street lie a kerb lower. Turn them into level asphalt or what lies beneath, and never even out the mouths of drives | In the build: `no_scraps()`; not used for Lauttasaari |
| A kerb went up and down | The 1 m survey takes in the bank behind it. Smooth heights along the kerb | In the build: `even_kerbs()`; not used for Lauttasaari |
| Front doors opened onto grass | Nobody maps garden paths. The build picks the door and lays the path | In the build: `front_paths()` |
| Pictures from a frozen copy showed old code | Its server keeps what it has loaded: restart it after each refresh | Every picture round |
| A running track was missing | Tracks are areas in the map, not ways. Give each its colour, true curves, lanes and white lines | In the build: `sports.py`; drawn by `mats.ts` |
| A field's surface had the wrong colour or year | Compare the city's photos of several years: one odd year is often a repair or bad colour. Take what most of them show, and ask the person who knows the place | `aerial.py` |
| Outdoor steps were a painted strip on a slope | Every way mapped as `steps` gets treads fitted to the ground, in flights with landings between | In the build: `steps.py`; drawn by `steps.ts` |
| Ground under raised stairs or a deck rose up to it | The survey may have been flown after they were built. Take the ground from the hillside at both sides (`DUG` without a height) | In the area's module, as in `pyrkka.py` |
| Long stairs with a story of their own looked like any others | Read the photo for what holds them up: treads, beams, posts, rails, lamps, signs. Count the steps from a source, then spread them over the surveyed heights | A pair of modules, `pyrkka.py` and `pyrkka.ts` |
| The same person had two sizes | Whatever is modelled twice drifts apart. Picture both with the same camera and test that their measures agree | `pyrkka.test.ts`, "as broad on the bike as on foot" |
| The build stopped on lines that almost coincide | `union()` tries again on a grid of 0.1 mm | In the build |
| Steps at a wall were as steep as the wall | The survey jumps where real steps reach out from the foot of the wall. Give the flight the length its rise needs, on the lower side. Leave out copings and plants on it | `layOut()` in `steps.ts`, `Terrain.stepped()` |

### What makes it look real

- **No two alike side by side.** A row of the same boat, car, playground or walker is what the eye notices first. Use several shapes, not just colours, vary the size by ±15 %, and leave some places empty.
  About one kind in ten should be rare and large (`MAKES` and `BIG` in `props.ts`, `SETS` in `yards.ts`).
- **Terraces are floors, not painted ground.** Give the outline, height and openings for trunks to `floors` in the map, lay real boards on it, and place furniture where the aerial photo shows it, turned a little from the straight.
- **Water's edge is never a line.** It needs wet sand that dries upwards, a thin film where the last wave drew back, and the bed seen through the shallows.
- **Everything has a back and an inside.** Look at each model from behind, from above and into its openings. Blank rear walls, lids on open boats and rails that end in the air were all found this way.
- **Everything meets the ground.** Posts go below the surface, fences follow the slope, things on roads use `Terrain.street()`.
- **Nothing is quite new or quite one colour.** Tone colours down from the first guess: painted wood and plastic that look right alone are too bright in sunlight.
- **Thin things need thickness from afar.** Wires, nets and meshes break up into dots. Leave them out or simplify them with distance.
- **Judge at full size** on a Retina-size picture. Shrunken pictures hide flicker and flat textures.
- Build people, statues and animals from measured outlines, not from balls and tubes put together: those swell at every joint. Look at them large and in motion, since small stills hide it.

### What must work

- What looks solid stops people; what looks open lets them through. Each new thing gives its posts and sides to `plant()`.
- Boats need water all round, their own length of room, and a route that never comes near another (`sailing.test.ts`). A berth is as long and wide as the boat in it.
- Movement of people comes from measured angles, not from curves that look about right: the walk in `pedestrian.ts` follows the usual thigh, knee and foot angles of walking adults, and the hips rise and sink 2 to 4 cm.
- The same person looks the same everywhere. When clothes are drawn in two places, compare them side by side.

## Two sources for one thing

The city's register and OpenStreetMap both have buildings, surfaces, fences and trees. A rule that removes or changes something must do it in both,
or the other source brings it back. Take a picture of the place after the build: the winter tent returned as a brick office block this way.

## Known limits

- What `yards.ts` puts on a playground is typical, not what stands there. Model well-known ones by hand.
- `empty.py` counts things, not whether they are right.
- Heights are from 2021 and the aerial photo from 2026, so a place may have changed between them.

## Adding a rule

When you fix something:

1. Ask whether it can happen elsewhere. If it can, look for the other cases before fixing the first.
2. Put the fix in the build or in a shared file if the data can tell where it applies. Otherwise add a check.
3. Add a test that fails without it, if a test can see it.
4. Add a line to the table above: what was seen, the rule, and where it lives.
