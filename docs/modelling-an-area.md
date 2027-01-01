# Modelling an area of Helsinki

How to take a part of the city from open data to something that looks right, in an order that avoids doing work twice.
Every rule here comes from something that was wrong and had to be fixed, first in Lauttasaari, then on the islands north of it. When you fix something new, add its rule (see the last section).

## The idea

1. **Rules first, hand work last.** A rule in the build improves every place at once. Model by hand only what people know by sight.
2. **Measure, do not guess.** Positions come from open data or the aerial photo, looks from photographs of the real place.
3. **Look at it.** Data that passes every test can still look wrong. Take a picture, compare it with the real place, fix the worst thing, repeat.

## Steps

Tick them off in this order. An area is done when every step is, not when it looks good from the start.

1. Choose the area, research it, register it, get the data, build.
2. Join it to the world.
3. Find what is missing.
4. Compare with the real place.
5. Fix by rule, then by hand.
6. Check: tests, a ride along every street, night, Low.
7. Write down what was learnt, and publish.

Steps 3 to 6 are a loop. Go round it until a round finds nothing that someone who knows the place would notice from the saddle.

### 1. Choose the area and get the data

**Choose the square.** The middle is rounded to 50 m, half the width is a multiple of 400 m: 1200 is a district, 1600 the largest so far. Two districts on one piece of land are easiest in one sheet, since fewer houses and roads
lie on a seam. Neighbouring sheets overlap by a few hundred metres on land, and by 40 m or more at a bridge or causeway.

```bash
uv run tools/map/place.py munkkiniemi 60.198 24.876 1200   # name, latitude and longitude of the middle, half the width: prints the lines to copy
```

It also says which towns the square lies in. Each town has its own data: add the `sources` it names, and run `espoo_walls.py` between `fetch.py` and `build.py`. For a town without a module here, write one first.
Then copy `blank.py` to `tools/map/<area>.py`: the build stops without it.

**Ask what is new here.** Which kinds of road, water, land use, building and town does this area have that no earlier one had? A list made for the areas so far was the commonest cause of faults: the first area had no main road, no pond and no tram, so nothing knew them.

**Register it** in all of these, in the same order in `AREAS` (`src/areas/index.ts`) as in `AREA_IDS`. `areas.test.ts` fails if one is forgotten or two disagree.

| What | Where |
|---|---|
| Middle, size, boxes for the downloads | `AREAS` in `tools/map/area.py` |
| Id and offset from Lauttasaari | `AREA_IDS` and `OFFSET` in `src/world/crossings.ts` |
| Corrections to the data, names, outlines, ground, terraces, trees set by hand | `tools/map/<area>.py`: a copy of `blank.py`, which lists every name it may have |
| Starts, sights, boat routes, swans, furniture and models at fixed places, the view on the loading screen | `src/areas/<area>.ts`, listed in `src/areas/index.ts`. Give it `usualScenes` and `usualCovers` from `usual.ts`, or it has no jetties, stone walls or modelled bridges. `trams` where the map has tracks: line, where it turns, and what the signs say |
| Models of buildings the map has | A file in `src/world/`, chosen by name in `BY_NAME` in `landmarks.ts` |

**Get the data and build.**

```bash
AREA=munkkiniemi uv run tools/map/fetch.py    # each area has its own folder in tools/map/cache
AREA=munkkiniemi uv run tools/map/build.py    # 90 s for the islands, 4 min for Munkkiniemi, 5 min for Lauttasaari
```

Without `AREA` every tool works on Lauttasaari. `fetch.py` notes what it asked in `requests.json`; if the square or a question changes it stops, and `--again` fetches anew.
The build stops at a kind of road without a rule: say in `kinds.py` what the game makes of it. It prints its peak memory at the end; over 5 GB is a fault. Run one large build at a time.

**Check the lines before the pictures.** Both must end without a fault, after every build:

```bash
uv run tools/map/audit.py --all          # what the map lacks, what stands in the way, and the counts of all areas side by side
AREA=munkkiniemi node tools/ride.mjs     # rides every way in both directions, walks every flight of steps, looks at every turn at every junction
```

A count per km² far from that of the other areas is a layer that did not arrive. `ride.mjs` finds turns that first swing the wrong way, and raised crumbs with kerbs in the middle of a road: look at the places it lists.
Then look at the map from above (`M` in the game): one connected road network, no land cut off in a straight line, no slivers.

**Older maps.** Lauttasaari is built without some newer rules, because its hand work was fitted to the older ones (`HOME` in the tools). A new area gets them all.
After changing a shared rule, prove that the other areas came out as they were, or better on purpose:

```bash
MAP_OUT=<folder> AREA=kuusisaari uv run tools/map/build.py && AREA=kuusisaari uv run tools/map/compare.py <folder>
```

`compare.py` looks at every byte of all files, tiles included, and ends with 1 if anything differs. A new part of the files must be added to it, to `data.ts` and to `tools.test.ts`.
A rule that stays off for one area has its reason beside `HOME` in `tools/map/area.py`. Try each new rule on the old maps too, and change one shared rule at a time: build the smallest area first, then the others.

To check a map before it goes into `public/map`, give the tests its folder: `MAPS=<folder> npm test`. When a tool prints the places it changed, look at the three largest in pictures.

**Far shores last.** `far.py` takes houses across the water from the neighbouring maps. When all maps are built, run it for each of them.

**At a city border** the survey, the sea and the city's drawing all end. Set `surveyed` to where they end and `known` to how far the area is still drawn: between them the shore comes
from OpenStreetMap and the ground from the national elevation model (`national.py`: 2 m, all of Finland, within some 15 cm of Helsinki's own survey on land). Only where that has nothing either does the ground carry on from the nearest known heights. Put `known` in the water, not across an island. `facades.py` reads a survey that covers Lauttasaari only; elsewhere walls get their colour from the register and OpenStreetMap.

**Beyond Helsinki** the city's layers are empty, so check what covers the square before starting. For Espoo: heights every 2 m from the National Land Survey (open copy at CSC, `nic.funet.fi/index/geodata/mml/dem2m`);
buildings with storeys, year, material and use from `GIS:Rakennukset`, and streets and parks, from the city's map service (`kartat.espoo.fi/teklaogcweb/wfs.ashx`, easting before northing in `bbox`);
the region's aerial photo (`Ortoilmakuva_2023_HSY_5cm`) and tree cover (HSY). Leave alone what asks for a login. Name every source in `README.md`, with its licence.

**Research before modelling.** List what people know the place for, with position, looks, size and a source for each fact, and check in the newest aerial photo that it still stands:
a shopping centre that every web page describes had been pulled down. If the person who asked knows the place, ask for photos of what matters most to them: they settled the church stairs, the bird tower, the café and the exercise stairs.

### 2. Join it to the world

The game knows one world and no areas. What `build.py` makes is a sheet, a working copy with metres of its own; it is cut into blocks of 200 m and joined to the rest, and players never learn where one sheet ended.

Draw the seam: a line in `SEAMS` (`src/world/plane.ts`) for each neighbour whose square overlaps, in the world's metres (add the sheet's offset from `OFFSET`). It says from which sheet a place is taken, so that each house, tree and piece of ground is there once.
- The line runs steadily along one axis, with at most eight points, and a sheet has at most three neighbours. It may lie on land.
- Every road over it must go on for 12 m or more on both sheets, and both must draw the same there: houses, heights, lanes, colours. Let the squares overlap by a few hundred metres and lay the line well inside.
- Water is best, then open ground and streets. Go round houses modelled by hand.
- A bridge near the line needs its model in both sheets (`north/spans.ts`). If the edge of a sheet cuts the way over it off, name its ends in `BRIDGES` in `crossings.ts`.

Put the new sheet's half width into `HALF` and its name into `SHEETS` in `tools/join.mjs`, then, after every build of any sheet:

```bash
node tools/join.mjs                                            # posts and lamps, the rough world, the blocks, facts about the whole: about 2 min
AREA=world MAP_OUT=public/world node tools/ride.mjs            # every way of the whole world, on the blocks the game reads
```

`plane.test.ts` finds land that would be lost, steps along the line and roads without room; `world.test.ts` that everything hangs together. Then ride over the line both ways and compare the picture just before and just after from a few metres up: that shows patterns that stop at it.

### 3. Find what is missing

```bash
AREA=munkkiniemi uv run tools/map/empty.py                # places the data names but where nothing stands, most important first
AREA=munkkiniemi uv run tools/map/empty.py -474 220 80    # near one point
```

With `MAP_OUT` it reads a map built elsewhere. Go through the list from the top. For each kind that appears more than twice, write a rule. For single things decide whether they are worth hand work.
The list knows only what OpenStreetMap knows, and a church that is only a plain block is on it just as an empty lawn is. Also look at the aerial photo of every shore, square and park.

### 4. Compare with the real place

```bash
AREA=munkkiniemi uv run tools/map/aerial.py -474 220 40        # the city's 5 cm photo with a grid in the game's metres
AREA=munkkiniemi uv run tools/map/aerial.py -474 220 40 a.jpg 2022   # an earlier year
AREA=munkkiniemi node tools/look.mjs name '[[-484,234,3.4,-473,219,1,13.6,60]]'   # the game from the same place; needs npm run dev
```

**Make a fixed list of pictures first**: every start, every sight, each kind of street, the shore, the crossing, one from above. Take the same list after every round and put before and after side by side.
Take each place at eye height (1.7 m) from where people pass, once from above, and at 9, 13.6, 20.7 and 23 h. In the aerial photo shadows give heights:
compare with something whose height is known, such as a lamp post. Photos are for measuring and looking only. Nothing from them goes into the game.

**Landmarks beside photos.** Collect two photos from known spots before modelling, take the game's picture from the same spots, and lay them side by side. Repeat until someone who knows the place would name it at once.
List what the photo shows within 20 m of the door: stairs, slats and yard walls belong to it. Divide the outline into parts by height first. If no photo of a side is found, say so in the comment beside the model.
A detail that is in the code but cannot be seen in the picture is a fault, not a matter of taste: whole fronts were hidden inside walls that were turned the wrong way out.

To judge a map without disturbing a running game, serve a copy on another port and give `look.mjs` its address: `GAME=http://localhost:5191`.

### 5. Fix by rule, then by hand

Work down this order, since each level hides faults in the next: ground heights → road edges and kerbs → surfaces → buildings → trees → fences and walls → furniture → people, cars and boats → light.

Hand work goes in a file of its own, with places in the map's metres and shapes that face +z. Say in the first line where the measures were read.
If the data draws the same thing, switch the data off for that place (`OWN_FENCES`, `OWN_YARDS`, `NAMES` in the area's module).
Something that a second area could use belongs in a shared file: a kind of house in `BY_NAME`, a scene in `usual.ts`.

Sights: 10 to 20 per area, each with one short fact and the page it was read on. Write no residents' names, and nothing about how an embassy or a data centre is guarded.

### 6. Check

```bash
npm run lint && npm run typecheck && npm test
```

- **Tests that come by themselves** for every built map: riding with random turns, junctions, crossings, starts, sights near a way, boat routes, steps, lanes, trams, traffic, birds, ponds, paint, kerbs, barriers and the menu film. Write new ones over `BUILT` or `TRAMMED` from `__tests__/maps.ts`: a test of the first map alone let faults into every later one. A missing map must fail, not be skipped.
- **Tests to write** for the area: places in the Python and TypeScript modules that must agree, things set by hand against water and trunks, stairs that can be walked, floors at the height they are drawn. See `north-museums.test.ts` and `pyrkka.test.ts`.
- **Ride every street by script** again: `tools/ride.mjs`, then `audit.py`.
- **Look at every sharp turn from above.** `tools/ride.mjs` lists turns that swing or go round. Draw each with the line that is ridden over the ground, and go through them one by one: turning circles, yards and forks one asks for may stay, everything else is mended by rule.
- **Put the same views side by side** before and after every change of light, trees or ground, and measure the mean colour of the same patch in both: a gain close by has hidden a loss far away.
- **Every start:** take a picture and ask whether its text is true. A start by a house or a sharp bend gets a `walk`, or the film behind the menu turns too sharply.
- **Every main road at 23 h**, and shaded asphalt at every start at 9, 13.6 and 17 h: it should read 65-90 of 255.
- **Menu, map and one sight card** at 1280x720, 1512x860, 2560x1440 and 700x800. No straight coast may show where the world is cut on land, and no word may tell that it was made in parts.
- **Jump there from far away** and watch: the rough place at once, then the ground, and no loading screen. Then try the published layout: a build served from a subfolder.
- **Walk and ride through it** in the game, by day and by night, and once on Low, which must stay light.
- **Weigh it.** Only the blocks within about 1 km are downloaded, the rough world for all. Compare the size of the new blocks with the others, and the memory of the page at its peak and at rest (`slim.test.ts`). There are no goals for the frame rate: realism comes first, and Low and Medium keep the counts of triangles held by the tests.

### 7. Write down and publish

Add what was learnt to the tables below, the area's modules to `AGENTS.md`, new sources to `README.md` and `src/ui/credits.ts` (a test compares the two), and the number of sights to `README.md`. Commit the map files together with the code that reads them.

## Reports from the game

Anyone playing can report a spot (B, or the pause menu). For each one that `node tools/reports.mjs` lists:

1. Look at its picture and note. The middle of the picture is what is meant if the note does not say. Without a note, look for what breaks the rules below.
2. Take the same picture as the game is now: `node tools/reports.mjs look <id>`. It may have been fixed since.
3. Is it a proper report? Compare with the aerial photo, the map data and the tables below. It is one if the place differs from the real one, or if something floats, flickers, has a hole, blocks the way or lets one through. If the real place looks like that, it is not.
4. If it is, go on as in "Adding a rule": the cause, the other places with the same fault, a fix for all of them, a test.
5. Take the picture again, then `node tools/reports.mjs close <id> fixed "what was done"`, or `no-fault "why"`. The game shows this to whoever reported it.

If it cannot be told from the picture and the sources, leave it open and ask who reported it. Those from the published page come as issues on GitHub titled "Spot: …", with the same numbers in the text.

## Several at once

Give each agent a part of the map, or a kind of work, with files only it writes. Besides that:

- Shared files (`build.py`, `crossings.ts`, `landmarks.ts`) are changed in small finished steps, read again just before.
- Each takes pictures from a frozen copy of the project with a server of its own, so that others' half-done work does not show.
- Builds and browsers wait for a free place, two at a time, and are stopped when they take too much memory: a dozen at once brought the computer down.
- Build from a copy of `tools/map` while others edit it: the workers read the files again halfway.
- Copy maps into scratch folders, never link them: a trial map was once copied over such a link and replaced the installed one. Keep `public/map` write-protected while several work at once.
- One build per agent at a time, into its own `MAP_OUT`. One person puts the finished map into `public/map`.
- Fix positions first: nobody can start on models before the middle of the map is decided, and everybody can right after.
- Every report says what was looked at in pictures, what was only tested, and what is left.

### Keeping long work moving

Work over hours stalls quietly: an agent waits for a run that has died, a run works on data that has been replaced, everybody waits for one slow build, or all is done and nobody has started the next thing. So look every half hour, not only when somebody reports:

```bash
python3 tools/watch.py <folder with the agents' transcripts> <folders with logs …>    # 20 s; reads only
```

It shows how much processor each run uses just now, how long each agent has been quiet, the last line of the newest logs, memory and disk, and what deserves a look. Then ask, in this order:

1. Is anything stuck: a run without processor time, an agent quiet for over 15 min with no run of its own, a log that ends with an error? Ask the agent what it waits for; stop only runs that are your own.
2. Is each long run still wanted? A test on a world that is about to be replaced, or a build with old code, takes the machine from the others. A run several times slower than usual has a cause: too much beside it, or a step that compares everything with everything.
3. Is there free room (memory, cores) and work that could start now? Start the next thing on the list in `docs/areas.md` and `docs/espoo.md`. Is it overbooked instead (load over twice the cores)? Put something off.
4. Has anything finished that nobody has looked at?
5. Do the numbers of a new build beat those of the last one in every respect? A mend often breaks something else: compare each count, not only the ones it was meant for.

Give every step a time beyond which it counts as a fault (placing the furniture of a sheet takes 10 s: after 60 s something hangs), and judge a run by its log and its files, never by "finished" or an exit code of 0.

Say something to the owner only when there is news.

## Rules

*In the build* means it happens by itself in a new area. *Check* means someone must look.

### What the data gets wrong

#### Ground, water and shore

| Seen | Rule | Where |
|---|---|---|
| Heights included small bridges, works and pits | Take them out before anything is laid on the ground | In the build: `without_bridges()`, `tidied()`; list dug-up places in `sights.DUG` |
| Beaches ended in a step of half a metre and an angular outline | Where sand meets the sea, round the shoreline and lay the sand at about 1 in 12, measured from the shoreline itself: on so gentle a slope 4 cm of height moves the water by half a metre | In the build: `curves.soft_shore()`, `beach_slope()`; `beach.test.ts` |
| A stream under a bridge was missing | Small water is often not mapped. Look where paths have bridges on land | Check |
| A garden was drawn as asphalt | The open map gives the whole plot one use (`commercial`). Give such a plot its real ground in `BASE`, which paths and `GROUND` still cover | In the area's Python module; compare the plots of museums, embassies and schools with the aerial photo |
| Feet sank into a floor near its edge | Dug ground blends over 1.5 m inside its outline. Give a hard floor above a drop an outline in `FLOORS`, at the height it is drawn | In the area's Python module |
| A beach stopped short of the water, or an odd strip ran along the shore | Outlines in the data end too early. Carry the sand to the shoreline; ground without a name takes its neighbour's | In the build |
| A causeway looked like smooth rock, an islet like a meadow | Blasted stone and small islets cannot be told from the survey | List them in `RUBBLE`, `MADE` and `ROCKS` in the area's module |
| A pit or a crumbled wall where the photo shows a finished place | The survey is from the time of building. Fill it with `DUG`, the upper and the lower side separately, meeting at the line of the wall | In the area's module |
| A steep face between lawn and gravel was drawn as rock | Lay a narrow strip of asphalt or slabs along it, with `MADE` round it | In the area's module |
| A stone bank was drawn as a quay | `RUBBLE` along the water, and meadow, not gravel, in `GROUND` | In the area's module |
| Things on a shore ended up in the water | The shoreline moves in later builds. Check hand-placed things against water, trunks and stones after each build | Tests of the area |
| Hairlines of bare ground between lawn and paving | Let green beds reach 6 cm under their neighbours | In the build |
| A quay too high beside a deck | The survey took the deck for ground. List it in `DUG` | In the area's module |
| Grass right up to the wall | Houses have crushed stone at their foot, laid through `covers` | `stoneStrips()` |
| Plants through boats and props, or a coloured edge round mats | Cover the ground through `covers`, add the place to `CLEAR`, and let mats reach 0.16 m past the surface below | The area's module |
| Ground under raised stairs or a deck rose up to it | The survey may have been flown after they were built. Take the ground from the hillside at both sides (`DUG` without a height) | In the area's module, as in `pyrkka.py` |
| Heights end at the city border | Each city surveys only itself. Look beyond the border for the neighbour's own data before anything is guessed | `fetch.py`; see "Beyond Helsinki" |
| The same road lay 1.6 m higher on one map than on the next | One map's heights beyond the city border had been guessed from photos. Use the national model there, and compare both maps along every seam | In the build: `national.py`; `plane.test.ts` |
| Ground metres wrong where building went on after the survey | List the city's own measured points there with their dates (kerbs, walls, stairs, spot heights) before guessing. Newer points win over the model, however far off they are: points more than 4 m off were once thrown away as errors | `heights()` in `espoo.py`; the audit compares the ground with measured heights |
| A ridge of the old survey between two corrected pieces, or a wall in the ground where one ended | Corrected ground fades in over 1.5 m. Let two pieces overlap by 2-3 m, and end each on ground that was whole, with known heights along every edge | `DUG` in the area's module |
| Ponds were lawn | The sea layer has only the sea. Every pond gets the level the survey shows; its class is the sea's, so ask `Terrain.pond()` to tell them apart | In the build: `ponds.py`; `ponds.test.ts` |
| Grass or concrete was heaped against facades | The survey takes floors and decks for ground, a metre or two past the wall. Give the strip by the wall the height further out | In the build: `footings()` |
| Cones of concrete beside a door, and a false retaining wall along a facade | A drive that ends at the house kept the floor's height, and the floor itself, just inside the wall, made a step. Even both out, but stay 5 m away from any real wall or bank that runs up to the house, or its end is cut off. Compare old and new pictures where the ground moved most | In the build: `footings()` |
| The land fell to the sea along the line where the map stops | The edge of the known land is not a shore. The land beyond starts at the edge's own height | In the build; `farShore.test.ts` |
| A street between two houses ended at a wall, but in reality a bridge between them hangs there | A model of roofs has no undersides: whatever joins two houses is drawn down to the ground. Lay every mapped way over the outlines; where one crosses an arm of a house, look at the facade pictures or a photo, and give the arm its clear height | `PASSAGES` in the area's module; `src/world/passages.ts`; models draw their own (`hand`) |
| Under an opened bridge one could see into both houses | Measured walls stop where the bridge covers them. Once a passage is open, draw those pieces down to the ground, and take a picture from below towards each end | `down()` in `agrid.ts`, `NICHE` in `raised.ts` |
| A brutalist house looked freshly cast: smooth, cool and even | Bare concrete of the sixties carries the marks of its boards, runs of rain below every edge and paler patches. Lay the game's picture beside the photo at the same lens before choosing a grey | `TEXTURE.cast`; `pane` and `beam` tell the shader where the edge above is |
| A tiny red brick house stood by a street where there is none | A mapped cabinet (`building=utility`, no height, no material) got the usual height and brick of a house. Such small ones are pale metal boxes. Lay all houses under 40 m2 over the newest photo and list in `GONE` those that are not there | In the build; `GONE` of the area's module |
| A new student house was missing, or a nameless block | Registers and roof models lag a year or more. Before modelling, search the news of the owners, the city's permits and plans, and OpenStreetMap for `start_date` and `building=construction` of the last three years; list each with its source and whether it is finished | Step 1; names in the area's module, a model from the owner's photos |
| A well-known house wore the dress of its neighbours | One dress for a whole campus is a guess for each house. Lay a game picture beside a photo from the same spot, from three sides, for every house with a name | Step 4 |
| A square had eight small trees instead of its one great one | The canopy gives area, not trees. A patch that stands alone and is as broad as long is one tree with a crown of that width | `TREES` and `CLEAR` in the area's module |
| Benches of a stand sank into the bank behind it | Take the rise of the rows from the ground before and behind it, and lay the bank evenly below them | `stand.ts`, `DUG` |
| A house across the water had another height and material than in its own map | Take it from the neighbour's finished map, not from guesses | In the build: `neighbours.py`, `far.py` |
| A wood stood on asphalt with cars between the trunks | A plot has one use on the map. Where crowns close over it, it is forest floor | In the build; the audit lists trees on asphalt |
| Crumpled concrete beside ramps and cuttings | The drawing calls a slope paving. Paving steeper than about 33° and wider than a wall is a grass bank | In the build: `banks()` |
| A "pond" ran over its bank, another had no reeds | Leave out a pond with lower ground along a quarter of its edge: it is a slope drawn as water. Read reeds from the photo | In the build: `ponds.py` |
| A quay was full of lumps | The survey caught the machines on it. Lay a level slab in place of the ground, with its outline from the photo | `pads.ts` |
| Small patches of bare rock rose to a point | The rule that adds ice-worn backs needs room for them. A patch under 2 m wide gets less height | `rockRise()` in `rock.ts` |
| Two walls stood half a metre apart, with crumpled ground between | The map and the survey each gave one. Only the longer stays; after the fix look at the same view on the new map | In the build: `single_walls()`; the audit lists pairs |
| Heights read beside a wall were wrong by a metre in a script | The cells a wall cuts hold two heights. Near walls ask the game's own `Terrain.ground()`, never the grid | Everywhere |
| A mound where flat ground met flat ground more than 2 m lower | Look for a wall in the base map before drawing a bank | `WALLS` or `DUG` in the area's module |
| A concrete face as high as a man where the photo has rock and wood | A step in the survey along woods is a natural bank until the photo shows a wall: list it in `NO_CUTS`, bare rock in `ROCKS` | In the area's module |
| Something made by hand sank at its edge, or vanished beneath a bridge | A later rule had changed it. What is made by hand is kept in every later step (`KEPT`), and laid again after the general rules | In the build; print the ground at that place after each step before guessing |
| Grass grew on jetties, and houses on them had no ground | The map has pontoons as land. Narrow land with water on both sides, where a pier is mapped, is paving | In the build: `land_piers()`; look at every house with more than one corner over water |
| Houses seemed to stand in the sea | Some do: three blocks in Vattuniemi reach out over the water. Look at the photo before mending anything | Check |
| An open parking deck lay in a hole | It was a house on the map, and the survey has a hole under decks. Whoever turns a house into open ground looks at the heights inside its outline first | `DUG` in the area's module |
| Asphalt decks and car parks were lawn | "Yard" on the map is only what nobody described. Check every large yard and car park between flats against the photo, and give surface, outline and rows of bays | `GROUND` and `BAYS` in the area's module; `bays.py` |
| Bare plates showed between the stones of a steep bank | Stones are strewn as seen from above, so steep ground needs more of them | `boulders.ts` |

#### Roads, paths and kerbs

| Seen | Rule | Where |
|---|---|---|
| A street drawn beside its road, or bent wrongly | Compare lanes with the city's carriageway | `lanes.test.ts` finds them; correct in `MOVED` and `REDRAWN` |
| A path ran across a terrace built later | Paths go round it | In the build: `round_decks()`, for the terraces in `cafe.FLOORS` |
| Kerbs along private drives | No kerb outside the street register's area, but keep it along streets | In the build: `world.flush` |
| Tarmac lay over a running track and in grass | Yards from a base map give way to mapped pitches and tracks | In the build |
| Tarmac under trees and on lawns | Where a base map only marks yards with a symbol, spread it until the photo disagrees: greenish over a few metres is wood or lawn | `TINT` in `espoo.py` |
| Garden paths had kerbs like streets | A yard is a drive only where it is 3.5 m wide or more | `surfaces()` in `espoo.py` |
| A street dipped 3 m into a trench | A national elevation model may be older than the street. Compare it with measured kerbs and fill by `DUG` | In the area's module |
| Wavy kerbs | The drawing has shallow notches. Even out those under 1.6 m deep and 14 m long | In the build: `unbump()` |
| Kerbs across drives or round scraps of road | No kerb between carriageway and adjoining asphalt, nor round small isolated patches | In the build |
| Sky or sea seen through the ground at a kerb | Crumbs without area counted as road. Skip them when asking what is road | In the game: `kerbFaces` in `ground.ts` |
| A dark slot along a white line | Paint takes the level of what it lies on, not always that of the road | In the game: `offRoad()` |
| Kerb ends curled up beside a pavement | Scraps of carriageway without a street lie a kerb lower. Turn them into level asphalt or what lies beneath, and never even out the mouths of drives | In the build: `no_scraps()`; not used for Lauttasaari |
| A kerb went up and down | The 1 m survey takes in the bank behind it, and a slanting kerb crosses its squares ever differently. Take the kerb's height from the street's side, and let the bank rise only behind a level shoulder of 1.5 m. Smoothing along the kerb alone hides nothing: count how often the height turns | In the build: `even_kerbs()`; `wavy()` prints the metres left |
| A house beyond the edge of the world flickered between brick and sheet metal | Two sheets had it in different outlines. Compare the ground houses stand on, not their middles | `standsOn` in `tools/facts.ts` |
| Land beyond the edge looked like a gravel desert between houses | Its squares know only "among houses". Lawns and paving take turns there, and a slope is always green | `aYard` in `farShore.ts` |
| Faults that only show when riding | Ride every street by script along the usual line, and list steps, water, cars, trees and gates in the way | Do this after every build that moves roads |
| Cars vanished in the middle of a bridge between two areas | Each area had traffic of its own. Both maps need the same lanes at the seam: then whoever comes there goes on on the other side | In the game: `Life.join()`; `border.test.ts` for each road bridge |
| Something jumped at the moment of crossing: rider, waves, houses on the horizon | Freeze the game on the line, take a picture in every direction before and after, and subtract them. Whatever two maps say differently is joined or faded, never swapped | In the game: `Rider.carryOn()`, `nearer()`, `farPart()` |
| Stains in the asphalt and shades of grass stopped along a straight line between two areas on land | Patterns must count from the middle of the world, not of the area | In the game: `uMiddle`, `pW` in `surfaces.ts` |
| Trees on the border would have been cut in two, each half from another map | What stands alone belongs whole to the area its middle is in | In the game: `vSeam` in `seams.ts` |
| The ride jerked while the next piece of the world was built | One piece of its work took too long. Pause every few milliseconds, and hand out shaders and textures a few at a time | In the game: `parts.ts`, `Town.compiled()` |
| A route ran out over the border by itself | A road with a path on each side is a loop across the line. Everything that crosses the line counts as cut there; whether to go over is decided separately | In the game: `RoadGraph.over()`, `beyond` |
| Tram streets had no tracks, and trees and parked cars stood on them | Lay every mapped tram way as one line per track, keep its room free, and hang the wire from house walls or posts | In the build: `rails.py`; drawn by `rails.ts`, run by `trams.ts`. Give the lines and their termini in the area's `trams` |
| Trams did not stop anywhere | Stops are mapped in three ways: as `tram_stop` on the track or its platform, or only as a `station` between platforms. Read them all, and compare their names with the line's | In the build: `rails.py`; the log gives the number of stops |
| Tram streets were dark at night | Their lamps hang from the trams' wires, and the city's register leaves them out. Hang one every 30 m where none is near | In the build, after the lamps; drawn by `hung.ts` |
| A light rail stop was a small bus shelter, askew and on the level of the street | Where a platform is mapped as an area it is raised by the height of the tram's floor, runs along its track, ends in ramps, and stops short of every way across. Shelter, railing, bin and lamps belong to it and are taken from the ordinary lists. Measure the length of its shelter in the photo | `stops.py`, `CANOPIES` in the area's module; drawn by `platformDraw.ts`; `stops.test.ts` |
| Trams vanished at the terminus | A siding had taken over the loop it feeds. Where tracks join, the longer run goes on. The ends of each track must lie on the map's edge | In the build; look at the ends in `world.rails` |
| A main street was bare asphalt, with no name and no traffic | Lists of road kinds had only those of the first area, and dropped the rest without a word. One table for all tools; an unknown kind stops the build | `kinds.py` |
| At a corner the bike first turned 90° one way, then almost right round | The line beside the middle of the road was kept through the corner, where it ran backwards. It has only the room there is inside the corner: compare how far the line turns with how far the heading changes | In the game: `Route.corner()`; `junctions.test.ts`, `tools/ride.mjs` |
| A turn led into a link of a few metres and straight back | Judge a short link by where one is 20 m later, not by its own direction | In the game: `RoadGraph.aims()` |
| Kerbs lay in the middle of the road | Two causes. Outlines from two sources leave crumbs between them: raised pieces under 6 m² in asphalt become road. And paint that ran on to a pavement cut a trench: cut it where the carriageway ends | In the build: `no_islets()`, `level_paint()`; `paint.test.ts` |
| A way fell off a wall or through torn asphalt | List every step over 0.25 m along each way on the finished heights, then open the wall over the way's whole width or shut the way | `tools/ride.mjs` |
| A street lay askew across a step, or was too steep to ride | Compare the height at both edges with the middle, and check every slope over 12 % against the survey and a photo | In the build: `rideable()` |
| A drive ended a metre short of the road | Mapped ways do not always share a point. Join dead ends within 5 m where it is level and open | In the build |
| Slits of sky in a kerb, or at a crossing | Neighbouring surfaces rarely share corners. Never leave out an edge because it is short, and hang a hem where they do not meet | In the game; `kerbs.test.ts`, `shares.test.ts` |
| Kerbs with asphalt on both sides in yards | A drive across an asphalt yard that the register lacks is level with the yard | In the build: `kerbside.yard_drives` |
| Car parks without bays, zebras without halves at islands, no stop lines | Bays follow mapped aisles; paint each half of a crossing; draw a stop line before lights | In the build: `cars.py`, `markings()` |
| Rails climbed kerbs and dived at slopes | One even height per track, no kerb within 1.6 m of it, nothing drawn over water without a deck | `graded()` in `rails.ts`, `lowerKerbs()` in `terrain.ts`; `trams.test.ts` |
| Trams, cars and people went through each other | Each rule for two of them was right alone. Run the traffic for a long time and count overlapping outlines. "Never drive into where someone is" must never give way to "who goes first" | `traffic.test.ts` |
| A tram climbed 11 % | The survey was flown while the line was being built. Lay one even slope between ground that was finished on both sides | `DUG`; `trams.test.ts` |
| Cars drove over a walkway, or stood parked between motorway ramps | A street that the city draws as a walkway from end to end is closed to cars; nobody parks within a metre of a main road | In the build: `lanes.py`, `cars.py` |
| A sunken slot of asphalt between two kerbs | Pave strips of carriageway narrower than 0.7 m | In the build: `no_slots()` |
| Corners still turned 90° one way and almost 180° back, while a tool said there were none | The game chose link by link, and the tool measured the middle of the road and excused whatever the map draws so. Judge a turn as a whole, on the line that is ridden: 70° one way and back within 18 m, or over 200° within 25 m, is a fault. Exceptions only by place, each looked at from above | `REAL` in `tools/junctions.ts`; `node tools/ride.mjs` looks at every junction of a map, the test at every fifth |
| Without being asked, the bike went round a small triangle of paths and back | A dead end counted for more than going round. A way that turns more than 180° within 25 m counts for more than a dead end worth riding, and is never offered as a turn | In the game: `roads.ts`; draw all excused places from above and look at each |
| A turn was offered into a stub, or into a one-way street that ends | Offer a way only if one can leave it again riding the right way, or if it is long enough to be worth it | `stub()` in `roads.ts`; `habits.test.ts` |
| The bike touched posts and rode beside a path after leaving a wide street | It came over to the path too late, and looked at three points only. Come in from the kerb before the corner, look closer together than the bike is long, and hold a line until past the thing | `placeOn()`, `clearSide()`, `keep()` in `rider.ts`; `tools/ride.mjs` |
| A change of the riding line passed its tests and then met walls on the new maps | It had been tried on the old maps. Before such a change goes in, ride every installed map and compare the count with the one before, on the same streets | `tools/ride.mjs` |
| Roundabouts and one-way streets were ridden the wrong way | `junction=roundabout` is one-way without saying so, and `oneway=-1` means against the drawing. When counting, leave out streets with `oneway:bicycle=no` | In the build: `graph()`, `Osm` |
| Main junctions had no traffic lights | What the map has as a point must be drawn, or listed as left out | In the build: `signals.py`; `signals.ts`, `signals.test.ts` |
| Kerbs ran out into a straight road | The city draws a road in pieces a hair apart, and each end was rounded. Close gaps before rounding | In the build: `cars_only` |
| A ledge ran along a service way beside steps | Widths of steps and side ways are guesses. The steps get narrower first (1 m at least), then the way (1.8 m at least), never a street | In the build: `steps.beside()`; `tools/ride.mjs` |
| Cars stood half on a lawn | Bays, kerbs and lawns come from different sources. A car with more than one of its five points on soft ground is left out | In the build: `on_soft()` |
| Rails stood on the road like bars | Each rail follows the ground on its own side. Measure its height over the road beside it, not only steps along the line | `graded()` in `rails.ts`; `trams.test.ts` |
| A contact wire bent in a curve with nothing holding it | A tight wire is straight between two holds: put them closer together in curves | `overhead()` in `rails.ts` |
| Grass grew between a shared path and the road on a causeway | Look at strips of "yard" 1-2 m wide between path and road, and pave them under the ways where the photo shows no grass | `BASE` in the area's module |
| A rider who only pedalled went round a small triangle of paths and back | A dead end with a small ring at its end counted as leading on. Look for the mistake at the junction before: less than 250 m of ways behind a single way in are a dead end, ring or not. Look at the photo first, for the paths may really fork there | `RoadGraph`, `habits.test.ts` |
| Someone who turned round on a one-way street rode back against the traffic | Ride on for up to 150 m to the first place with a way back beside the street, and turn there | `seek` in `rider.ts`, `habits.test.ts` |
| After a new rule riders went against one-way traffic | The costs of several rules added up to more than the cost of that. What must never happen costs more than all the rest together; measure the metres against the traffic after each new cost | `node tools/turns.mjs` |
| Riding freely, the bike got stuck in a corner for good | Every movement that touched something was undone, turning too. Remember where it came from, so that it can be walked back out | `trail` in `rider.ts` |
| The kerb between road and path steps sideways, or a green slit runs between them | The drawings of road and path leave a gap of centimetres to 2 m that nobody describes | `beside_path` in `build.py` gives slits to the path; `no_verges()` paves strips up to 2 m unless the photo is clearly yellower there (grass). Where the photo was taken in spring before the grass (Lauttasaari), the grass strips are listed by hand in `VERGES` |
| Slabs lie askew along kerbs | The register calls a strip of setts "Erotusalue, betonikivi" | Such strips are setts (`ylre_class`) |
| No arrows at main junctions, stop lines for those who drive away, a crossing painted over its island | Only the crossing's point was looked at, not the lanes nor what lies beside | `turning()` paints arrows and unbroken lines from `turn:lanes`, each once and only on the road; a crossing whose island lies beside its point is painted on both sides, but only if the gap is a hole in the asphalt, not the corner of a pavement |
| A white line along a cycle lane runs on through a zebra (**not mended yet**, needs a new build) | `markings()` takes its own lane lines out at crossings, but the lines beside cycle lanes are added after it: cut those by the same zebras, 0.6 m wider | In the build: "Beside a cycle lane a line" in `build.py`, right after the call of `markings()`. 20 of 819 zebras on 1 January 2027: Lauttasaari 11 of 304, Munkkiniemi 7 of 322, Otaniemi 2 of 162, Kuusisaari none of 31. Look at (-102, -391) and (43, -358) in Lauttasaari |
| A path crosses a stream with neither bridge nor ford | The path is mapped, what is done about the water is not | Look at the photo; at Kasinonranta the banks are now laid flat and the bed shallow there (`OPEN` in `brook.py`), as at a ford |
| A path leads into something no rider could pass (a gun's pit, stepping stones in a garden) | Mapped as a path all the same | `SHUT` in the area's module, after a look at the photo |

#### Bridges and underpasses

| Seen | Rule | Where |
|---|---|---|
| Bridge decks too low in the middle | Take the deck from the survey where it was flown over it, and carry its slope across the water: do not guess from the two ends | In the build: `deck_profile()`; heights known better go in `GIVEN` |
| A dip or a steep kink before a bridge | Evening out took the bank up to the bridge for a heap. Put it back where the survey is as high as the deck begins | In the build: `ramps()` |
| Humps and asphalt under the end of a bridge | Survey and city drawing count the deck as ground | List bridges that start on an open shore in `OPEN` |
| A strait was closed under a road | The city's sea ends at the bridge. Look under every bridge from the water | Add it to `STRAITS` |
| Boards ran askew on a bridge | The ground's texture has fixed axes. Lay boards as geometry along the bridge | `north/bridges.ts` |
| Leaves grew through a boardwalk | Nothing grows under a deck | In the game: `Terrain.deckCovers()` |
| A ledge in a road above an underpass | Headroom lifted the cover on a low bank. Dig the floor deeper, then ride both over and through it | `BORES` in the area's module |
| A road sagged over an underpass, or the underpass was far too deep | The survey left the bridge out: carry the road across with `DUG` before listing the way in `BORES`. If the floor lies too deep, look for a shaft or hole within 7 m of its mouths | In the area's module |
| A deck that dives to the ground within 3 m | The bridge is reached only by stairs, and the survey fell off its end. Look it up: leave out one that is to go (`SHUT`, with its stairs), else give it stairs by hand | The riding test in `areas.test.ts` names the place |
| A bridge ended in a meadow with a tree in the lane | Draw the streets beyond the map's edge and keep trees off them | In the build: `far.py`; outside Lauttasaari only |
| A pale bar or a lip across a bridge or where the map stops | Shore coping was drawn through a deck lying on the shore, and the cut edge of a road was taken for a quay. No coping under a low deck, and a road that ends at the water is no quay | In the game: `buildShore` |
| A road had a hump under a bridge | The survey still has the deck and its banks. Carry each road's own level through from both sides | In the build: `beneath()`; the audit lists humps |
| Someone set down at the end of a bridge stood under it | Outlines of decks reach past the bridge's own way. Place a rider every 2 m near each deck and compare | `riding.test.ts` |
| A mapped underpass was closed | The audit lists tunnels without a bore. A real one has a bank between two low ends; a corridor between houses has none and stays out, with the reason beside it. Ways that follow each other go in as one | `BORES` in the area's module |
| A bank lay where a closed bridge had been | A bridge taken out of the road graph must also leave the survey | `DUG` with `None` |
| Lanes, kerbs and setts of a bridge lay on the ground beneath it | The city's drawing shows bridges from above. The ground below is gravel, with each way that passes under as wide as on both sides | In the build: `below_decks()` |
| The street dips by a metre, or falls away, beside a bridge | The survey reaches the height of the deck only a little beyond its end: look up to 2.5 m further | In the build: `ramps()` |
| A street fell into the mouth of a passage | The survey is cut through there. Fill the street with `DUG` first, then list the passage in `BORES`, then ride it | The area's module; `tools/ride.mjs` |
| A path below two bridges was missing | A way mapped as a tunnel that lies wholly under mapped bridges is an open passage | In the build |
| Cars drove through the rails of a footbridge | Every deck reaches some metres onto land, over the end of the street. A street whose last point lies on a narrow deck is closed to cars, but not one that runs through beneath | In the build: `lanes.py`; read the names a new rule prints, for every map |
| A trench lay in the lanes beside an underpass | The survey sinks where the path runs beneath the road. Carry the lanes on level above every bore before the mouths are looked for | In the build: `level_roads()` in `underpass.py` |
| Kerbs stood up like beams at the end of a bridge | A kerb comes down to the road over the last 2 m of a deck, unless one goes on ashore | `kerbTops()` in `ground.ts` |
| One could drive over the edge of a parking deck | Paving beside a drop of 1 m or more gets a rail, unless a fence, hedge or high wall stands there | In the build: `guards.py`; `guards.test.ts` |
| Lamp posts stood in the road of a bridge | On a deck the map's class is that of the ground below. Ask `Terrain.deck()` before placing anything by class | `rim()` in `hung.ts` |
| A pavement ran into the lanes just before a bridge | A street is as wide just before a deck as on it | In the build: `full_width()`; `mapRules.test.ts` |
| The rider brushed the wall where a passage begins | A way is no wider inside a house than its opening | In the build: `passages.fit()` |
| A "low deck" stands before a house on the far shore | A far road was laid in pieces of 20 m, and the ground came up through it | `farShore.ts` lays roads in short pieces up to 700 m away |

#### Steps

| Seen | Rule | Where |
|---|---|---|
| Steps could be walked but looked like a paved slope | `STAIRS` only makes them walkable. Draw each flight with `flight()` as well, and test that | Check every entry of `STAIRS` |
| Outdoor steps were a painted strip on a slope | Every way mapped as `steps` gets treads fitted to the ground, in flights with landings between | In the build: `steps.py`; drawn by `steps.ts` |
| Long stairs with a story of their own looked like any others | Read the photo for what holds them up: treads, beams, posts, rails, lamps, signs. Count the steps from a source, then spread them over the surveyed heights | A pair of modules, `pyrkka.py` and `pyrkka.ts` |
| Steps at a wall were as steep as the wall | The survey jumps where real steps reach out from the foot of the wall. Give the flight the length its rise needs, on the lower side. Leave out copings and plants on it | `layOut()` in `steps.ts`, `Terrain.stepped()` |
| Steps one could see but not climb | Barriers opened for ways, and steps were no ways. Cut walls and fences with every flight that crosses them, not with those beside them, then walk each up and down | In the build: `kerbside.open_steps`; `tools/ride.mjs` |
| Mapped steps were missing, or a rail stood across a path | A mapped number of steps outranks a flat survey. Flights end at the edge of the way they meet, and rails open there | `steps.ts` |
| Front steps ended in the grass | A door is served only by paving that is joined to a street | In the build: `joined()` in `plots.py` |
| Wood and gravel flickered on one step | Two faces never share a plane: a filling begins behind the front board | Look from the foot of the flight |
| A stair led to a roof nobody could walk on, or an invisible wall stood at the foot of steps | The register's outline of a house takes in low roofs that people walk on. Compare it with the measured heights: a roof level with the ground beside it, or with a stair up to it, is a terrace. Give outline, height, flights and rails | `TERRACES` in the area's module, `terraces()` in `tidy.py`, drawn by `terraces.ts` |
| A stair flickered all over | It was drawn twice: by its model and by the rule for mapped steps. Name the way in `OWN_STEPS` | The area's module; `tidy.test.ts` for Täffä |
| The sides of a stair and whole walls flickered though each was modelled once | A face was drawn twice in one plane, once for each side, while the material of houses shows both sides anyway. Draw a face once, or a thin thing with `Mesher.sheet()`, which sets its sides 8 mm apart | `twice.test.ts` on every map |
| Walls of measured houses flickered, windows and all | The roofs of a city model overlap, and each brings the same wall. Of walls in one plane the highest stays, of the others only what it leaves uncovered; the same roof twice becomes one; parts of a house at one height share no ground | `once()` in `keilaniemi_roofs.py`, `apart()` in `tidy.py`; `twice.test.ts` |
| A coping lay across the top steps of a stair | The measured notch in the roof was narrower than the stair. Give the notch the width of the stair with its cheeks | Look down the stair from its head, not only up; `openHead()` in `taffa.ts` |
| Steps that looked right could not be climbed | Looking is not enough: let the real `Walker` go up every flight of every map | `tidy.test.ts`; what is still shut stands in `KNOWN` there |
| A lamp post stood in the middle of a flight | Registers place lamps to within a metre or so. Those on mapped steps go to the nearer side | In the build: `lamps()` in `tidy.py` |

#### Buildings

| Seen | Rule | Where |
|---|---|---|
| A hall stood on a football pitch | Leave out what is tagged `air-supported` or `seasonal=winter`, and a hall that covers an outdoor pitch exactly: it is summer in the game | In the build: `building_list()` |
| A building in the map covered only half of the real one, and its wing stood beside it as a shed | Compare the outline with the roof in the aerial photo. One roof is one building | Check buildings modelled by hand; `cafe.py` shows how to join them |
| Well-known towers across the water had random looks, or were missing | The far shore picks materials by chance. List what one knows by sight, with height, material and colour, once for all maps; then redo the far shore of each map that sees it with `far.py`, which leaves the rest of the map alone | `tools/map/seen.py` |
| A stray shed stood inside a house | The register splits one roof into two buildings. Join them in `OUTLINES` and remove the other by a point in `PITS` | Check buildings modelled by hand |
| A tower was drawn twice or in pieces, or its name landed on another part | A model chosen by name draws the whole building. List it in `WHOLE`, and give it a name the open map does not use for one of its parts | In the area's module; test that each name stands once |
| Towers 15 m high stood on a roof | Compare each model's highest point with the measured roof | `otaniemi.test.ts` |
| Register and city model disagree on a height | Trust the measured roof of the city model, and check it against the photo | In the build, where a source gives `roofs` |
| Houses were missing at the map's edge, their canopies floated | Buildings that cross the edge are left out. Place the edge in water, woods or streets when choosing the area; where it must cut a house, name it in `ACROSS` | Step 1; the area's module |
| Carports, canopies and park shelters were closed sheds, and bus shelters stood twice | The map calls a roof on posts a building. Take those with `building=roof`, `canopy` or `carport` and `amenity=shelter` out of the houses, and give them posts where nobody rides. Bus shelters become the model every stop has | In the build: `roofs.py`; drawn by `roofs.ts` |
| A steel cylinder stood in a church's bell tower | Mapped towers and chimneys are drawn as plain stacks. Name those modelled by hand | `OWN_STACKS` in the area's module; it also removes the building the map has at its foot |
| Painted boards looked like dirty bare wood | The wood texture is for bare wood. Painted boards are plain paint with thin joint lines among the fine parts | Models made by hand |
| Villas looked like small blocks of flats | One facade rule for every side. Give each house its street side: narrow windows and the door there, large panes to the garden | In the build: `v`; drawn by `north/villa.ts` |
| Neighbouring row houses in random colours | Houses of the same year, size and material nearby share their looks | In the build: `s` |
| A front door high above the street | Floor level came from the highest ground round the house. Take it from the ground on the door's side | `north/villa.ts` |
| A white house was taken for dark grey, and yellow brick came out orange | Judge a wall's colour from a photo in sun, start paler than the photo, and compare in the game at 13.6 h | Models made by hand |
| Brick houses came out beige or pink | Blinds and sun pale the mean colour. Take the reddish part of a wall for brick; colour words in OpenStreetMap come last | `espoo_walls.py`, `espoo.py` |
| Brick and glass changed places on a front | Check which way a wall faces against a labelled sheet of the building's walls before choosing its look | `espoo_walls.py x z out.jpg` |
| Houses buried at the street | Take the floor from the street side, with two tiers to the garden | Models by hand; `north/villa.ts` |
| Long blank walls | Fill the widest gap with a window until none is over about 4-5 m | `north/villa.ts` |
| Front doors opened onto grass | Nobody maps garden paths. The build picks the door and lays the path | In the build: `front_paths()` |
| A public toilet was a shed with one door | List all `amenity=toilets` and `building=toilets` of the map, points too. Each hut gets its entrances on the side where the path arrives, with a sign and a lamp; private ones a plain door. Without a building it is a cabin | `toilets` of the area; `toilets.ts` |
| Old villas and blocks were flat grey boxes | Take any right-angled outline apart into wings and lay a roof over them. A mapped shape wins; the photo gives the roof's colour, never its shape | In the build: `wings.py` |
| Doors, posts and blades were missing on whole fronts | A direction was taken the wrong way round, so they stood inside the wall. Test the direction against the outline on the map, and find one known door in a picture before dressing the next house | `otaniemi.test.ts` |
| A whole house got the look of its best-known side | Open the sheet of its fronts first and go through them one by one: blind gables, halls, other materials | `espoo_walls.py x z out.jpg` |
| A point set by hand corrected nothing | It lay in the courtyard. The build and the audit list points that hit no building | `NAMES`, `FACTS` |
| A house stood round a sculpture | The map tags some works of art as buildings. Look at every sight in a picture | `PITS` in the area's module |
| A sight was an ordinary block | Each sight that is a building needs a model, or at least its colour and roof | `FACTS` |
| A large flat roof was bare | Look in the photo for bays or a terrace on it | Check |
| Stones and lines of a model hovered, or were lit from below | Look at each from 2 m away and from above, and build triangles with the normals of the shape they come from | Models made by hand |
| A model lost a part when the build began to join buildings | Count the buildings of each name on every new map | Tests of the area |
| Steps led to a heap of earth in front of a house, not to its door | The model was 3 m narrower than the building. Compare every wall of a model with the mapped outline and move the wall, not the ground | `sauna()` in `villas.ts` |
| A library and a school had shop windows from floor to roof | Large plain houses of the kind `work` get glass fronts by rule. Look at each named school, library and hall in a photo; long ribbons of low windows are in `ribbons()` | `schools.ts` |
| A school of several parts had floors that did not meet | Parts of one building use one ground level, given by the outline of the lowest part | `schools.ts` |
| A fault was reported that nobody can see | The camera stood inside a house, where walls and windows show their backs. Check that the spot is outside every outline before judging a picture | Every picture round |
| One looked into empty roofs of houses in the shape of an L, T or U | Where the gable of one wing rises over the roof of another there was no wall. Close every step between two faces | `innerGables()` in `buildings.ts`; `houses.test.ts` |
| A chimney stood in the yard | The middle of the rectangle round an L lies outside it. A chimney stands at least 1.2 m inside the walls | `buildings.ts` |
| A famous house had no front door | Place door, garage and windows of a sight one by one from a photo of its street side, never evenly | Models made by hand |
| Far towers looked all alike | From afar one sees which way the lines of a front run: give `lines` as well as material and colour | `tools/map/seen.py` |
| The ceiling of a hall or porch was almost black | Light from the ground had no way in under a building. Ground one can walk on beneath a house is marked open. Compare the ceiling with a photo | `skyView.ts`; `skyView.test.ts` |
| A white brick house showed a grey net | Painted brick is painted joints and all | Texture `PAINTED` in `buildings.ts` |
| Carports stood on lawn | The ground under a carport is asphalt, joined to the nearest drive | In the build: `paved_floors()` in `roofs.py` |
| A museum was right from the lawn and wrong from above | Check a house made by hand from the ground and from above | Check |
| Villas across the street from a museum had steps but no path | `OWN_PLOTS` keeps the plot rules away from everything inside it, so it ends at the street. List the houses inside each such plot | The area's module |
| A museum modelled by hand had the wrong roof, though its front was right | Check a house modelled by hand from above as well: a flat strip of roof is not seen from the lawn | City's photo beside a picture from the same height |
| Houses modelled from measurements had no way in, or one door guessed on the longest wall | The map knows most doors: as points on the outline, and as paths that end at a wall. Put a door at each where the ground before it is free, and guess only for a house without any | `entries.py`, `entrances()` in `entrances.ts`; `entrances.test.ts` wants one for every measured house |
| A mapped door was refused though one could stand before it | The measured wall lies up to 2 m inside the mapped outline. Look for the first free ground in front, not at a fixed distance | `ahead()` in `entrances.ts` |
| Every door of a campus was the same | Colour and frame belong to the house, one kind for all doors of one house. A drive that ends at a wall is a shutter, not a door | `FRAMES`, `shutter` |
| A tower of glass offices glowed pure white on one side and was black on the other, at every hour | Numbers with two meanings: the one that means metal on a wall came to mean restaurant behind glass, so 14 storeys were lit as one. Whoever gives a number a second meaning looks for every place that already sends it; look at one ordinary building of each material (`m`) and use after such a change | `texture` in `addBuilding`, `entrances.test.ts` |
| A quarter felt eerie: dark glass everywhere and nobody behind it | Large panes show rooms, drawn in the shader without geometry: desks, shelves, tables, people. Restaurants, shops and gyms stand on the map with name and storey, so put the right room and its name at the right place | `world.venues`, `stretches()`, `venue` in the shader of `buildings.ts` |
| A gym was on the wrong storey | `level` in the map counts from different floors. Compare with a photo or somebody who has been there | `VENUES` in the area's module |
| A notch in a roof showed the sky | The city's model lacks a piece. List walls whose upper edge touches no roof, and holes between roofs, and compare each with the photo | `holes()` prints them; add the piece to `MISSING` in the area's `*_roofs.py` |

#### Walls, fences and gates

| Seen | Rule | Where |
|---|---|---|
| A fence with no way in | Fences open where a path goes through. Where no path is mapped, look for the gate in the photo | In the build: `gates()`; check gyms and dog parks |
| Walls became slopes | Find steps in the 1 m survey and cut the ground there | In the build: `walls.py` |
| A bare wall 4 m high stood in a wooded slope | A mapped height can be wrong, or the wall may be gone. Look for its shadow in the city's photo; without one, leave the wall out with `MAPPED_WALLS` | The area's module |
| All garden walls were grey concrete | The survey gives a wall's height, not its material. Take the material from the neighbourhood: natural stone, render or brick | In the build: `Villas.stuff` in `plots.py` |
| A garden wall across a road | It met the road exactly where two edges join: open walls with `intersects`, not `crosses`. Leaves of open gates need room as well | In the build: `gates()` |
| One new wall repainted every fence | Never choose looks by the number in a list. Choose by position | Everywhere |
| Hedges, walls, trees or lamps in the riding line | Register and road lines disagree by a metre. Move barriers that lie along the street, cut the rest, and keep trunks and lamps out | In the build: `riding_room()`; not used for Lauttasaari |
| A gate leaf stood in the drive | Fit gates between the real ends of the wall, and let them slide where a leaf would reach the way | In the build: `frontage()` in `plots.py` |
| Crooked ends of walls | Walls are found piece by piece. Join ends under 1.6 m apart that go the same way | In the build |
| A dry-stone wall like crazy paving | Build it of separate stones with leaning faces | `north/drystone.ts` |
| Stone walls like crazy paving, with wavy tops and arched ends | A pattern was painted on a face that follows the ground. Lay separate stones in courses, step the top by whole courses, end upright | In the game: `north/stonework.ts` |
| Stains and cracks ran across several stones | Shift the texture for each stone | `north/stonework.ts` |
| A gate in front of a wall | The register has a drive where the map has a wall. Keep 3 m free on both sides, else move the gate to the wall's opening, cut a straight wall, or leave it out | In the build: `plots.py` |
| Fences stood across ways, and moving them lost others | Bend a barrier aside point by point, never shift it whole, and never move one that holds up ground. The build prints the metres before and after: a kind that loses more than 2 % is a fault | In the build: `kerbside.clear` |
| Posts of a fence jumped between two levels at a wall | Ask the ground on both sides and stand on the upper one | `props.ts` |
| A terrace set by hand lay across a footway | Its outline had been read from the fence of a building site. Compare it with the city's paving plan, the survey and every mapped way: if a way runs through it, suspect the outline | `tools/ride.mjs` |
| A second wall stood across the stairs of a modelled one | The survey shows the same wall. Give its outline to `NO_CUTS` | The area's module |
| Drops beside service ways had no rail | It was refused because it stood in the way's room, though the wall was there already. On a standing wall a rail closes nothing new | In the build: `guards.py` |
| A fence stood in the asphalt at the corner of a house and guarded nothing | Registers keep fences that are gone. Short ones near a house, with paving on both sides and no drop, are left out | In the build: `rails()` in `tidy.py` |
| A rail ran askew beside steps that had one already | A rail mapped beside a flight is that flight's own: draw it there, not where it was drawn by eye. One on top of a wall stays | In the build: `rails()` in `tidy.py` |
| An open gate showed through its stone post | Hang leaves clear of the post by more than its stones stand out | Look at a gate from the street |
| A bank of earth lies on the paving at the foot of a wall | A square metre the wall goes through is part top, part foot, and the survey gives it something in between; so does the next one | `wall_feet()` in `build.py` asks the paving for its height 3 to 5 m out. Compare the heights with and without it as shaded pictures before a build, and look at every place it lowers by more than a metre: it first dug away the ground under stairs given by hand (`FLIGHTS`), which it did not know of |

#### Trees

| Seen | Rule | Where |
|---|---|---|
| Forests too thin or of the wrong trees | Plant from the measured canopy, not from outlines | In the build: `woods.py` |
| No trees past the city's border | The canopy data ends there. Outline the woods in `WOODS` | In the area's module |
| Pines stood in an avenue of lindens | Canopy between registered trees takes their kind | In the build |
| Young trees were 9 m high | Without a size and without canopy above it, a tree is young: 3 to 4 m | In the build |
| Trees grew through sculptures | Everything set by hand needs a `CLEAR` wider than itself | The area's module, with a test |
| Trees grew through steps, fences and hedges | Trees are planted before steps and fences are known. Check them once more at the end: they move aside, and are left out only where there is no soil | In the build: `trees()` in `tidy.py` |
| Trees grew out of bare asphalt | The register knows the tree, no map its bed: give it an opening with setts and crushed stone. In Espoo ask the photo first, since every second one is gone. Helsinki's photo is taken before the leaves and cannot tell | `treePits.ts`; `in_leaf()` in `tidy.py` |
| Bushes in a strip half a metre wide between a wall and the asphalt | It is no bed but the gap between two drawings. Below a metre it is paved, beside steps below 1.6 m. Beds drawn as such stay | In the build: `slivers()` in `tidy.py` |
| A tuft of grass in the middle of an asphalt path | Two drawings of paving did not quite meet. Holes in paving under 4 m², or nowhere wider than 1 m, take the surface around them, but not islands in streets or beds drawn as such | In the build: `specks()` in `tidy.py` |
| A tree set by hand was missing without a word | Rules may not drop what is set by hand silently: the build prints it and the audit fails | In the build: `hand_set` |
| Trees looked like furry clumps | Grow wood first, then places for twigs, and give each place a twig with real leaves close by and a picture of that same twig further off. Compare each kind with a photo at 2, 8, 20 and 60 m, with the sun behind and against it | `crowns.ts`; `grown.test.ts` |
| Spruces were thin, and the sky and the pole showed through | A flat card that lies level is seen from its edge by whoever rides past. Needles stand round their twig: two cards across each other. Measure how much open sky a tree covers, near model against far | `grow()` in `crowns.ts` |
| Shrubs were a few tufts on bare stems | Among trees and from above they had looked passable. Judge a shrub alone and from eye height | `GROWN` in `crowns.ts` |
| Rows of trees far away were darker than those close by | The far picture must have the mean colour and brightness of the tree it stands for, in sun and in shade. Measure the same band of trees before and after | Pictures of open fields and shores at 13.6 h |
| Rows of trees became dark walls after new trees went in, although pictures and trees agreed | Compare with the state before as well, in the sun and under a cloud: two things can agree and both be too dark | `tools/alike.mjs`; pictures before and after |

#### Sport and play

| Seen | Rule | Where |
|---|---|---|
| Playgrounds, courts and gyms were empty ground | Every mapped one is furnished by its kind and size | In the build: `yards.py`, `yards.ts` |
| Cars parked on tennis courts | Asphalt with a court on it is no car park | In the build: `off_cars()` |
| Skate ramps looked like stairs | They were rows of boxes. Anything curved is one smooth surface with a height at every point, drawn and ridden from the same function; never build a curve of blocks | `skate.ts`, `skateDraw.ts`; `places.test.ts` |
| A slab stood half a metre high across a path | An outline read from a photo and a way from the map are each a little off. Lay both over the photo, then narrow the slab by the difference; no slab may make a step in a way | `places.test.ts` checks every skate place, court and pad |
| A rail ran across the head of the next flight of steps | Each flight had its rails without knowing of the others. A rail ends where it would enter the room of another flight or its landing | `treads()` in `steps.ts`; `places.test.ts` |
| Outdoor steps looked like loose planks | The tread was a thin slab over a darker body. Draw each step as a block of its full height; only wood has open treads | `drawSteps()` in `steps.ts` |
| Every skate place had the same ramps, also one that was cleared years ago | Look at each one in the newest aerial photo and in the city's plans: bowl, plaza, painted ground or wooden ramp. Those read from a photo are listed by area, the others get a ramp by size, and a place that is gone stays empty | `skateParks.ts` |
| Three padel courts were one, and green | One relation may hold several courts: each part is a yard. Courts of 10 x 20 m near a padel yard get glass, frame, net and lamps. The map does not know the colour of the turf: take it from the newest photo, and the word of someone who knows the place wins | In the build: `yards.py`; `padel.ts`, `padelCourts.ts` |
| Some pitches stay plain ground | List pitches whose sport has no kind of its own, or no sport at all, and look at them in the photo | `KINDS` in `yards.py` |
| A pitch was right in place but bare | Goals, hoops, lines, turf, throwing rings and minigolf lanes are read from the photo, listed by area, and drawn by kind. A field that is bare in the photo stays bare, and so does one whose photo is older than the field | `PITCHES` in `pitches.ts`; `pitchDraw.ts` |
| Pitches were all gravel | The city's drawing calls pitches gravel, or whatever lies round them. Trust the map's surface, then the sport | In the build: `COURT` |
| A running track was missing | Tracks are areas in the map, not ways. Give each its colour, true curves, lanes and white lines | In the build: `sports.py`; drawn by `mats.ts` |
| A field's surface had the wrong colour or year | Compare the city's photos of several years: one odd year is often a repair or bad colour. Take what most of them show, and ask the person who knows the place | `aerial.py` |
| A sandbox 5 m wide floated on one side | Whatever is over 2 m wide and stands level reaches at least 0.6 m into the ground | Look from the low side |

#### Light and people

| Seen | Rule | Where |
|---|---|---|
| Floodlights drew a bank of fog | Lamp glow in the air reaches as high as the lamp. Light a pitch with several weak, low lamps | The area's `glow` |
| The same person had two sizes | Whatever is modelled twice drifts apart. Picture both with the same camera and test that their measures agree | `pyrkka.test.ts`, "as broad on the bike as on foot" |
| Squares, tram stops and lit paths lay in the dark | The registers have street lamps only. Add lamps on large paved places, at platforms and along ways tagged `lit` | In the build: `lights.py` |
| Lamps in the data were not in the game | Count what is drawn against what is mapped | `hung.ts` |
| Lamps stood in cycle lanes, in asphalt yards, and in the way of those who pass under a bridge | Check the lines of cyclists too, not only of cars. In a yard with no free verge a lamp goes to asphalt nobody drives on. What stands on a bridge blocks only up there | `settle()` in `props.ts`, `obstacles.ts`; `places.test.ts` counts them on every map |
| Lamp heads stuck out of walls | The register is older than the house. A lamp just behind a wall moves out in front of it | `settle()` in `props.ts` |
| Lamps, shelters and bins stood in ways and on tracks | One rule for all maps. Test the whole box of a thing against the room riders need, not its middle | In the game: `settle()` in `props.ts` |
| A bus shelter stood on the asphalt of a wide street | Outside every lane is not enough: no corner may stand on the carriageway while there is pavement within reach | In the game: `settle()` in `props.ts` |
| Things of the map were left out without a word | Every rule that places something needs a last resort, and a test that as many are drawn as are mapped | `hung.test.ts` |
| Shelters at tram stops had their back to the tram | They faced the nearest street. Within 5 m of a track, at one of its stops, they face the track | `besideTram()` in `props.ts`; `stops.test.ts` |
| A campus had not one parked bicycle | The map knows racks as points and areas with a number of places. Test every single place against ways, doors, steps, tracks and trees; let a row slide up to 3 m, and lay slabs where the survey shows grass. Fill them by chance that is the same each time | `racks.py`, `RACKS` in the area's module; drawn by `parkedBikes.ts`; `racks.test.ts` |
| A bike rack made riders swing at a corner of two paths | The space beside a way is not enough: the inside of a corner, 4 m along both ways, stays free too. Ride the map again after adding anything solid | In the build: `CORNER` in `racks.py`; `tools/ride.mjs` lists it as `hook` |
| Tram posts stood in cycleways | Keep clear of the way's edge, not of its middle | `trams.test.ts` |
| Clouds were salmon pink in ponds | A weak mirror image keeps the warm tint that film bleaches out of bright things: pale it | `MIRROR_PALE` in `skyView.ts` |
| Signs turned white in the light of the helmet lamp | Look at everything pale or shiny at 23.5 h from 3, 7 and 15 m with the lamp on | `post.ts` |
| A signal lamp showed only a crescent | A hood may not cover what it shades: look at every lamp from below, from the side and once from 60 m | `signals.ts` |
| Cars and people appeared or vanished in sight | At the end of a way they turn round or go on over the far land. Count arrivals and removals in a simulation, since a picture never shows them | `traffic.test.ts` |
| Traffic stood locked for good | When two block each other, all behind one of them back off together. As the last thing before a step, check that the step itself does not lead into somebody | `traffic.test.ts` |
| People walked with bent knees, or a raised arm pulled out a wing of cloth | Look at the height of the hips and at how far ahead the heel lands, and look at people with their arms up too | `feet.test.ts` |
| Plants shrank or changed a few metres ahead of the rider | Nothing may switch at one distance: fade over a long way, and compare pictures one metre apart along a ride | Film from 30 to 8 m |
| Cyclists braked for a red light and then rolled over the line | Whoever stops at a line must not lose sight of it on the last half metre. Test those still rolling, not only those far off | `OVER` in `signals.ts`; `signals.test.ts` |
| Cars left a street 30 m before the edge of the map and drove straight through a bus shelter and towards a house | Every end of a street near the edge needs a way out that a car can really drive: along the street beyond the map, or round what stands there. Streets without one are closed to cars | `onward()` in `life.ts`, `prune()` in `ways.ts`; `traffic.test.ts` tries every end |
| The menu showed the inside of a car, or only a roof | A camera that is not steered by the player looks out for traffic all the time, not only when the shot is chosen, and a shot from above needs a direction without a house in between | `mind()` and `lookout()` in `cinema.ts`; `smooth.test.ts` |
| Trees mirrored in a pond were washed out by grey | The water had two mirroring layers, and the lower one showed open sky where trees stand. Water has one surface | `STILL_WATER` in `skyView.ts` |
| Cars and bikes crossed late on red | They had been put on the road at full speed just before the line. Put nobody on wheels less than 15 m before a red light | `spawn` in `life.ts`, `redWalk.test.ts` |

#### Tools

| Seen | Rule | Where |
|---|---|---|
| Pictures from a frozen copy showed old code | Its server keeps what it has loaded: restart it after each refresh | Every picture round |
| Stones missing in pictures though they are in the game | The picture tool must update everything the camera culls | Done in `tools/look.mjs` |
| Trees hid the building to be judged | Take pictures of models without trees first, from the spot of a photo, then with them | `BARE=1` with `tools/look.mjs` |
| A model was missing and nothing said why | A shader that does not compile and shapes with bad numbers only write to the page's log. The picture tool prints it: read it | `tools/look.mjs` |
| The build stopped on lines that almost coincide | `union()` tries again on a grid of 0.1 mm | In the build |
| The build stopped at the edge of the map | Lines and outlines run over the edge. Clamp every window cut out of a grid to the grid | In the build; try a new area early, since each one finds another such place |
| A build took 60 GB and the computer went down | A rule compared every square of a line's box with every point of the line: fine for a street, not for 2 km of track. Never a table of all by all: use `cKDTree` or short pieces, and try a rule on the longest thing it can meet | `build.py` prints its peak |
| A check said "The same." of two maps that differed | It read three of nine parts. Test a checking tool on a copy with one byte changed in every part | `compare.py`, `tools.test.ts` |
| The drawn ground and the ground one rides on differed | A field of the map that `Terrain` starts to read must also be handed to the workers | `GroundData` in `groundTiles.ts` |
| A name given in Python showed no model | The map must be rebuilt first | Rebuild, then run the area's test |
| A checking tool missed what the owner saw | Try the tool on a known fault first, and measure what the player rides or sees, not what the map says | `junctions.test.ts` |
| A rule was switched off for the first map as "never tried" and hid faults for a whole round | A rule for every new area is tried on the old maps in a trial build before it is switched off there | `HOME` in `area.py` |
| A test asked for something a place made by hand draws itself | Count what is drawn by hand as well, and check that the test still fails on the old map | Tests over `BUILT` |
| A material was missing because its shader did not compile | Types and tests do not compile shaders. Look at a new material in the running game before it goes in | `tools/look.mjs` |
| A half finished change stopped a map from starting | Work in a copy and bring a change in as one patch, after the tests it touches and a start of every map | See "Several at once" |
| A test of corners found fewer kinks than the game has | Set up a check as the game sets itself up: only a `Rider` tells the graph where there is room to widen a corner. Two tools that measure the same thing must give the same list | `junctions.test.ts` |
| Bikes seemed to ride against one-way traffic for hundreds of metres | Cyclists may ride both ways in many one-way streets (`c` on the map). Ask `RoadGraph.against()`, never the flag `o` alone | `tools/ride.mjs` |
| A limit was raised from 10 to 35 degrees to make a test pass | Before raising a limit, find out what the number is made of, and measure the parts apart | Review |
| The list of accepted kinks grew with every map | An entry in `REAL` needs a look from above and a reason. After a change of the routing, take out what is no longer found | `tools/junctions.ts`; for a new area `node tools/ride.mjs` looks at every junction, the test at every fifth |
| Tram windows were open holes, and no test or page error said so | A shader that does not compile leaves its thing out of the picture in silence. Look for "Shader Error" in the console after every change of a material, and stand close to what was changed | `tools/look.mjs` fails on it |
| A test found fewer kinks than the game has | It made the lines without a `Rider`, who tells the graph where a corner may be widened. Set up a check as the game sets itself up; two tools that measure the same thing must give the same list | `junctions.test.ts` |
| A shader fault or pale water showed on one quality only | A shader is compiled when its thing comes into view. Look with traffic and trams in the picture, on Ultra, Medium and Low | `tools/look.mjs` |
| A map was built twice for two faults of the same kind | A test that loops over places stops at the first bad one. Print the measure for every place before building again | `keilaniemi.test.ts` |
| Borders of simplified shapes stayed ragged, with cracks between them | Neighbours must have the same corners along a common side before either is simplified: give both one at every step of the grid, and count what lies outside (water) as a neighbour too | `from_afar` in `tiles.py`, `groundTiles.test.ts` |
| Joining small pieces lost whole cells | Judge a corner by its angle, not by the area of the triangle there, and compare the area before and after | `cutCoarse` in `rock.ts` |
| Brown bands beside paths after a jump | Whatever is drawn from the ground's meshes is out of date when a finer mesh comes: draw it again | `GroundMap.changed` |
| A path ended in a step of 30 cm where it met another | Every way is evened out alone with its ends held still, so a step right at the joint stays. Even both ways out once more as one line through the joint, with the limit of the steeper kind | `even_joints()` in `build.py` |
| The railing of a bridge ran across a path that joins the deck from the side | Wherever a way crosses the side of a deck at the height of the ground, leave a gap in the railing. A way that only passes beneath has a deck high above it | `openings()` in `terrain.ts`, `gaps` of a bridge |
| The top of a drop, or a bench, blocked steps | The game lays flights itself, and they may be longer than those the map tools know. Whatever stops people is asked again against the laid flights when the game starts | `besideSteps()` in `obstacles.ts`, `settle()` in `props.ts` |
| Steps rose two metres within one | A flight was cut short at a gentle bend. Only a sharp corner ends a flight | `layOut()` in `steps.ts` |
| A swing stood on a path through a playground | Things placed by rule keep off every way, not only off its surface: a path is often drawn over the same rubber or gravel | `onWay` in `yards.ts` |
| Paths in the map squeezed between two walls 80 cm apart, or followed the outline of a yard along the top of a wall | Look at the spot from above. A way that nobody could ride goes into `SHUT`, one that is only drawn too far into `ENDED`, with a reason | `tools/map/sights.py`, `munkkiniemi.py` |
| Signs named the street the rider was on already | When a street goes round a corner its name says nothing: add the direction. Judge by the street before the turn as well as by the one ridden now | `names()` in `roads.ts`; `node tools/turns.mjs` counts them |
| Ponds were pale on Low and had a hard-edged patch on Medium | Where water has no view of its own, dim the sky low over the banks, and dim the finished reflection: general code before it keeps a floor of light. If a change shows nothing, set the term to a plain colour to see whether it counts at all | `bank` in `skyView.ts` |
| A check listed faults that belonged to the map next door | Tools that ride a map skip whatever lies beyond a seam (`beyond`) | `riding.ts`, `turns.ts` |
| A bay inside the land was filled in when maps were merged | An outline within another is water, not land: put outlines together by what they enclose, the largest first, never as a plain union | `land_within()` in `merge.py`; "has the sea bed and the shore" in `blocks.test.ts` |
| Junctions fell in two when maps were merged: ways met on paper, but nobody could turn there | A way's line may stop centimetres short of its junction. Know junctions by their number, never by where lines end; make new ones only where a line is cut | `network()` in `merge.py`; "has as many ways at every junction" in `blocks.test.ts` |
| Which paths count as lying by the shore changed with the middle of the map | Rules that count in squares must give the same wherever one counts from: use squares of which the middle of every map is a whole number | `CELL` in `roads.ts` |
| Doors opened into a wall | Doors come from one register, walls from another. No door behind a wall or hedge: one that was guessed goes, one that is mapped opens the wall | `reachable()` in `entries.py`; `entrances.test.ts` |
| Everything worked at home, and nothing came on the published page | A worker looks for files from its own folder, which differs in the published build. Try the build from a subfolder after changing workers or downloads | `base.ts` |
| Lamps lost their light when the next block came | A shared material was changed again by its second user. Do all that belongs to it where it is made | `pooled()` in `pool.ts` |
| Cars waited for ever at the end of the world | A list worked out ahead was made without the step that prunes dead ends. Test the finished file, not only the code that makes it | `world.test.ts`, `leaving.test.ts` |
| Tools broke unseen when a module went away | The type check did not cover them. Every file in the project is type-checked, tools included | `tsconfig.json` |
| Places excused in one check were listed again in another | The lists were written in a sheet's metres and asked in the world's. Turn them at one place | `realAt()` in `tools/junctions.ts` |
| A long check lost everything when one part of it broke off at the end | Share the work evenly among the processes, and let a broken part cost only its own results, told at the end | `tools/ride.mjs` |
| Railings, door frames and gutters were missing everywhere but on one sheet, and no test noticed | What is made when the viewer comes near was given its place in the world before it hung in its block, and blocks never work places out again. Hang it first, then `updateWorldMatrix(true, true)`; try whatever is hung in a block with a block that is not at zero | `Nearby.update()` in `smallParts.ts`, `smallParts.test.ts` |
| Whole hillsides of asphalt beside a motorway | The street register counts the banks between lanes as carriageway. Ground steeper than 30 % away from every way is taken out of it, and the photo tells grass from crushed stone | `steep_banks()` in `build.py` |
| Crash barriers looked like garden railings | `guard_rail` is a kind of its own: a folded steel beam that faces the traffic and runs into the ground at its ends | `m: 'beam'` in `build.py`, `BEAM` in `props.ts` |
| A crash barrier along the top of a retaining wall dropped to its foot and climbed back | The survey of rails and that of the ground differ by half a metre. A rail that runs along a step stands on its upper side, a fence where most of it is, and one that goes across the step ends there; a scrap of crash barrier left alone goes | `on_top()` in `guards.py`, `rails.test.ts` |
| A post at the corner of a wall stood at its foot | At an outer corner the ground on both sides of either piece is low: a post there looks across the corner | `standsAt()` in `props.ts` |
| A kerb lay across the whole street where a bridge began | A deck that widens into a junction, or is cut off at a slant, reaches further than its street's line. The lanes go on to the very edge of the deck | `over_ends()` in `build.py` |
| The street before a bridge dipped by 0.8 m although the survey has it smooth | The last metres of its line lie on the deck already, and the ground read there was that of the road below. Whoever evens out a way reads the deck's height there. To find such places compare the finished ground with the survey along every way; to find the cause print one point after each stage of the build | `up_on_deck()` in `build.py` |
| A hole of a few centimetres beside a kerb | Pieces of ground too small to be drawn go to a neighbour instead of being left out | `no_crumbs()` in `build.py`, `cracks.test.ts` |
| Lit offices were blank cream sheets after dark | Every bay had a small living room of its own, so one saw its side walls only. Rooms behind office glass are several bays wide, with lamps on the ceiling, and light up as a whole | `office()` in `buildings.ts` |
| A wall kilometres long stood over the sea, seen from far off only | Places in the rough world were kept in 16 bits at 10 cm, which reach 6.5 km; the world had grown longer, and what lay beyond came back at the other end. Lists of short numbers check that every number fits | `short()` in `sketch.ts`, `roughWorld.test.ts` |
| Woods far away were pale and houses all beige until one came near | The rough world had colours of its own. It takes them from the real houses, drawn by the tool, and its trees are set beside real ones from the same spot | `coloursOf()` in `tools/sketch.ts`, `leafy` in `sketchDraw.ts` |
| Ponds and ditches lay black | They had lost their mirror: it was asked for the level of the water before it existed, and near the bank it took the sea's level for the pond's. Look at every pond from its bank at noon: it must show sky | `levelAt()` in `waterMirror.ts`, `mirrorAll()` in `Game.ts` |
| The shore of a pond had teeth, with bare grey points | Heights are known every metre only, and they jumped from bank to bed: the level of the water then cuts them along the grid. Wherever water meets ground, let the ground fall evenly through the water's level by the distance from the outline | `ponds.shape()`, `ponds.test.ts` |
| Streets beyond the edge floated over a hollow | Where several sheets reach over a place, the first in the list was asked, and it only guessed there. Ask the nearest: it has measured what lies round it | `nearest()` in `tools/facts.ts`, `tools/sketch.ts` |
| Streets beyond the edge began as a slab above the ground, or dipped under it | The land takes over the world's own heights along the edge, the streets on it still used the rough ones, level across their width. Whatever stands beyond the edge asks `FarGround.top()`; streets lean with the ground, each side by itself | `farShore.ts`, `beyond.test.ts` |
| A straight line showed where the world ends | Its last metres were grass and the land beyond paved, or the other way round. The kind of ground is carried across the edge and gives out raggedly | `kind` in `Edge`, `vKin` in `farShore.ts` |
| A beige blur among houses beyond the edge | All low ground was painted as shore rock, even far from the water. Shore rock only where nobody has laid out yards or streets; grain goes on last, or other layers cover it | `rock` in `farShore.ts` |
| A whole wood vanished in the distance on Low | Real trees were drawn less far than real blocks are loaded, and the rough trees had already gone. Whatever replaces the rough world is drawn as far as its block stands | `Plants.update()` |
| Asphalt lay over a padel court, and a bridge ran on into it | What floats (rafts, pontoons) is land in the survey and in the register. Make it sea again and let the model float on it; leave out the mapped gangway if the model has its own | `STRAITS`, `SHUT` in the area's module, `raft()` in `keilaniemi/places.ts` |
| Different fences on the two sides of one ramp | Fences look alike within 80 m, but for those round gardens | `ALIKE` in `props.ts` |
| A wall drawn in the middle of a pavement stayed there since it holds up ground | It is moved aside like the others, by 2.5 m at most | `clear()` in `kerbside.py` |
| The check for kerbs in the way listed every underpass | It measured the street above. Ask on the rider's own floor | `strayKerbs()`, `riding.ts` |
| Hectares of "stone banks" and one huge "drive" where a sheet reaches over the city's border | The photo is white beyond the border and white reads as paving; the base map ends there, so all the rest was one face. Read a city's data inside its own border only, and take the photo from the neighbour | `border()` in `espoo.py`, `blank()` and `beyond()` in `plots.py` |
| A build stopped over the outline of one house in six hundred | Outlines from a register cross themselves. Make every one valid, and polygons only, where it is read or cut, not where it fails | `sound()` in `espoo.py`, `clean()` in `nearby.py` |
| Cutting patches took most of a build | Each small shape was cut against one outline of the whole map. Cut that outline to squares once and ask only the piece nearby | `Near` in `nearby.py` |
| Underpasses had to be listed by hand for each sheet | Find them by rule: a short straight way in a tunnel with a road or railway above it and open ways at both ends. With `BORES = None` the build does, and prints what it left out and why: read that list | `find()` in `underpass.py` |
| The road above an underpass dipped into a trench | The national model has no bridges, so the way below is cut through whatever crosses it. Carry the ground on over the bore from both sides | `carry_over()` in `underpass.py` |
| Fetching stopped west of a line through Espoo | Helsinki's elevation tiles end there, and the server answers with an error, not with an empty tile. Ask only for tiles that touch the survey | `SURVEY` in `fetch.py` |
| Paths in a shopping centre climbed to its roof | The city measures roof gardens too, and their paths lie where the map has those of the storeys below. Points inside a house and more than 2.5 m above the national model are no ground. Ask both the register and OpenStreetMap for the outline: each lacks some houses | `_on_roofs()` in `espoo.py` |
| A path kept the slope of a bank that is gone | Few points were measured on the way itself, too sparse for the rule of the ways. Three in a row that agree with each other and not with the model are enough | `_few()` in `espoo.py` |
| A road dipped a metre just where its bridge began | The coarse model has the bank below the bridge, and the deck's end followed it. No road dips and climbs again within 16 m there; where nobody measured the deck, the road before it tells | `level_joints()` in `build.py` |
| Paths fell into a pit above a tunnel | The ground was flown while the tunnel was dug. What crosses the tunnel close to its mouth goes on level over its roof. Paths that end or turn within the pit are not mended | `over_tunnels()` in `underpass.py` |
| An underpass came out metres too deep | Its roof was read at the mouths, where the ground falls away. Read it over the middle half | `carve()` in `underpass.py` |
| Rails climbed a wall and came down again | The step beside them was no wall in the data (a bridge's end, a steep bank). Count hops the way the posts are drawn, and lay the rail along the brink | `on_brink()` in `guards.py`; `rails.test.ts` |
| Streets below the centre of Tapiola | Merituulentie, the bus terminal and the garages run beneath shopping centres and squares. The game has one ground and straight, level bores, so what lies beneath houses is left out, and the squares above are the ground. Nobody may cycle on Merituulentie anyway | `tapiola.py` |
| A finished map was thrown away by its last step | Whatever is made after the map itself (the far land, platforms, bicycle racks) runs in `attempt()`: the map is written without it, the log says FAILED, and the build ends with an error | `attempt()` in `build.py` |
| An hour's build stopped at a step nobody had tried | First run every step on the middle of the sheet (`half` 400 in a copy of `area.py`), ten minutes, down to the written files. Edges, open sea and few points are where new rules fail | A copy of `tools/map` |
| The far shore had houses 5 m off | A copy of the tools had no finished maps beside it, and only the log said so. The build now looks beside its cache too and stops without them | `FINISHED` in `neighbours.py` |
| Whole blocks of streets could not be reached from the sheet's edge | A way that crossed the edge was left out as a whole, 268 of them on one sheet, and what hung on it was dropped as an island. Cut such ways 8 m inside the edge and keep every net that touches it. An underpass within 20 m of the edge is left to the sheet next door | `within_edge()` and `graph()` in `build.py` |
| A drive climbed 3 m beside a terrace and fell again | Points on the terrace and its wall had moved the drive, which had only a few of its own. What is measured on the way itself comes before what lies beside it: where its few points agree with the national model, the model holds between them | `_agreed()` and `_few()` in `espoo.py` |
| A sheet in a new part of the city came out flat at 0.2 m, and the build ended without a word | `national.py` listed only the model's sheets round the first areas. It now takes the city's list for a square they do not cover, and the build stops when a square has no ground at all | `sheets()` in `national.py`, `heights()` in `espoo.py` |
| A street over a tunnel mouth rose 3 to 5 m, though the city had measured it level | The build read only ground codes: streets and paths on something built (8041015, 8041013) have codes of their own. Over a covered road they are the ground, on a bridge the deck. Tapiola's measured deck grew from 7,500 to 14,000 m2 with them | `OVER` and `lids` in `espoo.py` |
| Heaps of the works were left standing on finished streets | A measured point was dropped when its distance from the national model differed from its neighbours', which over a heap it always does. Points that agree with each other in height are now believed against the model | `firm` in `heights()` in `espoo.py` |
| The ground dipped before a bridge or in a gap between two measured stretches | The model has the old ground there. The way is carried on evenly from the deck's height, or between the two stretches (45 m at most) | `_bridged()` in `espoo.py` |
| A strip of a deck stood on the way below | The city's own survey has bridges in it and the drawn deck lay a few metres beside them. Such strips are put back to the national model | `BELOW` in `build.py` |
| Steps of several metres where a bridge began | A piece of a street named after its bridge was taken for a part of it. It counts only where it crosses a carriageway without meeting it, lies between two bridges, or lies on the bridge's drawn outline | `named_bridges()` in `build.py` |
| A street tilted on its bridge | A ramp climbed to it from the side and both were read as one deck. Ways that neither carry on from each other nor run side by side are decks of their own | `apart_decks()`, `longest_through()` in `build.py` |
| A hill stood on a street that runs through a house | The city had measured the terrace above it. Ways one storey up without the tag of a bridge are sorted by the city's heights into bridges and ways in houses, and what was measured up there is no ground | `storeys_up()` in `build.py` |
| A junction beside an underpass sank or rose by a metre and more | What the street is above the cutting was carried on to the ground beside it. Heights over a cutting lay only the street itself; between measured places the lesser of two readings counts, against the model and against the ground as moved | `cut` and `was` in `espoo.py` |
| An upper walk sagged beside a retaining wall | Points at the wall's foot were nearer than its own. What lies across a mapped retaining wall is not asked | `walls` in `_along()` in `espoo.py` |
| Streets sloped at the edge of a covered road | The lid's heights went through the correction of the ground, which spreads. They are laid straight on the lid, before the ways | `heights()` in `espoo.py` |
| One measured height made a hump in a motorway | A point with none other within 14 m only agrees with itself: more than 1 m off the model it is left out. Tops of railings on decks likewise | `alone`, `rail` in `espoo.py` |
| A motorway had a step of 8 m across it | The national model was flown over a bank of the works. No rule tells which survey is the later one, as heights of 2011 and 2021 agreed with each other: outline such places by hand after looking at the photo | `STALE` in an area's module |
| Paths fell into pits that are gone | The city's own survey was flown over works. Where a way runs evenly in the national model but over an edge in the city's, the national model counts | `pits_of_works()` in `build.py` |
| Water lay at two levels in one pond | City and map each draw a part of it. Touching pieces nearly level with each other are one pond, others get a bank between them | `joined()` in `ponds.py` |
| A slip of a path climbed 70 % at the end of a bridge | It came out on another bridge, but its end was laid on the ground beneath both | `bridges()` in `build.py` |
| Two carriageways on one deck met it with a lip of 50 cm | Joined at one end they make a hairpin, and the deck's heights were read along that. A line whose ends lie close together gives way to the longest way across | `bridges()` in `build.py` |
| A bridge into the upper floor of a house dived to the street at its end | Its end was read from the ground beneath. A deck that has a step in it climbs one in ten at most towards what is high | `deck_profile()` in `build.py` |
| A street climbed over a footbridge that crosses it | The map has the bridge's name (Sammonsilta, Tuulikinsilta) but does not say it is one. A way called a bridge that crosses a carriageway without meeting it is a bridge | `named_bridges()` in `build.py` |
| A pitched roof hung 2 m in the air at the corner of a long block | A cut-off corner is a small share of a long outline. The corner itself is now looked at | `eaves()` in `build.py` |
| Trams climbed 1.3 m in a metre | The line is newer than the survey, so its cuttings are missing. The bed is evened over a longer way until nothing is steeper than 6.5 in 100 | `rideable()` in `build.py` |
| Fences hopped down a wall and up again | On the very line of a wall a centimetre decides which side a post is on, and the game decided otherwise than the build. Such posts count as doubtful: the fence is laid along the brink, or ends on either side of the step | `on_brink()` in `guards.py` |
| Ditches had a shore with teeth | Water narrower than 3 m has no room for its bed on the 1 m grid, so it is widened until it has | `roomy()` in `ponds.py` |
| Tram platforms lay across the cycle path behind them | The register draws all paving round a stop. A platform for one track is narrowed to 2.2 m at least | `behind()` in `stops.py` |
| Cars drove over a walkway | The map's street runs on where the ground has none for more than 25 m: it is closed to cars | the gap rule in `lanes.py` |
| Parked cars stood in the lane | They were placed before the lanes were known, and are now looked through afterwards | `clear_of()` in `lanes.py` |
| A roof stood within another | The register and the open map both have it: the smaller goes when seven tenths of it lie within the larger | `once()` in `roofs.py` |
| A wall in the sun lay in shade | Its faces were wound the wrong way round: the normals pointed into it, and the shadow is asked for a step along them | `beam()` and others in `shapes.ts`, `kit.ts`, `manor.ts`; `outward.test.ts` |
| The sloping top of a wall at an underpass was lit from below | It was told to look straight up though it slopes: whoever stands between the two directions sees it as an underside. A direction is worked out from the corners (`Mesher.face`, `away()`), never written down for a face that may lean; four corners out of one plane count as two faces | `wing()` in `underpass.ts`, the ramp in `campus.ts`, the ceiling in `agrid.ts`; `askew` in `twice.test.ts` looks at every house |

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
- A way through a building is opened only where something shows how high it is: a tag, a facade picture or a photo. The others are listed by the build and stay closed.
- `empty.py` counts things, not whether they are right.
- Heights are from 2021 and the aerial photo from 2026, so a place may have changed between them.
- An underpass is straight and level across its length. Passages that bend or climb under a railway, as the one at Leppävaara station (5 m up in its length), are left out; the build lists them.

## Adding a rule

When you fix something:

1. Ask why it happened, not only what is wrong, and which earlier check should have found it.
2. Ask whether it can happen elsewhere. If it can, look for the other cases before fixing the first.
3. Put the fix in the build or in a shared file if the data can tell where it applies. Otherwise add a check.
4. Add a test that fails without it, if a test can see it.
5. Add a line to the table of its topic above: what was seen, the rule, and where it lives.
