# Modelling an area of Helsinki

How to take a part of the city from open data to something that looks right, in an order that avoids doing work twice.
Every rule here comes from something that was wrong in Lauttasaari and had to be fixed. When you fix something new, add its rule (see the last section).

## The idea

1. **Rules first, hand work last.** A rule in the build improves every place at once. Model by hand only what people know by sight.
2. **Measure, do not guess.** Positions come from open data or the aerial photo, looks from photographs of the real place.
3. **Look at it.** Data that passes every test can still look wrong. Take a picture, compare it with the real place, fix the worst thing, repeat.

## Steps

### 1. Choose the area and get the data

Set `E0`, `N0`, `HALF` and `OSM_BBOX` in `tools/map/area.py`, then:

```bash
uv run tools/map/fetch.py    # keeps files that exist: empty tools/map/cache first when the area changes
uv run tools/map/build.py    # about 6 min
```

**What does not move with the area.** Places modelled by hand are written in metres from Lauttasaari's origin, both in `tools/map/`
(`lauttis`, `manor`, `bjerges`, `church`, `brook`, `cafe`, `underpass`, `sights`, and `REDRAWN` and `MOVED` in `build.py`) and in `src/`
(`landmarks.ts` and what it calls, `monuments.ts`, `kasinonranta.ts`, `cafe.ts`, `PATCHES` in `playground.ts`, `LOOPS` in `sailing.ts`, `SWAN_HOMES` in `waterfowl.ts`,
`starts.ts`, `sights.ts`). The game holds one area at a time. Before a second one is built, these must be gathered per area and the build told which to use. That has not been done.
`facades.py` reads a survey that covers Lauttasaari only, so elsewhere walls get their colour from the register and OpenStreetMap.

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
node tools/look.mjs name '[[-484,234,3.4,-473,219,1,13.6,60]]'   # the game from the same place; needs npm run dev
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
