# One world, loaded in blocks

Decided by the owner on 29 December 2026. Done on 30 December 2026; what stays true is in AGENTS.md under "One world".

## What it has to be

- The game knows one world with one set of metres. Nobody riding, looking at the map or choosing a start can tell that the data was once made as four maps.
- The world is cut into blocks of 200 m. All blocks within about 1 km of the player are loaded, nearest first; new ones come as the player moves, and far ones go when memory is needed.
- Where a block is not there yet, the rough world stands (`sketch.ts`, `sketchDraw.ts`): one file of about 1 MB for everything. There is no loading picture and no loading screen, at a start or after a jump.
- The map screen shows the whole world, and any place on it can be ridden to.

## Words

- **Sheet**: a map as `build.py` makes it, with metres of its own (Lauttasaari, Kuusisaari, Munkkiniemi, Otaniemi). The game never loads a sheet, only blocks.
- **World's metres**: Lauttasaari's, as in `plane.ts`. A block keeps the metres of its sheet and is put in its place as a whole (`Sheet` in `blocks.ts`): rock takes its shape from its place, and models by hand have theirs in those metres.
- **Block**: 200 m square with its ground and whatever stands on it. A thing belongs to the block its middle is in.

## Steps, each checked before the next

1. [x] `tools/map/merge.py`: sheets into one world of blocks. Ground cut at the seams (`SEAMS`), heights flowing into each other over 12 m there, ways joined across them into one network.
2. [x] `Terrain` works on a window of a sheet, and `Blocks` answers for any place in the world. `Walls` does the same for `Obstacles`. `blocks.test.ts` compares both with the sheets.
3. [x] What was worked out over a whole sheet at every start (`settle()`, posts for wires and signs, traffic lights) is worked out once by `tools/settle.mjs` and comes with the blocks.
4. [x] `RoadGraph` holds the network of the whole world. `AREA=world MAP_OUT=<folder of the world> node tools/ride.mjs` rides all of it on blocks alone (`Blocks`, `Walls`, `obstaclesOf`): 1,231 km, nothing in the way, and the one ledge the sheets have too (-1445.6, -473.2).
5. [x] Models by hand are hung on the block they stand on. Everything drawn is built by block (`Block`), with the rough world until then. Light maps (`skyView`, `lamplight`, `shelter`) follow the player instead of covering a sheet.
   Done: `BlockScene` (`blockDraw.ts`) builds houses, bridges, shore, sea bed and street furniture of a block; all 486 build, and houses and bridges have the triangles of the whole sheets. What reaches over an edge belongs to the block that holds its middle (`terrain.holds`), or neighbours draw it twice. `Boulders.add` and `remove` take the stones of blocks; their shapes are made once. Tram lines keep their heights and wire holds in the map (`Rail.y` to `h`), as trams run where no ground is loaded.
   Done: `Stream` (`stream.ts`) decides what is fetched, built and dropped round the player, 1 km out, nearest first; a jump is only another place. `stream.test.ts` rides, jumps and breaks downloads.
6. [x] Out go `seams.ts`, `company.ts`, `nextDoor.ts`, `brink.ts`, `fogBank.ts`, `Land`, area tabs, loading picture, and their tests.
7. [x] Menus and loading follow the same idea; no word or list of areas is left. Start: no loading picture, the menu opens over the rough world and the detail fills in behind it. One list of starts, one list of sights. One map of the whole world, a click anywhere goes there. A jump shows the rough world at once and no screen in between. A note appears only when a download fails.
8. [x] Times: first picture, first ride, jump across the world; memory after a long ride through everything.

## What was measured before (29 December 2026, production build, M3 Pro, Ultra)

Start until the menu: 24 s. Ride from the menu to a start in another area: 18 s.

## What was measured after (30 December 2026, production build from a subfolder, same computer, Ultra)

The menu after 1.7 s, the film behind it after 6.3 s. A jump of 4 km: the ground stands after about 4 s, 600 m around after 9 s, all of 1 km after 18 s; the rough place is there from the first moment.
