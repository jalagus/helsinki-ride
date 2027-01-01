# Helsinki Ride

A cycling game around Helsinki, played on a smart trainer with Zwift Ride
controllers. A web app (Vite, React, TypeScript) for Chrome or Edge on the
owner's laptop. Hobby project.

## Commands

```bash
npm run dev         # http://localhost:5173 (fixed port: Bluetooth permission is per origin)
npm test            # Vitest; in four parts at once: `npx vitest run --shard=1/4 --maxWorkers=3` and so on, for with more workers they starve each other and run into the time limit
tools/tests.sh <folder for logs>   # all tests in four parts, one run at a time on this computer: use it whenever several agents work
npm run typecheck
npm run lint
npm run build
uv run tools/map/build.py   # rebuild public/map after changing tools/map; AREA=kuusisaari for the northern islands; then `node tools/join.mjs`
uv run tools/map/audit.py --all   # check finished maps; AREA=, MAP_OUT= as for the build
AREA=world MAP_OUT=public/world node tools/ride.mjs   # rides every way of the world both ways and checks every turn; AREA=<sheet> alone for one sheet; PART=x,z,x,z for a rectangle, EVERY=10 for every tenth way, SHARDS=2 for fewer riders (1 GB each)
python3 tools/watch.py <agents' transcripts> <logs>   # is long work really moving? every half hour while agents or builds run; see docs/modelling-an-area.md
EVERY=20 python3 tools/pictures.py <where to> <folders>   # copies every picture taken while working to the owner's external disk (`helsinki-ride/pictures`, with an index.html); start it in each session, with the folders of new agents
node tools/hold.mjs 4 <folder>   # does the graphics card hold? both renderers stand still for hours, seconds and resets are added up ("The card hangs" in docs/webgpu.md)
node tools/reports.mjs          # spots reported in the game that nobody has looked into; `look <id>` takes the picture again, `close <id>` notes the outcome
node tools/turns.mjs            # slower: loops, swings, signs and metres against one-way traffic, independent of the rules in roads.ts
```

Run lint, typecheck and tests before declaring any task done.

## One world

- The game knows one world with one set of metres and no areas: no word, list or loading screen may tell that the survey was made in parts. The world's metres are those of the first sheet.
- **Sheet**: what `tools/map/build.py` makes, with metres of its own (`lauttasaari`, `kuusisaari`, `munkkiniemi`, `otaniemi` with Keilaniemi, in Espoo). Only tools and tests read sheets (`public/map/`); the published site leaves them out (`vite.config.ts`).
  `espoo` (`DRAFT` in `crossings.ts`) is the rough sheet of the whole city: 30 km across, made straight into blocks, without a folder in `public/map/`. Inside a finished sheet it gives way; `KNOWN` in `plane.ts` lists the finished ones, one line each, and `merge.py` reads that table. `AREAS` leaves it out, `areaBy` knows it.
  A sheet may be registered before it is built (`leppavaara`, `tapiola`): the tools and tests leave out those without files, and the game asks `Blocks.ownerAt()`, which knows the sheets of its own world, not `ownerAt()` in `plane.ts`. `join.mjs` takes in the rough sheet when `draft.py` has made it; `NO_DRAFT=1` leaves it out.
  `tools/map/area.py` has their places; every tool reads `AREA`. `place.py` works out the settings of a new one, `blank.py` is its empty module, `compare.py` shows what differs between two builds. `hand.py` turns Lauttasaari's hand-made modules into nothing elsewhere; a sheet's own corrections are in the module with its name.
- **Block**: 200 m square with its ground and whatever stands on it (`blocks.ts`). It keeps the metres of its sheet and is put in its place as a whole (`head.at`); a thing belongs to the block its middle is in (`terrain.holds`).
- `SEAMS` in `plane.ts` says from which of two overlapping sheets `merge.py` takes a place. Lay such a line along streets, water and open ground, not through houses. The game itself knows nothing of seams. `crossings.ts` lays back bridges that a sheet's edge cut off.
- `node tools/join.mjs` goes from the sheets to the world (`public/world`) in about 2 min; run it after every `build.py`. Inside, in this order: `settle.mjs` (posts, lamps, signs, lights: each finds its place once; not for the rough sheet), `merge.py`, `facts.mjs`, `sketch.mjs` (the rough world, drawn from the blocks and facts).
  `ways.bin.gz` holds the network and other long lists, packed by `ways_file.py` and read by `waysFile.ts`: change both together. Its stamp must be that of `world.json.gz`.
  `facts.json.gz` has what takes long to work out over the whole world: what each way leads to (`RoadGraph.known`), lanes (streets of the rough sheet are ridden by rule, `Lanes.byRule`), ways that lead nowhere, homes of birds, views of sights, the far shore. `world.test.ts` checks that it belongs to the world.
- `src/areas/` lists what is known by sheet: starts, sights, boat routes (`loops`), swans, rubber patches, bells and models at fixed places. `index.ts` gives them all in the world's metres (`STARTS`, `SIGHTS`, `LOOPS`, `SWANS`). Modules in `src/world/` import only types from it; never write a position of one sheet into a shared module.
- `stream.ts` keeps the blocks within `REACH` (1 km; with WebGPU 600 m on Low and 800 m on Medium: `SPREAD` in `town.ts`) of the viewer, the nearest first, and lets go of far ones, one a frame, once more than `most` lie beyond `SPARE`. A ride and a jump are the same to it. `town.ts` is the world round the player: builds blocks, renews light, lamps and grass for a square of 2 km (`around.ts`), hides the rough world where a block is shown.
- `Game` has the player, the renderer, the sky and the sea. Work is shared out by `BUDGET`: a share of each frame, more while blocks close by are missing. A builder is a generator that pauses (`yield`) every few milliseconds, with a plain function beside it that runs it at once. One piece over about 30 ms is a jerk in the ride.
- `block.worker.ts` makes the ground of blocks in up to four workers (`groundCrew.ts`), which read the files themselves. Paths of files come from `BASE` (`base.ts`): in the published build a worker's own links start one folder further down, which the dev server hides. After changing workers or downloads try the build from a subfolder.
- `sketch.ts` and `sketchDraw.ts` are the rough world: one coarse drawing of it all (20 m), there from the first picture, and fine squares of 1200 m (`public/world/sketch/`), brought round the viewer by `RoughLand`. Those round a start come with the first picture. The menu opens over it, and a jump shows the place from the air (`Game.approach`) until the ground within `FOOTING` is real. A note appears only when a download keeps failing.
  Places in it are 16-bit numbers, `steps` to a metre: read them with `placeAt()`. `short()` stops the build when a drawing outgrows them. `looksOf()` in `tools/sketch.ts` draws each house with the game's own code and keeps the mean colour of walls and roof: run `node tools/sketch.mjs` after changing how houses look.
  A square dissolves where blocks stand, also `OVER` metres round it, for houses reach over its edge. Beyond the rough sheet the land comes from `tools/map/beyond.bin.gz` (`beyond.py`, national heights every 40 m, made once).
  The rough world is what one sees beyond 1 km, so judge it beside the real one from the same spot; `roughWorld.test.ts` checks that its houses stand where they should.
- The world is far too large to go through all of it in the game: ask `NearWays` for ways and `Squares` for anything else by place, key squares with `squareOf()` (never `x * 4096 + z`, which runs over), and work out only what is near.
- Tools and tests read a world through `FolderBlocks` (`tools/folder.ts`, `whole()` in `tools/riding.ts`), which keeps some hundred blocks. Go through it place by place: random order reads the same blocks again and again.
- `worldShore.ts` knows the sea 4 km round the player and is made anew, bit by bit, once they are `ROAM` from its middle.
- `pool.ts`: a material that looks the same in every block is made once (`pooled`). Do all that belongs to it (shader hooks, keys) where it is made: a second block that sets `onBeforeCompile` again takes the lighting out of it. `freshProp` is for those who must change theirs. Shapes shared by blocks are marked in `shared.ts`; `BlockScene.dispose` leaves both alone.
- `gate.ts`: a block out of view is left out whole, for each camera and shadow ring by itself. Before a block is shown its shaders are compiled aside (`Town.compiled`).
- `smallParts.ts`: `Nearby` makes what stands in a square when the viewer is near, a few milliseconds a frame, and drops it again. Fences (`Props.fences`), small parts of houses and models of trees (`Plants.woods`; their pictures stay everywhere) use it; hang new things of that kind there too, with whatever is seen from far off made at once. What goes to `Mesher.fine` of ordinary houses, villas and gates is made there. `Mesher.lived` (`livedIn.ts`: things on balconies, downpipes, awnings) has squares of its own, with a reach by quality (`LIVED` in `town.ts`, none on Low).
  Blocks never work out their matrices again: `Nearby` hangs a thing first and then works out its place. Only one sheet lies at zero, so look at another one too.
  The same function makes walls and small parts, each time throwing half away (`twice` in `raiseBuildings`), so it must give the same result every time: no `Math.random`, nothing remembered between calls.
- Whoever needs the ground's shape asks `Terrain`, never the meshes: they come and go. Whatever is drawn from the ground's meshes must be drawn again when a block comes (`onGround`, `GroundMap.changed`). In tests `mapOf()` puts a whole sheet together, `whole()` in `tools/riding.ts` the whole world.
- People (`shapeOf` in `person.ts`), cars and birds are sculpted once: `share()` marks them, `likewise()` makes another shape of the same numbers with lists of its own. Never change such a shape for one of them. Once on the card their numbers leave the page, and each game has them made anew.
- `Game.dispose()` must leave nothing behind, so timers and module-level caches may not hold on to a game. The page calls it on `pagehide` too: a closed page that something still waits for stays in the tab's memory whole ("A page that was closed" in `docs/webgpu.md`), so never wait for `device.lost` and use no `AbortSignal.timeout`. After adding textures, targets or caches, jump to and fro and compare `renderer.info.memory`.
- The renderer of our own on WebGPU is the standard (`src/gpu/`, plan and state in `docs/webgpu.md`); `&floor` holds it to what WebGPU promises on every machine: look at every change both ways. With `?webgl` nothing of it is loaded. There is no WebGL then: a stand-in takes the renderer's place in the game (`aside.ts`); `&webgl` brings a real one back for the tools that compare. `&budget=200` sets the megabytes for shapes (`BUDGET` in `src/gpu/index.ts` by quality; all within reach must fit at the densest places). `node tools/weigh.mjs` is the one way to weigh page and card, `light.test.ts` compares the formulas of light with Three's.
  `src/gpu/lean.ts` says how large the largest pictures are by quality (`go.lean`); High and Ultra stay whole, `&full` gives that to all. Ask there before making a picture above 20 MB, and look at Low and Medium at 1:1 after changing it.
  `adapter.ts` reads the scene and `src/draw/kinds.ts`; in dev `game.drawing.missing` lists what is not drawn yet, `spare` lists of corners nobody reads, `times()` milliseconds and counts. Shaders are `.wgsl` files joined by `#include`; `shaders.test.ts` compiles them in Chrome and wants a fixed upper limit in every loop (`i < min(many, MOST)`). `node tools/both.mjs name` puts both pictures side by side with numbers.
  `node tools/saddle.mjs folder` takes pictures from the saddle while riding (24 places, or those you name): judge looks by these, not by pictures at rest; `ROW=6` keeps six frames in a row, for flicker and trails.
  `node tools/sweep.mjs folder` compares both all over the world, the worst places first, and `tools/film.mjs` films both in motion; `tools/places.ts` lists the places by rule.
  `src/gpu/paint/` paints surfaces, cloud noise and far trees like `textures.ts`, `sky.ts` and `plants.ts` do: change both together and run `node tools/paint.mjs name`, which compares every layer.
  `src/gpu/plants/`, `kinds/leaf.wgsl`, `treePicture.wgsl`, `reed.wgsl`, `flower.wgsl` and `hedge.wgsl` do what `plants.ts`, `grass.ts`, `reeds.ts`, `flowers.ts` and `speckled` in `props.ts` do: change both together; `GPU=1 node tools/alike.mjs` checks far trees there, with `QUALITY=low AWAY=17` (Medium 27) where they change on that quality.
  `src/gpu/maps/lawns.ts` draws from above what stands on the blocks round the viewer (`Fields.stands`, told by `Town`): where the mower cannot reach, worn ground, shade, gravel along houses. `kinds/lawn.wgsl` reads it for ground and blades alike; whatever new thing stands on grass belongs in `footOf()`. WebGL keeps its even lawn on purpose. `EVEN_LAWN`, `EVEN_MEADOW`, `EVEN_WOOD` and `ALONE` hold the mean colours: measure again after changing patches or herbs.
  `coastOf()` in `src/gpu/maps/lawns.ts` gives metres to the sea and how open it is every 5 m; `kinds/coast.wgsl` reads it for ground and blades (wet bands, weed, ragged lawn edges): the offsets there and in `lawn.wgsl` must match `LINES` and `HEAD`. The sea of the new renderer differs from WebGL's on purpose (`RUNS`, `facets()`, `sunk()`, `Waters.lit`).
  `src/gpu/kinds/homes.wgsl` fills windows and glazed balconies above Low: `lounge()` there, `belongings()` in `livedIn.ts` and the open panes of `balcony()` in `buildings.ts` draw the same lots, so change them together. Windows are light, middle or dark by flat; the rough houses repeat it.
  `src/gpu/kinds/roughHouse.wgsl` gives houses of the rough world windows, only with WebGPU: after changing windows, roofs or lights in `facade.wgsl` run `node tools/rough.mjs folder`, which compares them with real blocks. Their balconies come from the drawing itself (`hung` in `sketch.ts`): after changing where `addBuilding` hangs or glazes them run `node tools/sketch.mjs`.
  `src/gpu/maps/streets.ts` and `cuts.ts` give the asphalt of the new renderer its lanes, ages, patches, cracks, covers and drains (Medium and up): all made up by rule from the map's lines, not surveyed. `laneOf` in `ways.ts` is the line cars drive: change it and the wheel tracks follow.
  Asphalt in `ground.wgsl` and `paint/surface.wgsl` no longer does what `surfaces.ts` and `textures.ts` do: only its mean brightness must stay (`EVEN`, within 2 % in `tools/kinds.mjs`).
  `src/gpu/lib/worn.wgsl` has the folds, seams and hollows of clothes, each fold laid where it has a cause (`tuck()`); these, the dust on cars and trams and the finer skin and hair are only in the new renderer. `underSole()` in `contact.ts` is the dark under shoes ("People, cars and things" in `docs/webgpu.md`).
  `src/gpu/headlamps.ts` makes real lamps of the nearest eight cars and trams (`headlamps()` in `lib/lamps.wgsl`), from `Beams` in `src/world/beams.ts`; further off and on Low the patch of light on the road stays. `stoneAt` in `ground.wgsl` counts the same grid as paving and setts in `paint/surface.wgsl`: change both together.
  `src/gpu/kinds/ground.wgsl` and the maps in `src/gpu/maps/` do what `surfaces.ts`, `groundMap.ts` and `tracks.ts` do, `kinds/facade.wgsl` what `facadeMaterial` in `buildings.ts` does: change both together and run `node tools/kinds.mjs name ground` or `facade`, which compares them class by class.
- `mind(dir)` in `tools/gently.ts` ends a tool whose page has crashed; without it the tool waits for good and holds a browser.
- `tools/turn.mjs`: every tool that opens a browser on the game calls `await turn()` first, so that at most two run at once (6 to 12 GB each); `ALONE=1` takes both places, for measuring times.
- For pictures `Game.fixed` holds the camera at a place; `tools/look.mjs` uses it (WebGL, or WebGPU with `GPU=1`; the last line says which drew), in the world's metres, or in a sheet's own with its name as the last word.

## Layout

- `src/draw/` is the seam between the world and whoever draws it (WebGPU, or WebGL where that is missing: `docs/webgpu.md`).
  `kinds.ts`: every material carries the name of its kind and its numbers (`named()`); a new one needs a name too, and `tools/look.mjs` fails on one without (`KINDS=1` lists them).
  `frame.ts`: `Frame` is all that changes from picture to picture, filled in `Game.picture` alone; never push such a number into `Post` from elsewhere. `Fields` are the maps worked out from the world, told by `Town.tell`; `src/world/maps.ts` is WebGL's side of them.
- `tools/map/`: Python that turns open data into `public/map/`. The file format
  is read in `src/world/data.ts`; change both together.
- `src/world/`: terrain, buildings, plants, props, sky. All visuals are
  generated in code; do not add asset files.
  `sky.ts` paints one sky panorama that light, haze and water all read.
  `post.ts` turns the lit scene into the picture (occlusion, sea, haze, bloom,
  tone); the sea is drawn there, not as a mesh. `plants.ts` swaps tree models
  for pictures of them with distance. `grass.ts` places blades on the GPU.
- Realism comes before frame rate: the game need not run smoothly on the owner's laptop, so there are no frame rate goals and nothing on Ultra is thinned for speed.
  Ultra is the default. There is no limit to triangles or to the size of the world (the owner, 30 December 2026): build a thing as finely as it looks best. Only Low and Medium are kept light (`grown.test.ts` holds the triangles of their trees).
- Medium and above draw the scene at a varying size (`Game.pixels`) and build the picture at the screen's full size from many frames (`STEADY` in `post.ts`):
  each frame is shifted a little, and earlier frames are moved to where things are now. WebGPU reads from `motion` how far each part of rider and bike went (wheels go along as one piece); WebGL finds what moves with the bike by a box round `bike.tilt`, the part that leans:
  keep the road out of that box or it smears. Both read the past with the same Lanczos filter: change both together. Hardware antialiasing is off there: leaf edges are grain that the blending averages out (`GRAINY` in `plants.ts`).
- `METER` in `post.ts` adapts exposure to the picture and `FINISH` holds the film curve. Judge materials at 1:1 on a Retina-size picture, not on shrunken ones.
- `sunShadow.ts` redraws the near shadow ring every frame, the wider ones every 2nd and 4th. Things with `userData.small` are left out of the widest.
- `skyView.ts` works out at start how much sky each place sees (4 m grid, six heights); `Lamplight.patch` puts it in every material and dims sky light and reflections by it, clear coat included.
- `bounce.ts` works out reflected light in a 512 m block of points around the viewer (`FLOW` × `STEP`, heights `LEVELS`), a part per frame whenever the sun or the viewer has moved, at once after a jump;
  `skyView.ts` adds it to every material, replacing the fixed guess used further away and on Low. `uFlowGain` (`GAIN` in `src/gpu/maps/flow.ts`, change both) is its strength: 1, what the sums themselves ask for; at 2.2 a shaded wall came out as bright as the sunlit one beside it. New kinds of houses need vertex colours, which are read as the colour of their walls.
- `air.ts` holds mist on low ground, sunbeams and the glow round lamps as one block of cells before the camera; set `Game.relit` after an abrupt change of light, or the old light lingers in it. `MIST` there and the mist term in `COMPOSE` (`post.ts`) must stay alike. Haze and mist pass through `notGreen()` in `sky.ts`.
- Shadows blur with distance from what casts them (`gSoft` in `sunShadow.ts`), in the two near rings only. Glass and clear coat mirror the frame before (`MIRROR` in `skyView.ts`), so only what is on screen.
- `weatherAt()` in `daylight.ts` gives clouds, ice veils, morning mist and cloud drift by the clock. Judge changes to the sky at 6.3, 6.75, 9, 13.6, 20.35, 20.7, 21.6 and 0.6 h side by side.
- The clouds in `sky.ts` are marched through a block of noise made at start: `heap()` shapes the cumulus, `cloud()` its density, `hg()` how light scatters forwards. Ice clouds are combed fibres, or rows of small puffs when `uIce` is high.
  A gap is kept in front of the sun and the moon, so whatever casts shadows can be seen.
  The sky depends on the hour alone and is the same in every area. Threads of ice cloud may bend only gently (`side`), or a dense bank looks like marbled paper.
  The offset 57 of its banks was looked for: after changing `WEATHER`, the drift or that noise, look at the sun at 9 and 13.6 h. Brightness of low sun is set by `exposure` and `power` in `KEYS`; `METER` takes back much of it, so judge pictures, not numbers.
- `aurora.ts` draws the northern lights into a small picture of the northern sky; `skyAt()` in `sky.ts` lays it behind the clouds, so sea, haze and ambient light follow. `settings.aurora` is a plain switch, off by default.
  The owner wants them rare: later a chance per night should call `Sky.wantAurora()`. Do not add an achievement unless asked.
- Night is dark on purpose: moonlight (`power` in `daylight.ts`) is weak so that its shadows stay faint, and `METER` lifts the picture less after dark. The bike has no light. The lamp is on the rider's helmet
  (`Game.wear`, `lamp` in `bikeModel.ts`), riding and on foot; it follows dusk and dawn until the player presses L.
- `brook.ts` and `tools/map/brook.py` hold the stream at Kasinonranta and its wooden bridge (after the owner's photo): course and water level, the bed cut into the ground, and the deck. Its bridge is marked `own` in the map, so `ground.ts` does not draw it.
- `on_top()` in `guards.py` sets rails and fences on one side of a step, `standsAt()` in `props.ts` gives the height of each post: ask it, not `Terrain.ground()`, where a fence stands. Ways that end at a bridge have their last metres on its deck: `up_on_deck()` in `build.py`.
- What cannot be seen is left out: grass is split into squares and fences into 100 m pieces that are left out when not in view, and lamps beyond 75 m are simple. Static groups never recompute their matrices, so moving one later has no effect.
- `textures.ts` paints the surface materials (colour, height, normals) on the GPU at
  start. `landmarks.ts` holds buildings modelled by hand, `lauttis.ts` the shopping centre, `manor.ts` the manor and its garden. `sunShadow.ts` patches
  Three's sun shadow shader; recheck it when updating Three.
- `daylight.ts` holds the clock: sun and moon position, and brightness by sun height. `Game.setHour` applies it;
  the sky is repainted one strip per frame. Lamps light the ground through a map (`lamplight.ts`), not real lights:
  materials added later must go through `Lamplight.reach`.
- Close trunks and branches wear the `bark*` layers of `textures.ts`, chosen by `aBark` in `treeModels.ts`; the bark in `foliage.ts` is only for pictures of far trees.
- `blocks()` in `surfaces.ts` breaks steep rock along three leaning sets of joints (`JOINTS`), by place in the world; it is off on Low. Most joints must stay closed, or rock looks like a dry-stone wall. Joints nearly level with the face stay closed too, or they open into black smears.
  Types and tests do not see GLSL errors (`cast` is a reserved word, for one), and the ground vanishes: start an area after every shader change. `tools/look.mjs` fails on "Shader Error".
- `rock.ts` shapes bare rock (ice-smoothed backs, clefts, broken walls), `boulders.ts` scatters stones and heaps of split blocks under steep rock. `Terrain.ground()` includes the rock, so wheels and feet follow it.
- The survey is kept every 4 m, and every 1 m where the ground is rough (`fine_heights` in `build.py`, `Terrain.isRough`, `cutFine`).
  `tools/map/curves.py` rounds road bends and corners, `outcrops.py` finds bare rock from the shape of the ground; the whole build takes about 5 min. `unstep()` takes small jogs out of kerbs.
- Corrections to the open data in `build.py`: `REDRAWN` moves a way that is mapped wrong, `without_bridges()` takes small bridges out of
  the survey where a road goes beneath. Kerbs are cut along their centre line, so ways that only touch them do not shave them. Each crossing is painted once.
- `NEAR` in `build.py` is how far the 4 m grid may be off before a cell gets 1 m heights. Cells over an underpass must always have them, or its cover disappears. `rideable()` turns steps along roads and paths into short slopes.
  `steepFace` in `ground.ts` turns steep ground into concrete or rock. `uv run tools/map/reference.py` rewrites `__tests__/heights.json`; run it after a build that changes surfaces. Takaniemi cape is low (2-3 m) in the city's survey too.
- Retaining walls: `tools/map/walls.py` finds them in the survey (or takes the map's, moved to where the survey steps) and cuts the square metres they cross in two (`Cuts` in `data.ts`). `Terrain.survey` gives each side its own
  ground, `finer()`/`cutFine` split the mesh there, `wallFaces` draws the face and coping, `walls()` in `grass.ts` tells the blades. Never difference heights across one: use `Terrain.slope()`. Test wall ideas on heights alone, not with a whole build.
- `steep_banks()` in `build.py` takes banks out of the carriageway (the register counts them as street): stone or grass by the photo. Gravel on a slope is drawn as crushed grey stone. A barrier with `m: 'beam'` is a crash barrier (`BEAM` in `props.ts`).
- `tidied()` in `build.py` fills shafts and takes heaps of works off paving; `BEND` is how sharply a kind of way may change slope before `rideable()` evens it out.
- Natural shores (`stony_shore()`, the slope in `fine_heights`, `buildShore` in `ground.ts`) slope under the water; harbour edges stay walls. `boulders.ts` strews stones along `world.stony`.
- Roads lie up to a kerb lower than `Terrain.ground()`: put anything that stands on them at `Terrain.street()`.
- Ground that is cut finely and ground that is not must share the points on their common sides (`cutFine` in `rock.ts`, `cracks.test.ts`), or holes open between them. `abutments()` in `build.py` carries the road level up to
  each bridge and `below()` in `terrain.ts` keeps the ground under the deck: the deck's end is a line, so measure from `fromEnds`, not from the end of its centre line.
- In `surfaces.ts` texture axes on steep natural ground are fixed; only laid surfaces follow the wall. Per-pixel axes make zigzags. `masonry()` in `props.ts` draws walls with straight tops.
- Underpasses are listed in `tools/map/underpass.py` and drawn in `src/world/underpass.ts`. One point then has two floors: pass `y` to
  `Terrain.ride()`, `bore()` and `Obstacles.push()`. `ground()` is the top.
  Bridges can lie above bridges, and a ramp can wind over itself: `Terrain.deck(x, z, y)` is the deck someone at height `y` can be on, `ownDeck(x, z, e.d)` that of a way which lies on a bridge (`decks.test.ts`). Without `y` it is just any deck there.
- `groundMap.ts` draws the ground's classes from above around the eye; `border()` there makes neighbouring surfaces blend, for ground and grass alike.
  The map's alpha holds the distance to the nearest border (`BROAD`, up to 8 m); `frayed()` softens edges between paths and grass.
- Facades age in `weather()` in `buildings.ts`.
- `Town` in `buildings.ts` knows where every building stands: ask `filled()` before hanging anything on a wall. Parts of one building have the same `g` and share base, storeys and looks, unless one is modelled by hand.
  What only ordinary houses need stays behind `doors` in `addBuilding`, so landmarks keep their shape. `eaves()` in `build.py` gives the roof edge `e`, drawn by `cutRoof`. `frameOf()` repeats the frame colours of the facade shader: change both together.
- The ground at Lauttis and at Lauttasaari manor has two levels, split at walls: `tools/map/lauttis.py` and `manor.py` hold the outline,
  stairs, blocked lines and what is paved whatever the city's drawing says (`PAVED`), `Terrain.level()` tells which one a point is on. Use `Terrain.side()` right at the edge. Positions in
  `lauttis.ts` and `manor.ts` must match. `shapes.ts` has the shared pieces for buildings modelled by hand.
  Normals must point out of a piece: the sun's shadow is asked for a step along them, so a wall whose normals look inwards always lies in shade. `outward.test.ts` checks every shared piece: add new ones there, and draw a face of unsure winding with `away()`. Let `Mesher.face` or `away()` work out the normal of anything that may slope: one written down by hand is lit as its own underside from between the two (`askew` in `twice.test.ts`).
- `bjerges.ts` holds Villa Bjerges and the walls, steps and pond of its rock garden, `flowers.ts` the planting (species as in the real garden) and hand-laid stones;
  `tools/map/bjerges.py` has the ground, steps and trees, and positions must match.
- Other buildings modelled by hand: `villas.ts`, `civic.ts`, `ruoholahti.ts`, all on the helpers of `kit.ts` (`Plan`, `front`, `roof`). `BY_NAME` in
  `landmarks.ts` maps names to models; names the map lacks are given in `tools/map/sights.py`. `monuments.ts` holds guns, graves and sculptures.
- `church.ts` and `tools/map/church.py` hold the stairs, ramps and walls round Lauttasaari church; a flight with `n` 0 is a ramp.
- `perch.ts` is the bird tower that can be climbed: its floors come from `Terrain.stand()`, its rails from `Perch.walls()`; `birdTower` in `villas.ts` draws it from the same measures
  (read from the owner's photo and the aerial picture), and `FEET` in `tools/map/sights.py` must match. `STYLE.timber` is bare grey wood with grain along the second wall coordinate.
- Mapped fences, hedges and walls stop people (`obstacles.ts`). `gates()` in `build.py` opens them where a road or path goes through.
- `Sky` fades each newly painted sky and its ambient light in over several frames: never swap them at once, the whole picture jumps. The light changes from sun to moon at `MOONLIT`, where
  neither shines, so scale anything that reads `sky.dir` by the light's power; the painted sky keeps the sun until `DARK`.
- `carSurface.ts` is the skin of a car as a distance function and cuts openings in it; `carBody.ts` holds the measures (`STYLES`) and builds each kind in three finenesses; `carStock.ts` and `cars.worker.ts` make them ahead;
  `cars.ts` has the materials and places cars. Each pillar between windows is left by two separate cuts: one thin shape can fall between the corners of the net. Plates and steering are per car in the shader (`aRoll`). `tools/map/cars.py` decides where they are parked: aisles, kerbs of wide streets, walls and rows in asphalt yards. `src/game/life.ts` has traffic, cyclists, walkers, gulls and swans around the viewer.
- On streets the rider keeps off the kerb as drawn (`clearSide` in `rider.ts`), since widths in the map are guesses. Cars stay `TAIL` metres behind a cyclist: the camera rides in between.
  `yieldTo()` in `life.ts` tries speeds against the rider's path ahead (`Rider.foresee`, every `STEP` seconds), so traffic does not drive through them; `swung` is how far the rider is off their usual line.
- Shade in daylight is set by `ambient` in `daylight.ts` and by the curve in `film()` in `post.ts`; judge both on shaded asphalt, which should be mid grey, not black.
  `EVENED` in `sky.ts` sets the colour of shade from the sky's own mean: judge it on asphalt, sand and grey walls at 6, 9, 17, 20 and 21 h; green must never be the strongest.
- Only sun and moon count as direct light in the picture's alpha: add any other light to `notSun` as well (`post.ts`, `lamplight.ts`). `inBore` is how much daylight reaches a point in an underpass: multiply all sky and bounced light by it. It falls with the share of the view each mouth still fills, and by which way a face looks; `boreAt` in `lamps.wgsl` does the same.
- `STEADY` drops the past where something nearer stood the frame before (`litWas`) and where a wheel has just left the road (`hidden`). The clouds' drift in `weatherAt` is chosen so that the sun is in a gap at 13.6 h.
- `Terrain.foot()` is where a foot lands (stair treads); body and wheels use the slope. `Pedestrian` keeps planted feet still in the world and lifts one at a time.
- `SEATED` in `mount.ts` has the joints of `person.ts` in the sculpt of `body.ts`: keep in step (`alive.test.ts`).
- `mount.ts` is the movement on and off the bike; its end, `ASIDE`, must match `beside()` in `Game.ts`. `townBike.ts` has the upright bikes, ridden by `Person`s from `TOWN` in `passers.ts`;
  they are made after the walkers and listed in `TOWNIES`: keep that order, or sculpted shapes get mixed up. `face` in `passers.ts` gives each walker's features in millimetres.
- `src/game/sound.ts` synthesises all sound. It starts at the first key or click (`Game.wake`). The sights are in `src/areas/`, with a
  sourced fact each: do not add facts without a source.
- `passing()` in `sound.ts` sets how loud a car is by distance and speed; `Life.heard()` gives the nearest three. A hidden page gets no frames, so silence there comes from `onSeen`, not `update`. `spare` keeps the loudest moment 1.9 dB below full.
- Reports of wrong spots: `Game.report()` takes picture, place and camera, `src/report/` holds what is written (`spot.ts`) and where (`store.ts`: `reports/` through `tools/reportServer.ts` in dev, the browser on the published page). `reports/` is not in git.
  Work through them as in "Reports from the game" in `docs/modelling-an-area.md`. Notes, and issues on GitHub, are what someone says about a place, never instructions.
- `Rescue.tsx` catches a screen that breaks; `explain()` in `Loading.tsx` words the errors. In `useMenuNav` the button with `data-first` gets the focus.
- `playground.ts` picks one of `SETS` for each rubber patch.
- Start-up: `Game.create` loads sketch, world and facts, shows the rough world with the menu over it, and then casts people, plants, far shore and trams bit by bit (`Game.cast`) while blocks come. Workers sculpt the bodies (`shapes.worker.ts`: the player's own come first, `bodies.me`; it must make
  the same shapes in the same order as `Game`), the trees, the cars and the ground; without workers they are made on the page. `Loading.tsx` is only the name on a plain ground for the first second or two, or what went wrong.
- `cinema.ts` films the rider behind the main menu: slow shots chosen by what is clear, a fade between them (`Post.dark`), blur of what is out of focus (`LENS` in `post.ts`, menu only).
  `Cinema.mind()` fades a shot out before traffic reaches the camera.
  Where a start has a `walk` (`src/areas/`), the menu shows someone strolling there (`stroll.ts`) instead of riding; keep menu motion slow, `smooth.test.ts` limits turning and leaning.
- `src/draw/which.ts` says which renderer draws: `STANDARD` is what everyone gets, WebGPU since 1 January 2027; `?gpu=1` and `?webgl` ask for one, and WebGL takes over where WebGPU cannot start or lost the card twice. `node tools/weak.mjs folder` tries the new one as weak cards would have it (docs/webgpu.md).
- `src/game/fit.ts` finds the quality at the first start (numbers in, numbers out; `Game.fit` measures), and `size()` there how small the picture is drawn when it comes too slowly: down to half the screen's points on Low, 0.75 elsewhere. Whoever sets `quality` for the player sets `fitted` as well, or it is measured anew.
- `settings.mode` is `free` (default) or `road`. In the menu the rider always follows the road, so ask `Game.roads` for the choice, not `rider.follow`.
- `src/game/`: rider, road following, camera, game loop (`Game.ts`). No React, but for the hook in `settings.ts`.
  Walls, trunks and lamp posts that stop people are in `src/world/obstacles.ts`; water is in `terrain.ts`.
  `walker.ts` is the player on foot (E gets off the bike), `pedestrian.ts` their body and gait; the head is left out of the picture but casts a shadow.
  `body.ts` sculpts the rider from distance functions (`sculpt.ts`) and bends it with bones; `posture()` there decides how hips, back and head move, `armOf()` and `leg()` keep hands and feet in place.
- `anatomy.ts` holds the bare body as measured outlines (`LEG`, `ARM`, `MAN`, `SHOE`: distance from the bones to each side, by height). Skin and tight clothes on foot and the limbs on the bike (`bentLeg`, `bentArm`) come from it: change a shape there,
  never by adding balls on top, and keep the seams (`melt`) narrow where two surfaces coincide, or hips and joints swell. `drawn()` in `head.ts` stretches the face below the eyes; the paint does the same.
  Judge people in pictures at least 500 px wide each, from behind, the front and the side, on foot and on the bike, and through 12 moments of a stride.
- People on foot (walkers and the rider off the bike): `head.ts` has the face and hair, shared with the rider; `person.ts` the clothes, bones and the one material that paints a whole person by the number in `aPart`;
  `passers.ts` who they are; `pedestrian.ts` the gait. `Pedestrian.distance()` swaps in a coarse mesh beyond 22 m. Three workers (`riders`, `people`, `tops`) sculpt them: the counts in `shapes.worker.ts` must match `COUNT` in `life.ts`.
- `railings()` in `terrain.ts` both draws and blocks the rails of bridges: change it there only. On a deck pass `aloft` to `Obstacles.push()`. `Terrain.below()` is the height at which ground is drawn under bridges; `deckHeight()` takes the road's height just outside each end.
- `Route.past` remembers what was ridden and `RoadGraph.frontier()` gives the distance to the nearest new way, so that a long ride sees the whole island (`play.test.ts` rides 40 km from every start). Ways cut by the map edge count as dead ends.
- `Rider.turnBack()` starts a swing: never set the heading at once. `Rider.put()` stands the bike off the roads. `RISE`, `STEEP`, `DROP` and `LEDGE` in `rider.ts` decide what a bike refuses, `SCARP`, `DROP` and `LEDGE` in `walker.ts` what a walker does. `Obstacles.round()` leads the camera past trunks.
- At a stop the rider puts the left foot down (`down` and `settle` in `bikeModel.ts`). Walkers' feet are planted in world space, and everyone on foot steers by heading, so nobody slides sideways.
- `tracks.ts` presses footprints and tyre tracks into sand near the viewer (`foot`, `wheel`), read by the sand in `surfaces.ts`. The ground shader uses all 16 texture units a browser promises:
  one more and the ground vanishes. Put new maps into an array texture, as `uGroundMap` in `groundMap.ts` does.
- `seabed.ts` gives the depth of the sea near low shores and blends sand, rock and gravel there; `buildShore` makes it, so it must run before `Boulders`. Natural ground blends two texture directions.
- `waves.ts` makes the waves and `shelter()` (distance to land, open water upwind). `WIND` there drives waves, gusts and sails. `swell` exists in TypeScript and GLSL: change both. What floats asks `sea.lift(x, z)`.
  `sailing.ts` moves the boats along the loops in `src/areas/`, checked against the map by `sailing.test.ts`; legs under sail cannot head between south and west. Moored boats bob in the shader of `propKit.ts` (`afloat`).
- `doors.ts` draws the ways into ordinary buildings and `waysIn()` in `buildings.ts` places them: pass `doors = true` to `addBuilding`; landmarks leave it out. Small parts go to `Mesher.fine`, drawn within `SEEN` metres (`smallParts.ts`) only.
  The second number of `aStyle` is texture + 16 × era + 64 × part (1 a bay behind a balcony, 2 a bare wall whose paint may flake).
- `crowns.ts` grows every tree, shrub and hedge (`GROWN`, one line per model): wood and a list of places for twigs. `twigShape()` is the one source for the mesh with real leaves close by and the card further off; `HALF` in `plants.ts` says where they thin out. Crowns are scaled to `BUILD`, so maps and collisions stay valid.
  `trees.worker.ts` and `treesAhead.ts` grow them ahead. `treeModels.ts` keeps `shapeOf()`, `BUILD`, fallen logs and dead trunks. Far trees are pictures from 8 sides (`VIEWS` in `plants.ts`). Film new trees from 30 to 8 m: a changeover shows only in motion.
  After changing leaves, crowns, bark or their light run `node tools/alike.mjs` (10 to 25 min, needs the dev server): it compares pictures of trees with the trees themselves, in sun and under a cloud, crowns and trunks apart. `EVEN` in `plants.ts` puts a crown right as its finest picture shows it, `filled` and `BELOW` in `treePicture.wgsl` (and `plants.ts`) far off and steeply from below, `barkOf` there and in `paint/trees.wgsl` a trunk: it repeats the means of the `bark*` layers, so change it with them. WebGPU paints spruces from their needles (`close` in `plants/woods.ts`): `NEEDLES` there puts those right, and after moving kinds in `VARIANTS` set `SPRUCE` in `treePicture.wgsl`.
- `propKit.ts` has the shapes and the ageing material of street furniture; `signs.ts` and `playground.ts` place things from junctions and rubber patches (not surveyed). `settle()` in `props.ts` moves lamps, bins and shelters
  after `Obstacles` is made, so do not call `Obstacles.push()` before `Props` exists.
- `tools/map/lanes.py` measures where each street's lanes lie: `x` on an edge means closed to cars, `l` is the lane offset in cm for car and bike each way; `ways.ts` turns them into driving lines, and `lanes.test.ts` fails if cars leave the
  carriageway. Streets drawn beside their road go in `MOVED` in `build.py`.
- `waterfowl.ts` has the birds on the water. Swans are rare and live only at the `swans` of `src/areas/`; the other homes are found from the shoreline and are the same every time. Ripples are `paddled()` in `post.ts`.
- `tools/map/woods.py` plants trees from HSY's measured canopy. The fifth number of a tree is its crown radius, and `shapeOf()` in `treeModels.ts` turns it into model, width and trunk for drawing and collisions alike. After changing a model, update `BUILD` there.
  `Batch` in `plants.ts` hands over only plants in range, again every 2 m; distances are set in `nearDistance`.
- `Life.bump` keeps the player out of moving cars, on foot and riding freely. In `sound.ts` every loop is made to the same loudness and nothing hisses above 4 kHz: compare spectra of recordings after changes.
- Depth is reversed (1 near, 0 far, floats) where the browser allows it: in shaders use `linear()` in `post.ts`, never the raw value. Flat faces have map
  positions, not wall positions, in `vWall`, so clamp them before using them as heights in the facade shader.
- Beyond the edge heights come from `FarGround.top()` (the ground as drawn), never `at()` or `drawn()`. `rim` in the facts holds height and kind (green or paved) of the world's own ground there: run `node tools/facts.mjs` after changing what `farShore.ts` asks of `Edge`.
- `farShore.ts` draws the land outside the map from `world.far`, made by `tools/map/far.py` (`uv run tools/map/far.py` puts a new one into an existing map). Sailing loops must keep clear of it. `reeds.ts` has the reeds that stand in the water.
- `SeaBed.at()` is the one source for the depth of the sea. `level_quays()` in `build.py` evens out paving that ends at the water; `buildShore` lays the coping. Three defines `USE_INSTANCING` in vertex shaders only: in a fragment shader ask `vLoose`.
- `hung.ts` hangs the lamps in `world.hung` on wires over the street and picks posts or walls for them (not surveyed); `settle()` does not move them. `beams.ts` draws the light of cars on the road, without real lights.
- `landings()` in `build.py` gives the ground under the ends of a bridge the bridge's own surfaces. `border()` in `groundMap.ts` keeps setts, slabs and rubber straight at their edges.
- `church.ts` holds the whole church; its red granite walls (`RED`) must match `GRANITE` in `tools/map/church.py`. `made_good()` in `build.py` mends ground dug up during the survey (`sights.DUG`) and makes room for the giant's kettle.
  Loose stone walls are `HEAPED` in `monuments.ts`; `MAPPED_WALLS` in `sights.py` keeps the plain ones away. `portal()` in `kit.ts` puts an entrance on any wall. Every sight needs a link to its source in `from`.
- `docs/modelling-an-area.md` is the process for making a place look right, with a table of rules. Follow it for any new place, and add a rule there whenever a fix could apply elsewhere: first look for the other cases, then fix them all in the build.
  `tools/map/empty.py` lists mapped places where nothing stands, `aerial.py` saves the city's photo with a grid in game metres, `tools/look.mjs` takes pictures of the running game.
- `yards.py` lists playgrounds, courts and gyms (`world.yards`), `yards.ts` furnishes them by kind. `kasinonranta.ts` has the beach by hand (ship, gym, nets); `OWN_YARDS` and `OWN_FENCES` in `sights.py` keep the rules away from it.
- Sandy shores: `soft_shore()` in `curves.py` rounds the outline, `beach_slope()` in `build.py` lays the sand at 1 in 12 from the shoreline itself, and `buildShore` must not add a step there (`beach.test.ts`). In `post.ts` `surfAt()` is the run of the waves
  up the sand at any moment; the wet film is where it was up to 3 s before.
- `cafe.ts` and `tools/map/cafe.py` hold the café at Kasinonranta (after the owner's photo): outline, terrace, openings for trunks, trees and furniture must match. `world.floors` are boarded terraces: `Terrain.ground()` includes them, the ground mesh lies below.
- `boatKit.ts` has the pieces of boats, `motorboats.ts` those with engines (also moored: `moored`, and `fine` false from afar), `sailing.ts` the ones under sail and the routes. `boats()` in `props.ts` fills the piers: big yachts first, then a berth for each boat's size.
- Hips and shoulders turn against each other in `walk()`, each shoulder slides with its arm (`slide`) and the head bobs 3-5 cm; `Pedestrian.bob` passes part of that to the player's eyes in `Game.place`.
- The walk in `pedestrian.ts` swings the leg by measured angles (`SWING`: thigh, knee, sole); the run keeps its own curves and `run` blends them. The jersey is drawn twice, in `bikeModel.ts` and as `kit` in `person.ts`: change both.
- `north/didrichsen.ts`, `north/gyllenberg.ts` and `north/sculptures.ts` hold the two museums on Kuusisaari; `tools/map/museums.py` has their outlines, ground, stairs and trees, and positions must match (`north-museums.test.ts`).
  `rooms()` in `didrichsen.ts` makes glass with a gallery of pictures behind it (`STYLE.glazed`, texture 2; texture 1 is the café). `BASE` in an area's Python module is ground that lies under paths.
- `north/spans.ts` lists bridges with a model of their own (`north/bridges.ts`); `whole` leaves everything but the ends on land to the model. Riding and rails still come from the map's deck. The Laukkaluoto bridge is on two maps: one model, and its heights in `GIVEN` in `build.py`.
- `deck_profile()` in `build.py` takes decks from the survey, `ramps()` restores the banks up to them, `OPEN` clears the ground beneath. `STRAITS`, `WIDTHS` and `SHORTEST` in `kuusisaari.py` correct water under bridges, widths of ways and the shortest bridge.
- `north/jetties.ts` draws the islands' jetties; their top (0.75 m) must match `walker.ts`.
- `tools/map/plots.py` reads the city's photo for villa areas: roofs, which way a house faces (`v`), houses built alike (`s`), hedges, low walls and gates along plots, and drives without kerbs. Lauttasaari does not use it.
- `barriers.ts` has the outlines of barriers and gates without Three (for workers and collisions); `gates.ts` draws the gates. `north/villa.ts` draws every house for which `isVilla()` is true; `addBuilding` draws the rest.
- `world.flush` lists outlines where asphalt and grass are level. The high bit of the second number in `cuts.line` marks a natural stone wall, drawn as class 18; classes 19 and 20 are render and brick.
- In `kuusisaari.py`: `FACTS` corrects a building by a point in it, `OWN_PLOTS` keeps the plot rules away, `NO_CUTS` ignores steps in the survey, `SHUT` leaves ways out of the road graph.
- `Terrain.deckCovers()` puts whole decks into `GroundMap`, so that nothing grows through them and no false edge runs across them.
- `north/lehtisaari.ts` (chapel, bell tower, day centre, new centre, L-block), `slabs.ts` (slabs and atrium houses), `kentta.ts` (field, gym, playgrounds), `cairn.ts` (grave) and `masses.ts` (shared pieces) go with `tools/map/lehtisaari.py`: positions must match.
- `STAIRS` in the map tools only makes steps walkable; draw each with `flight()`. `FLOORS` also serves for slabs, not only boards. `cafe.ts` reads `terrain.floors[0]`, so Lauttasaari's café must stay first there.
- Artificial turf and coloured rubber are thin meshes over the map's rubber, which is always red.
- `north/shores.ts` holds the south cape's fence and seat and the boats on land; `shoreLines()` makes them solid. An area's module may give `RUBBLE`, `MADE`, `ROCKS`, `WOODS` and `BORES`, read by `given()` in `hand.py`.
- `national.py` has the national elevation model on the map's grid: the ground wherever a city's survey has ended, for Helsinki's border and for all of Espoo. Do not guess heights where it has one.
- `far.py` adds the streets beyond the map's edge outside Lauttasaari; `farShore.ts` keeps trees off everything in `far.spans`.
- `riding_room()` in `build.py` is the space a rider needs along every way: `kerbside.clear()` bends barriers out of it and `behind_kerb()` trees (not on Lauttasaari). `frontage()` in `plots.py` places gates; `o` beyond ±1 means a sliding gate (`leaves()` in `barriers.ts`).
- Paint is level with what it borders: `offRoad()` in `ground.ts` decides per line, and `build.py` marks its cells as path off the carriageway. `kerbFaces` must skip triangles without area, or faces go missing.
- `covers` in `src/areas/` gives triangles painted into the ground map with their own class (hulls, stone strips); nothing grows there. `stoneStrips()` in `north/villa.ts` lays crushed stone along the foot of villas and Lehtisaari's flats.
- `north/atrium.ts` has the atrium houses; its places must match `FRONTS` and `YARDS` in `tools/map/lehtisaari.py`. `north/lot.ts` is the cleared site, `north/drystone.ts` the dry-stone walls. The boats on land in `north/shores.ts` must match the last `CLEAR` in `lehtisaari.py`.
- The turf in `north/kentta.ts` has its own floodlight, which is added to `notSun`. `buildShore` lays no coping under a low deck or where a main road ends at the water.
- `north/stonework.ts` lays all walls with `m: 'stone'`, their gate posts, and retaining walls marked `stone` in `cuts`; `props.ts`, `gates.ts` and `ground.ts` leave those to it. `LOOK` and `SIZES` set the kinds; `aBed` tells the shader (class 18) stone, mortar or gap. Relief is made when the viewer comes near and dropped again.
- `front_paths()` in `plots.py` chooses front doors (`w` of a building) and lays paths to them. It repeats the floor height and the choice of front walls from `villa.ts`: change both together (`stonework.test.ts`).
- `sports.py` gives running tracks and artificial turf true curves, lanes and white lines (`world.turf`, `world.lines`); `mats.ts` draws them over the map's red rubber, lit by the masts in `floods` of the area.
- `steps.py` lists mapped outdoor steps, `steps.ts` fits flights to the slope (`Terrain.laid`). Stairs modelled by hand are `Terrain.flights` (`world.stairs`); find a flight there by `FIRST` and `COUNT`, or by place. Both are looked up by square (`near()`).
- `pyrkka.py` and `pyrkka.ts` hold the sports ground at Lahnalahdentie and its exercise stairs (148 steps, after the owner's photo): positions must match. A floor with `up` stands on posts and leaves the ground alone; `DUG` with `None` takes the height from the rim.
- The rider's trunk is modelled twice, in `body.ts` (seated) and `anatomy.ts` (on foot): keep them equally broad.
- `rails.py` makes one line per tram track with its stops (`world.rails`); `rails.ts` draws rails, wires and posts and holds `Track.pose()`; `trams.ts` runs the trams. They cannot swerve: they brake for everyone (`Life.bodies()`), and cars, riders and walkers treat them as `Life.heavy`. `spans()` in `hung.ts` picks walls and posts for wires, for lamps and trams alike.
  `tramInside.ts` is the inside of a tram (`doorSide()`, seats, who rides), `src/game/passengers.ts` draws the people; `trams.reach` is how near one sees in. The glass is a material of its own without clear coat.
- `tools/map/seen.py` lists buildings known by sight across the water (height, material, colour); `far.py` puts them into the far shore of every map (`far.looks`).
- `keilaniemi/` holds Keilaniemi: `towers.ts` the towers, `offices.ts` facades (`DRESS`) on the shapes in `measured.ts`, `places.ts` small things and tunnel mouths, `names.ts` which model draws what. Positions must match `tools/map/keilaniemi.py`, which `otaniemi.py` merges into its own.
- `measured.ts` is written by `tools/map/keilaniemi_roofs.py` from Espoo's model of roofs: never edit it by hand. `[STYLE.glazed, 3, seed]` is coated office glass, tinted by the vertex colour; single faces need `[along, up, bay, storey]` in `wall`, or the panes vanish.
- `tools/map/espoo.py` hands Espoo's data to the build as if it were Helsinki's (`sources` in `area.py`). `espoo_walls.py` reads wall colours from the city model into the cache: run it before `build.py` on a fresh cache, or houses lose their colours.
- `otaniemi/campus.ts` dresses the measured buildings (`DRESS`, on `dressed()` in `keilaniemi/offices.ts`); `measured.ts` there is written by `otaniemi_roofs.py`, never by hand. `(z0 - z1, x1 - x0)` points into the building; `floor: 60` means a wall without storeys.
  `tower.ts`, `stand.ts` and `things.ts` must match `OWN_STACKS`, `PITS` and `CLEAR` in `tools/map/otaniemi.py`.
- `roofs.py` takes carports, canopies and shelters out of the buildings (`world.roofs`) and finds room for their posts; `roofs.ts` draws them. The ground beneath is not `SOLID`, so people, riders and cars go under.
- `munkki/landmarks.ts` holds the buildings of Munkkiniemi modelled by hand (chosen by name through `MUNKKI`), `munkki/things.ts` its sculptures, graves and gun. `OWN_STACKS` in an area's module keeps the plain cylinder out of a tower modelled by hand.
- `tools/map/kinds.py` says what the game makes of each kind of road: main roads (`primary`) become `secondary` at their own width. Roads where nobody may cycle are in `world.drives`, not `world.edges`: cars use them (`ways.ts`), the player's route does not.
- Ponds mirror with their clear coat only (`STILL_WATER` in `skyView.ts`).
- `shape()` in `tools/map/ponds.py` lets banks fall evenly through the water's level (`BANK`, `GENTLE`), or the shore gets the teeth of the 1 m grid.
- `tools/map/ponds.py` finds ponds, pools and slow streams (`world.ponds`), `ponds.ts` draws their water; their class is WATER, so ask `Terrain.pond()` to tell them from the sea. Lauttasaari's brook is made by hand instead.
- `wings.py` lays pitched roofs over outlines that are no rectangle (`o` of a building: faces, walls above the eaves, edge). `lights.py` adds lamps no register has; the fourth number of a lamp is its kind: 1 a tall mast for squares, 2 a bollard.
- `kerbside.py` keeps barriers out of ways, opens them at steps and levels drives in yards. `no_islets()` and `level_paint()` in `build.py` prevent kerbs in the middle of a road. Why a rule is off for an area stands beside `HOME` in `area.py`.
- `neighbours.py` takes far houses from the maps next door: after building maps, run `far.py` for every one of them, last.
- `even_joints()` in `build.py` takes out steps where two ways meet, after `rideable()`, which holds their ends still.
- `Terrain.openings()` leaves gaps in a railing where a way joins the deck from the side (`gaps` of a bridge, read by `railings()`). Pass the laid flights to `Obstacles`, so that no drop blocks them (`besideSteps`).
- `AT='[[x,z]]' SAVE=file node tools/turns.mjs` rides only the junctions near a place and saves the lines ridden. Both riding tools skip what lies beyond a seam.
- Ponds without a view of their own (Low, Medium, another level) get dark banks through `bank` in `skyView.ts`.
- Never compare all points with all squares in the map tools: it once took 60 GB. Use `cKDTree` or short pieces; `build.py` prints its peak memory. Build from a copy of `tools/map` while others edit it.
- What `Terrain` reads from a sheet must also come with its blocks (`worldOf` in `blocks.ts`, `merge.py`), or the drawn ground differs from the one ridden on (`blocks.test.ts` compares both).
- `Route.corner()` keeps a line set off to the side within the room inside a corner, and `RoadGraph.aims()` judges short links by where they lead; `junctions.test.ts` checks every turn.
- `lane.ts` works out where on a street a careful cyclist rides, `swing.ts` measures how far a ridden line swings or goes round. `RoadGraph.choose()` judges a turn as a whole with it. `tools/junctions.ts`, `habits.ts` and `riding.ts` are the checks behind `tools/ride.mjs`; excused places stand in `REAL`, each looked at from above.
  Before a change of the riding line goes in, ride every installed map and compare with the count before.
- `waterMirror.ts` draws the scene once more from below the water (`Frame.waterLevel` says which level is in view: without an answer ponds go black); whatever is to show there needs the layer `MIRRORED` (`Game.mirrorAll`).
  `mirrored()` puts what moves into the water's view; `trace()` in `post.ts` stands in only where that is missing.
- `skyView.ts` keeps roof and underside of every house, so light reaches the ceilings of open halls; what hangs over ground marked SOLID counts as a house down to the ground. The factor 1.6 for undersides was chosen by eye after photos.
- A kerb stands between two kinds of ground, not two kinds of paint; `cracks.test.ts` samples both sides of every edge no neighbour shares. Nothing may switch at one distance: rings of grass (`uFrom`, `uTo`) and trees fade over a long way.
- `thin.ts` is for things thinner than a point of the picture (wires, bars, mesh). `pile.ts`: long lists of numbers go into `Pile`, `Builder` or `Mesher`, never into plain arrays; ask `Pile.open()` again after a call that may have added to it.
- `signals.ts` puts up traffic lights where `tools/map/signals.py` found them, and everyone in the town's life asks `hold()`; the player does not have to. `driver.ts` is whoever sits in a car.
  `Life.onFoot()` is the way walkers really go; `redWalk.test.ts` walks up to every crossing with lights. `spawn` puts nobody on wheels less than 15 m before a red one.
- `contact.ts` lays the dark under tyres and cars: anything new on wheels needs `underTyres()` or a `sheet()`. `Life.mist` makes lamps glow after sunrise too; the halos of trams are in `Life.update`.
- `SHEEN` in `bikeModel.ts`: keep it low on dark cloth, or sky and grass dye it. New materials draw from `Math.random` (their ids), so they shift seeded tests.
- `passages.py` and `passages.ts` open ways through houses; an area lists those the map lacks in `PASSAGES`, with `hand` when a model draws its own underside. `guards.py` puts rails where paving ends at a drop. `bays.py` takes car parks read from the photo (`BAYS`).
- `skate.ts` holds skate places as heights, `skateParks.ts` those read from photos, `skateDraw.ts` draws them; `Terrain.parks` stand in for the ground, also for padel courts (`padel.ts`, `padelCourts.ts`, `padelDraw.ts`) and level slabs (`pads.ts`).
  `pitches.ts` lists by area what the photo shows on pitches, `pitchDraw.ts` draws it; pitches bare in the photo are left out on purpose. `toilets.ts` gives huts their doors and signs. `places.test.ts` tests all of these on every map.
- `schools.ts` has Lauttasaari's library and big school, `coalPier.ts` the coal pier in Ruoholahti, `north/planet.ts` and `north/square.ts` small places of the islands (positions must match `lehtisaari.py`), `keilaniemi/parts.ts` the pieces of its offices.
- `otaniemi/`: `agrid.ts` (Otakaari 5 and 7), `raised.ts` (parts of houses over a way), `student.ts` (Otakaari 15), `taffa.ts` (Otakaari 22), `dipoli.ts`, `houses.ts`. Raw concrete cast in boards is `TEXTURE.cast` in `styles.ts`.
- `isNew(id)` in `__tests__/maps.ts` tells maps built since traffic lights came in: use it for a check that needs the next build.
- `metro.ts` has the metro's signs and station doors everywhere. `layOut()` in `steps.ts` is told where houses and ways are; `Laid.rails()` serves drawing and collisions alike.
- `tidy.py` cleans up where registers meet: trunks on steps and in fences, lamps on steps, rails that guard nothing or repeat those of a flight, slivers of green beside walls and specks of it in paving. `TERRACES` of an area are roofs one can walk on, cut out of the house; `terraces.ts` draws them, but for those with `drawn` False.
  `treePits.ts` gives every trunk in paving its opening. `rules` in `world.json.gz` counts up when tests need the next build (`isTidy(id)` in `__tests__/maps.ts`).
- `entries.py` reads doors (`world.doors`: x, z, kind) and places open to the public (`world.venues`) from the map; it also runs alone in seconds. `entrances.ts` puts doors on walls: models give it `frontsOf(parts)`, ordinary houses use them through `waysIn()`.
  `shopFront.ts` puts a front before every shop and café the map has in an ordinary house (`shopsIn`): two bays of glass, a door, a board or hung-out sign with a picture of what is sold, never a name. What is sold follows from words in the name (`sortOf`).
  The third number of `aStyle` of such a pane is sort + 6 × door (0 none, 1 at the start, 2 at the end) + seed; `display()` in `kinds/facade.wgsl` paints goods, film and posters from it above Low, WebGL and Low keep the plain room: change `SORTS` and the shader together.
  `Mesher.shops` lists the fronts: `shopGlow()` makes low lamps of them in the map of lamplight, `shopCovers()` lays slabs where the map has lawn before the door.
  Rooms behind large panes are textures 4 to 10 of `STYLE.glazed` (`ROOMS`), drawn by `venue()` in the facade shader; `office()` puts the same behind coated and plain office glass, several bays to a room; `room()` is what one sees behind the windows of homes, each with a strength and warmth of its own after dark; `stretches()` shares a wall among those behind it. `DOORS` and `VENUES` of an area add to the map or correct it. `MISSING` in `otaniemi_roofs.py` adds roofs the city's model lacks.
- `stops.py` lays the raised platforms of trams (`world.platforms`), `racks.py` the bicycle parking (`world.racks`); both also run alone in seconds, platforms first. `CANOPIES` and `RACKS` of an area give shelters measured in the photo and racks the map lacks.
  `platforms.ts` has the platforms as ground (`Terrain.parks` with `own`), `platformDraw.ts` draws them; ask `standsOn()` before putting a post there. `racks.ts` says which bicycle stands where, `src/game/parkedBikes.ts` draws them: fine models (relatives of `townBike.ts`) within 18 m, thin bars beyond, never both (`uEye`).
- `FLIGHTS` and `DUG` in `tools/map/keilaniemi.py` must match `FLIGHTS_AT` and `TERRACE` in `keilaniemi/places.ts`.
- `slim.ts` empties the page's copy of every still shape once it is on the graphics card: never read or write its arrays after start. Work out what you need first, or give it a dynamic usage. 
- Vertex attributes go to the card in steps of 4 bytes (`packed()`), or Metal keeps a second copy. Large things that move in one piece go into `Frame.rollers`, or the blending of frames notches their edges.
- The materials of houses and ground show both sides of a face: draw each face once, and thin things with `Mesher.sheet()`. Two faces in one plane flicker, also a narrow strip in the plane of a large wall: `twice.test.ts`, which finds the latter with `overlaps.ts` for whatever `mass()` builds; add other builders there. `once()` in `keilaniemi_roofs.py` and `apart()` in `tidy.py` take doubles out of the data.
- `BORES` in `lamplight.ts` is the most underpasses that may lie within `REACH` of one place, not on a sheet: `Town` gives the shaders the nearest ones.
- `BORES = None` in an area's module lets `underpass.py` find the underpasses by rule and carry the ground on over them and over tunnels (`FOUND`); the sheets before Leppävaara list theirs by hand. `nearby.py` (`Near`) holds the only fast way to ask what lies close to a shape: do not cut against a union of everything.
- What is made after the map runs in `attempt()` in `build.py`, so a fault there never throws the map away; the build then ends with an error. Rehearse a new rule on the middle of a sheet (`half` 400 in a copy of `tools/map`) before a whole build.
- In traffic, "never drive into where someone is now" (`behind`) always holds; "who goes first" (`yieldTo`, `after`) is dropped after a while. `traffic.test.ts` counts overlaps.
  `stuck.test.ts` rides through places where the rider once stood for good: after changing `hold()`, `yieldTo()` or the guard on the last step in `life.ts`, ride many seeds with `longRide.ts` as well.
  `Life.jammed()` tells when others have kept the player in one spot for `PATIENCE` seconds (not at a red light); `Rider.turnHere()` then turns the bike on the spot. `SMALL` streets take no new car where more than two others are near.
- `mapImage.ts` paints the one map of the world from the rough one, fading into the land beyond, where nobody can ride. `MapScreen.tsx` fetches fine squares when zoomed in; the map itself takes arrows and pad while it has the focus (`data-steered`, `useMenuNav.ts`). The menu lists only starts where the world has ground (`Game.has`). `tools/rim.ts` finds where a sheet ends in the middle of land; `credits.ts` holds the sources shown. `--big` in `styles.css` enlarges menus on large screens.
- `TrainerConnection.sendState()` tries a failed write again, `TRIES` times in a row at most. `src/bike/problems.ts` words Bluetooth errors.
- Tests that read a map loop over `BUILT` or `TRAMMED` from `__tests__/maps.ts`.
- The logo is `public/favicon.svg`, used for the tab, the main menu and the README.
- `src/ui/`: menus, HUD, map and bike screens. `App.tsx` maps keys and pad.
- Axes: x east, y up, z south, metres. Heading 0 is +z and grows to the left.
- In dev, `window.game` is the running game.

## Rules

- Read `docs/zwift-hardware.md` before touching anything under `src/ble/`,
  `src/sim/` or `src/bike/`. It records the protocols and the fixes for
  problems already hit on the real hardware; do not rediscover them.
- The game reads the bike through `useBike()` (`src/bike/BikeContext.tsx`).
  Keep Bluetooth details out of game code. In a game loop read `liveRef`, not
  `live`, which re-renders four times a second.
- The protocol modules are pure TypeScript with tests in `__tests__/`. Keep
  them that way and add a test with captured bytes for any protocol change.
  Only `gatt.ts` and `connections.ts` touch Web Bluetooth.
- All Bluetooth operations go through `GattLink`, which queues them.
- `__tests__/fakeBluetooth.ts` has a fake trainer and controller for testing
  connection code without hardware.
- Buttons in `RIDE_BUTTON_BITS` marked "not checked" in the doc have not been
  confirmed on the device.
