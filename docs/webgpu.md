# The switch to WebGPU

Decided by the owner on 30 December 2026: the whole game goes over to WebGPU once the heights of Espoo are right, and the graphics shall not be locked to Three.js. Until then no new shaders for WebGL beyond repairs.

## Direction

- A renderer of our own on WebGPU, with shaders in WGSL: `src/gpu/`. It decides about passes, light, memory and what is drawn, so nothing has to wait for a library.
- Three.js stays at most as a box of tools without drawing: vectors, matrices, curves and lists of corners (`three.core`), because all that builds houses, trees and people makes such shapes. Nothing outside `src/gpu/` may know how a thing is drawn: it hands over shapes, materials by name and places.
- The world, roads, riding, bike, sound and menus do not change.

## For all machines

The owner, 30 December 2026: not only for the owner's own graphics card; the game must be playable on all machines. This goes before anything the design below says about limits.

- **The floor is what WebGPU guarantees everywhere**: the default limits of the standard (8 storage buffers a stage, 128 MB a binding, 256 MB a buffer, 32 bytes a sample of colour targets, 16 textures a stage, 4 bind groups) and no optional feature. The whole game, every place and every thing in it, works with that. Numbers of the owner's Mac are never a requirement.
- **More is used where it is offered**: larger buffers, a G-buffer of 40 bytes, timestamps, subgroups. Each such use has a way without it, chosen once at start in `src/gpu/core/device.ts`, nowhere else.
- **`?gpu=1&floor`** starts with the bare floor on any machine. Every part is looked at and tested in both ways before it counts as done: otherwise the floor breaks unseen.
- Cards lack things one by one, too: `&without=float32-filterable,maxBufferSize` leaves out single features and keeps single limits at the least the standard allows. `node tools/weak.mjs folder` starts the game once for each, on the whole floor, with 300 MB for shapes and with a processor six times slower, goes through all four qualities (a picture, a ride, a jump) and compares with the full card. Run it after changing what `device.ts` asks for.
- **Older cards play with WebGL 2**, so WebGL is not taken out. WebGPU's compatibility level (`featureLevel: 'compatibility'`) was tried on 31 December 2026 (`&floor&without=core-features-and-limits`): the game does not start on it. It allows no storage buffer in the vertex stage, and every kind of surface, the grass, the shadows and the ground map read their corners from such buffers.
  Smaller things it refuses: `textureLoad` on depth (8 passes), more than 4 colour targets, `dpdxFine`, `@interpolate(flat)` without `either`, an sRGB view of the canvas, a sky wider than 4096, 256 calls a workgroup, storage in `rg32float`, single layers of an array as a view. Chrome offers the level on Android so far; look again when it comes to Windows (Direct3D 11).
- **The quality chooses itself** at the first start, never asking: `src/game/fit.ts` guesses from memory, processor and the card's name, then times real pictures behind the menu, quality by quality, until the best one that keeps 30 a second is found. A poorer quality that is hardly faster is not taken: then it is not the card that is slow. `Settings.fitted` says that it is found or that the player has chosen; from then on nothing is measured. A card lost while a quality is tried gets the one below. Who played before keeps their quality. If the new graphics fail to start, the game starts again with WebGL by itself (`Again` in `Game.ts`; `src/draw/which.ts` chooses the renderer). Memory is a budget per setting: blocks further off are let go before it is used up.
- Low must look like the same place with less of everything, not like another game.

## Order

1. Begun in the evening of 30 December 2026, before the last heights of Espoo were right: the owner put it first.
2. A trial: one block with ground, grass, trees, houses, sky and sun shadows, beside the same view of today. Measured: looks, processor and graphics card per frame. It shows how the parts fit; the decision to switch stands.
3. Part by part behind a switch in the address, each compared with pictures of today from the same places, until nothing is missing.
4. WebGPU is the standard since 1 January 2027 (`STANDARD` in `src/draw/which.ts`, one line), though the card's hangs ("The card hangs") are not explained: the owner found it good on another machine, the old renderer was hit here as well, and the ride goes on by itself. WebGL and its shaders stay for whoever has no full WebGPU, and get no new looks.
5. Then the pass on looks: "Maximum", denser woods and towns, better reflected light.

## State

**30 December 2026, first picture.** `?gpu=1` draws every shape of the world in plain light, with the world loading and the ride as ever: right places and depth (reversed, without end), instances, bones, trees with their leaves and pictures, the rough world giving way to blocks. No shadows, surfaces, windows, clouds or blending of frames yet. Not drawn at all: grass, thin wires and nets, contact shade, light cones and halos. The sea is a flat mirror of a plain sky.

- Measured beside WebGL at six places (`tools/both.mjs`), at 1500 × 855 on the owner's Mac, Ultra. Times are of a busy machine, on this one machine only.

**30 December 2026, clusters.** Shapes are cut into clusters of up to 128 triangles in workers (`cluster.ts`, `pack.worker.ts`) and lie in heaps (`core/heap.ts`). The card chooses what is in view (`choose.ts`, `passes/choose.wgsl`), and all is drawn by some 20 to 60 indirect draws.

- **Lists or instances**, measured in turn in one page, ten rounds at each of four places, nothing else running: drawing each cluster as an instance took 10.1 / 12.6 / 17.1 / 14.6 ms, writing lists of corners first 8.1 / 9.1 / 11.1 / 9.7 ms with the writing. So lists are written (`passes/lists.wgsl`). They take 100 to 260 MB; batches for which one binding has no room left (128 MB on the floor) are drawn as instances. `game.drawing.lists = false` shows the other way.
- **Heaps**: a draw binds one, so there may be any number of them, also with 128 MB a binding. The budget (`BUDGET` in `index.ts`) goes by quality; `?budget=200` sets another. From 95 % on `Stream.tight` lets go of the blocks furthest off and behind, and asks for them again below 80 %; the rough world stands in for them. What the rider needs (`KEEP`, and the route `AHEAD`) stays even beyond the budget, with one warning. There is no coarser version of a block to draw instead yet. Tried with 200 MB on the floor, jumping between Lauttasaari and Tapiola: 181 to 190 MB, no holes, no growth. All within reach at the densest places of the world takes 520 MB on Low, 720 on Medium, 850 on High and 880 on Ultra, so the budgets are 700, 800, 1000 and 1600: on Low there is room for another 100, which the shapes of all people take where the game has come down from a finer quality. The first guess for Low, 300, held 7 to 9 blocks of 45 there: people and other things that belong to no block take 170 MB, and 270 once the game has fitted itself down from a finer quality, for the shapes of all people stay. What stood then was all within 200 m and 400 m straight ahead; the rest was the rough world.
  What fills it on Low, MB at the densest place (Otaniemi, 45 blocks): ground 165, facades 85, props 63, people 98, leaves 21, rough world 24, all else some 60. A block takes 2 to 12, one 31. To make it lighter one would start with people (11 words a corner, where 8 would do) and facades (six of their words say where on the wall a corner lies).
- **The page's thread**: `game.drawing.pieces` names the pieces of the last frame. Our own part of it (without the game's), on Ultra, two runs without tests beside them: riding, median 4 to 4.6 ms, 95 of 100 frames below 7, worst 7.7 to 9.9; after a jump, while 50 to 100 blocks come, median 5.4 to 6.6, 95 of 100 below 10, worst 9.5 to 14, and once 32, of which 20 were the map of lamps. Before that median 9 to 11 and worst 14 to 21. So the bar of 8 ms holds for nearly all frames, not for the worst after a jump: most of those is walking through the scene (`Adapter.look`). The game's own part is larger then: 27 to 49 ms in 95 of 100 frames, for it builds blocks as fast as `BUDGET` lets it while they are missing.
  What stands still is taken as it is (`Known.item`): a glance at its place finds what has moved, and about once a second all is looked at in full, 500 things a frame at most. They go in turns (`turn`), each frame beginning where the one before ended: at first every frame began at the front, and what came last in the walk was never looked at again, so that windows stayed in daylight at night. Windows are checked by their own light at every glance (`relit`).

**30 December 2026, light and sun shadows.** The light pass uses Three's formulas (`lib/light.wgsl`; the table behind them is worked out in `gloss.ts` and tested against Three's), with the painted sky as light from above and as mirror. Three rings of sun shadow as in WebGL (`rings.ts`, `lib/sun.wgsl`), soft by distance, also on glass.

- A ring is one more view: the numbers of `Frame` with another `view` and other `sides`, its own `Chooser`, the lists of the main view shared. The near ring is drawn every frame, the others every 2nd and 4th. Width of the maps by quality: 1024, 2048, 3072, 4096.
- Beside WebGL at the same six places, by day and in the evening: mean brightness within 2 %; fields (of 48) off by more than 8 %: 2, 0, 2, 31, 1, 0. The 31 are the flat sea. Walls in shade and kerbs still differ, for there is no light thrown back by the ground and no measured sky view.
- With `floor` looked at for two places only.
- The published build runs from a subfolder, packing worker included.
- Not there yet: coarser blocks. The formulas are compared with Three's number by number in `__tests__/light.test.ts`: one page draws 66 surfaces (dull, metal, varnish, cloth, leaf, blade, petal, by six roughnesses) with Three's own material and works them out with `lit()`, for 28 slants and 5 directions of light, by sun, sky and lamp apart. All agree within 0.7 %; the test allows 1 %. `SAY=1` with `--silent=false --disable-console-intercept` prints the worst of each. It found two faults on its first day: under the helmet's lamp rough metal gave back 62 % too little, and cloth kept too much gloss in the sun. Whoever changes a look on purpose changes the test's row for it in the same step. It leaves out what Three has no formula for: light through leaves, skin and hair, houses round about (`open`), what mirrors the picture before, plates and panes.

**30 December 2026, sky view and thrown light.** What `skyView.ts` and `bounce.ts` do in WebGL: change both together.

- `maps/open.ts` draws tops, undersides and walls of what stands round the viewer from the heaps and works out how much sky each place sees, at six heights, every 4 m. `maps/flow.ts` follows 40 rays from each point of a block round the viewer and keeps the light thrown back in one 3D texture; a quarter of a level a frame, everything at once after a jump. It is off on Low.
- `lib/lights.wgsl` reads both (`aroundAt`). With the map of street lamps and the picture of the frame before (`lib/past.wgsl`, for smooth panes and varnish) the light pass binds all 16 textures every machine has, and the lights alone 10: whoever lights a thing in its own shader has 6 left, and the next map has to go into an array.
- What is SEEN below the horizon is not the light the ground throws up: surfaces take `open.ground`, never the sky's picture.
- Beside WebGL at five places (street, wood and rock, birches, street in the evening, houses and boats) mean brightness is within 2 %, and no field (of 48) is off by more than 8 %.

**30 December 2026, lamps and the view from below the water.**

- `lib/lamps.wgsl` has street lamps (from the map of `maps/lamps.ts`), lamps in underpasses and the one on the helmet, after `lamplight.ts` and Three's spot light. The helmet's beam runs out with the fourth power towards its rim, in both renderers (`post.ts` changes Three's line for it): with a plain edge the road by the front wheel showed half a disc as if cut out. None of them counts as sunlight in the alpha of `lit`. Thrown light takes street lamps in as well.
- `Look` and `Frame` are declared once each; `shaders.test.ts` compares their sizes with `LOOK` and `FRAME`. A second declaration had once fallen behind, and all lists of corners were garbage.
- Beside WebGL, with `&floor`, at eight places by day (glass fronts and the beach among them): mean brightness within 0.3 %, no field off by more than 2 %. At night, on the owner's Mac without `&floor`, a street at 21.6 and 0.6 h, a crossing, an underpass and the beach: within 1.1 %, no field off by more than 5 %.
- What the player wears on foot is missing from the mirror.

**30 December 2026, open questions of sky and picture.**

- Gathered frames: `steady` gives nearly the same colours as WebGL (means within 0.3 % in all scenes, within 0.03 % until the rider was blended by `motion` there), but its alpha (how many frames a point has gathered) differs by more than a tenth at 2 to 29 % of the points of the test scene, 1 to 9 % before that. Part of it is the rider, on purpose; the rest is not explained. Nothing of it was seen in pictures.
- The sky is painted 6144 points wide on High and Ultra, 4608 on Medium and 3072 on Low (`lean.ts`).

**30 December 2026, people, cars and things.** Compared point by point with WebGL (`tools/kinds.mjs`: colour, direction, roughness, light of its own).

- No deviation: every part of a person, far figures, birds, car paint, trams, platforms of trams, turf and rubber, signs, the rough land and its houses. Props match but for grain in the roughness of zinc and paint.
- Skate places had the sides of their slabs turned inwards, so WebGL lit them from the wrong side. Mended in `skateDraw.ts` for both; `outward.test.ts` checks closed shapes.
- `tools/kinds.mjs` cannot compare panes: WebGL draws them there as solid, here they come in a later stage. Judge them in lit pictures.
- Lit pictures beside WebGL with `&floor` (people from the front, behind and the side, on foot and on the bike; cars by day and in the evening; a tram; a bus shelter): mean brightness within 0.4 % for people, within 2 % for the rest, no field (of 48) off by more than 4 %.
- Motion: cars, birds and far figures give exactly the way they went; of people and riders the trunk does, and limbs add their own.
- At night (cars with their lamps on, coming and going; signals; signs), by a bus shelter, a tram, parked bicycles, a bridge and the far shore: within 0.3 %, no field off by more than 2.5 %.
- Panes are dimmed by small shadows in `haze.wgsl`, together with what lies behind them, as in WebGL: by the share of cover in alpha, the dimming of the ground behind is taken back and done again for both.
- Directions have length 1 at each corner before they are spread over a face, or stretched things lean to their wide side.

**31 December 2026, what comes and goes, and the page's memory.**

- **Weighing**: `node tools/weigh.mjs` is the one way, for the page and for the card: at a fixed quality, in a browser of its own (in one that has weighed another, the old page still counts, 400 to 1,000 MB of it), 100 s of riding from the first start, then 20 jumps between six dense places; six collections of garbage 0.7 s apart, of which the least counts. The page's number is `usedSize` + `backingStorageSize`. On 31 December 2026, in MB, page and card (of the card, shapes) after the ride → after the jumps, with the blocks that stood:
  Ultra 539 and 2,141 (440), 55 blocks → 827 and 2,793 (622), 89; High 545 and 2,071 (464), 60 → 829 and 2,587 (623), 89; Medium 495 and 1,425 (381), 41 → 765 and 1,639 (560), 66; Low 459 and 1,127 (290), 29 → 885 and 1,242 (426), 44: one run each, on f68ff6a. Two runs on Ultra differed by 11 on the page and 35 on the card. Before the pictures went by quality, Medium had 2,572 and Low 2,135 on the card after the jumps.
- **How large pictures are goes by quality** (`src/gpu/lean.ts`, `go.lean`), since Low and Medium run on machines where the card shares 8 GB with everything else. Without their finest copy there: painted surfaces, relief and lumps, leaves close by, sheets of signs, and which way the leaves of far trees face. Lists of corners get 64 MB on Low and 128 on Medium (what does not fit is drawn a cluster an instance: the same picture, slower), heaps are as small as that too, so that the last one leaves less empty. On High and Ultra the first two have 256 MB and each later one is an eighth of what there is, no less than 64 MB, for a third whole one was once opened for 4 MB (`Heap.take`; `ALL=1 node tools/weigh.mjs` tells how full each is). High and Ultra are untouched otherwise: with clock, wind and shift of the frames held, old and new differ as little as two runs of the old. `&full` gives every quality the large ones, to compare.
  The colours of far trees must stay whole (120 MB): half as fine, crowns turn into blobs on Low, where pictures begin some 17 m off. By day and at 21.6 h at six places, and in five views of the sky, nothing else was to be seen at 1:1 in 1920 × 1080; needles a few metres off are a touch softer.
  Pictures shrink only once a quality has held for 10 s, for the game tries several at its first start; larger ones are made at once. A picture that others hold is given back in the next frame (`go.drop`); a kind reads its size from `textureNumLevels` or a constant, never from what it happens to be. A canvas or list that may shrink says in `userData.again` how to paint it anew. After Low → High → Low → Medium → High everything is back and nothing has grown.
  The map of tracks (67 MB) is made with the first track, on every quality. 10 s after coming down to Low half the people go, and their shapes with them (`Game.thin`).
- What is made in one function shares one scope: a small function kept for later held all shapes of trees on the page, 20 MB. Empty such lists by hand, and look with a heap snapshot after every new `again`.
- Why numbers differed before. One collection leaves up to 100 MB of lists on their way to a worker or the card. 672 and 565 MB (Ultra, Low) were weighed on the code of the evening before, 560 and 480 after the tables that only WebGL reads were left out: a real fall, not a rise. Menu or ride makes no difference.
- After jumps more is really held, not garbage: 1,094 to 1,190 MB on High after 6, 12 and 20 jumps, against 600 at the start, for 137 to 151 blocks stood instead of 72, about 6 MB each. Up to 60 blocks beyond reach were kept for whoever turns round (`SPREAD` in `town.ts`); then 30 on High and Ultra, 20 on Medium, 10 on Low, and now none: whatever stays is drawn as well. A finished block also lets go of the points of its rock (`Terrain.forget`).
- **Pictures weigh more than shapes**: every block painted its street signs on a sheet of 2048 × 2048 of its own, 22 MB on the card and 16 on the page, mostly empty: 0.9 GB on Low and 1.7 on High. A sheet is now as large as its names and pictures need (`layout` in `signs.ts`). Pictures on the card: High 2,991 → 1,483 MB. The largest that are left: sky 134 and the next one 101, painted surfaces 258, far trees 240, tracks 67, sun shadows 50 to 200, and as buffers the lists of corners 180 to 530. Before a picture is made for each block, work out what it weighs times a hundred.
- A block is packed before it is shown (`ahead` and `note` in `adapter.ts`, 1.5 ms a frame): `Town.compiled` waits for it, as it does for shaders in WebGL. The gate says for each block which viewers can see it at all (`seers`), and its parts are tested for those only.
- Once a shape is on the card, `Shapes` calls `onUploadCallback` of its lists, as WebGL does, and `Pictures.of` a picture's `onUpdate`: so whatever asks to be freed (`slim.ts`) is freed here as well. Nobody else calls them, for there is no WebGL.
- People, riders, birds, cars and the pictures of the lines on cars leave the page once they are on the card: `sendingBodies()` in `slim.ts` sends skinned shapes as plain ones. What the workers made ahead is used by one game only and made anew for the next (`takeShapes`, `dropCars`, `dropBirds`).
- `ready()` in `sculpt.ts` finds a shape made ahead by its box, its cells and what eight points of its field say. By box and order alone a man could get the head of a woman when the order changed.
- Shapes made by `likewise()` share one copy on the card (`originOf()` in `shared.ts`). Never dispose the first while a relative is still drawn.
- On Low half as many people walk and cycle (`FEW` in `passers.ts`), and only those are made. When the quality is raised, `Game.more()` makes the rest.
- A lost card is told once, also to those who begin to listen later (`onLost`): one was lost while the game was starting, and the page waited for ever. The game then starts once more in the same page and goes on with the ride at the same place and hour (`leave`, `goOn`), since loading the page again would cut off the trainer. After a second loss WebGL draws (`which.ts`). If both came within two minutes, Chrome refuses the page any graphics, WebGL too, until the first is two minutes old (`kBlockedDomainExpirationPeriod` in Chromium): the game says so in one sentence, asks every 5 s and goes on by itself (`rest` in `App.tsx`); only after four minutes does it ask for the browser's own reload button. A ride still on its way into the new game is handed on as it came (`Game.owed`). Seen with a graphics process crashed on purpose (`Browser.crashGpuProcess`), twice within seconds and twice minutes apart.
- Every loop in a shader ends after a fixed number of rounds, whatever the numbers it is given say (`shaders.test.ts` reads them all), and no list the card writes grows past its part (`Slot.room` in `choose.wgsl`): a card that never comes back takes the whole screen with it.
- Whatever hangs a listener on a shape or picture that several games share must take it off in `dispose()`: `Shapes` did not, and a lost game stayed whole in memory (480 MB). To check: a `WeakRef` to the game, `game.lost()`, and a look once the second one stands.
- `alone` (`core/alone.ts`): with no WebGL beside it, `Maps` leaves out what only WebGL reads, and the page's numbers go once they are on the card. With `?gpu=1&webgl` both stay.
- `metal` of glass means how much of a pane is glass; such points carry the model `GLAZED`, so that lamps and thrown light do not take their colour for that of metal. All other metal gets lamps and thrown light on its full colour, as in Three 0.188.

## How to add a part

`src/gpu/index.ts` holds the renderer together and need not be touched. Two lists do: `kinds/table.ts` for how surfaces look, `parts.ts` for everything else. Whatever is built must run with `?gpu=1&floor` as well: at most 8 storage buffers and 16 textures a stage, 4 groups, no optional feature without another way.

### A kind: how one sort of surface looks

A file `src/gpu/kinds/<name>.wgsl` that includes `lib/kind.wgsl`, declares its own pictures in group 2 and has one function; `kinds/plain.wgsl` is the example.

```wgsl
#include "lib/kind.wgsl"
@group(2) @binding(0) var colours: texture_2d_array<f32>;
fn surface(p: Point) -> Surface { var s = plainSurface(p); s.rough = 0.8; return s; }
```

- `Point` (what it gets) and `Surface` (what it answers) stand in `lib/surface.wgsl`, each field with a word on it. `plainSurface(p)` fills in what the material says. Colours are linear, places and normals the world's, the normal faces the viewer.
- `p.more` and `p.own` are `aWall` and `aStyle` (as style, second number, seed) where the corners have them, or `aBed` and, in `own.x`, the class of the ground.
- `looks[p.look]` is the row: `matter`, `glow`, `layer`, `marks` (`FLAG` of the kind), `own` (its 16 numbers). `frame` is `Frame` in `lib/world.wgsl`: time, sun, size of the picture and so on.
- Read all pictures first, before any `if` and `discard`, or give `textureSampleGrad` derivatives taken at the top (of `p.way`, which is exact near the eye; `p.place` is coarse far from the middle of the world).
- Give no light: `shade` is what its own relief leaves of the sun (`gLit`), `open` what its hollows leave of the sky (`gOpen`), `model` how light meets it. `lib/light.wgsl` does the rest, once, for the light pass and for glass.
- Its line in `DRAWN` (`kinds/table.ts`) names the file, what group 2 holds (`reads`) and what to put there (`bind(item, go)`; null until it is ready, then plain draws it). Meshes with the same group go into the same draw.
- Functions may be put in place of empty ones by `#unless`: `shaped()` bends a corner before its thing is placed (wheels, wings, doors), `moved()` shifts it afterwards (wind), `laid()` hands something on to `surface()`, `holes()` cuts out points (nought is a hole in the shade even where the material is not cut out), `clear_()` and `thin_()` light what is seen through by themselves. A kind with `shaped`, `moved` or holes says `shade: 'holes'` or `'solid'` in its line, so that its shadow does the same; for all others `plain.wgsl` casts it.
- **Lists of corners** (`aStuff`, `aPart`, …): name them in `MINE` (`cluster.ts`: kept whole, as halves or as bytes) and in `READS` (`adapter.ts`), at most five a kind. `mine(c, j, k)` is the k-th number of the kind's j-th list, `mineHalf(c, j)` a list of halves; both reach corners only, so `laid()` has to hand on what `surface()` needs.
- **One value a piece** (what differs between cars of one mesh): `PIECES` in `adapter.ts`, read by `piece(c, j, was)`, up to four rows of four.
- **Numbers the game changes** (`live` of a row): `LIVE` in `adapter.ts` says where in `own` they go. A person's 13 colours are rows of their own, from `looks[…].paper` on.
- `front` says whether the front of a face is seen, `turnedAway` is the normal before it was turned to the viewer: use them where GLSL asks `gl_FrontFacing`, not the way a face looks.
- `Look` is declared once, in `lib/look.wgsl`, for kinds and for the lists of corners: it and `LOOK` in `adapter.ts` go together.
- `dpdy` runs down the picture, GLSL's `dFdy` up: write `-dpdy` wherever a direction comes out of it. `rise()` in `lib/glsl.wgsl` is a `smoothstep` that may fall, `lib/grain.wgsl` has `grit` and `cloud` of `NOISE_GLSL`, `lib/bump.wgsl` relief from a height.
- In its line: `adds` for glass whose mirror image is there in full while alpha hides what is behind; `lies` for what is laid on the ground (drawn as if a little nearer, before all glass); `thin` for bars that may be thinner than a point.
- **Motion**: `matter` works out how far a point has moved by itself from the thing, bones and pieces of the picture before, which the adapter keeps for whatever moves. Sets that fill their places anew every picture must say whose each is, in `mesh.userData.who` (cars, drivers, passengers, lamps), or they have no past; never set it on what stands still, for that is looked at every picture.

### A pass

A function `(go: Go) => Part` with a line in `parts.ts`; `passes/simple.ts` has three small examples.

- `stage` says when it runs: `fields` (maps worked out now and then), `shadows`, `choose`, `matter`, `light`, `water`, `clear` (glass), `blend`, `finish`. Within a stage the order of the list counts.
- `makes` lists the pictures it owns: name, format, size (`drawn`, `half`, `out` or fixed numbers), and whether they are drawn or written by compute. Those that go with the screen are made anew by themselves.
- `ready` resolves when its pipelines are compiled; the game waits for it. Compile everything at start, by `program(device, 'folder/file.wgsl')`.
- `run(go)` records the work: `go.frames.draw(name, targets, …)` or `go.frames.compute(name, …)`, which also take the time. `go.f` is the `Frame` of the game, `go.view('depth')` a picture by name, whoever made it. `go.group(layout, [ … ])` gives a bind group for bindings 0, 1, 2 …, and the same one again while nothing in it has changed. Group 0 is `go.frameLayout` and `go.frameGroup`. `go.swap('now', 'past')` turns this picture into the past of the next.
- A file others include (light, sky) lies in `lib/` or has no entry point; it names at its head the bindings its reader must declare. Files with an entry point are compiled by `shaders.test.ts`.

### Pictures painted at start

`src/gpu/paint/` paints them on the card, a layer at a time with a pause between, so that a weak card is never held by one long order. `Painter` has them all; `passes/paint.ts` runs it, and `surfacesOf(go)` gives a kind the surfaces.

| Picture | Painted by | Size |
|---|---|---|
| Colour (square roots) and height of 23 surfaces; their relief (direction, roughness, openness) | `surface.wgsl`, `relief.wgsl`, noise in `lib/pattern.wgsl` | 1024², 23 layers each |
| Larger relief: slope, height, hollow | `lumps.wgsl`, `slope.wgsl` | 1024², 4 layers |
| Block of noise for the clouds | `clouds.wgsl` | 128³ |
| Far trees from four sides: colour, and facing with nearest and farthest leaf | `trees.wgsl` | 448 × 1792, 28 layers each |

- What is drawn on a canvas or worked out as numbers (noise, strip of leaves, signs, plates, table of twigs, map) comes over by `Pictures.of()` and needs no port.
- `lib/layers.wgsl` numbers the layers; `paint.test.ts` compares it with `LAYERS`. `node tools/paint.mjs name` paints everything in both renderers and compares it by numbers and in sheets of pictures: run it after every change to either side.
- WebGL thins the crowns of far trees by chance: it takes derivatives behind `||`, which GLSL leaves undefined, so other cards may give fuller crowns. `EVEN` was measured with the thin ones, so `trees.wgsl` thins them by a rule.
- Spruces are painted needle by needle (`Close` in `painter.ts`, `needle` in `trees.wgsl`), not from their cards, four times as large without multisampling, which takes as many bytes as the others' twice as large with four samples. WebGL paints the cards, so `tools/paint.mjs` compares those, and `NEEDLES` in `plants/woods.ts` is what real needles are multiplied by besides `EVEN`.

### The ground

- `kinds/ground.wgsl` says how each class of ground looks; `kinds/land.wgsl` has its pieces (borders, repairs, joints in rock), `kinds/relief.wgsl` what facades will need as well. It is `ground` in `src/world/surfaces.ts` over again: change both together.
- Four maps come before it, in `src/gpu/maps/`: `lawns` (see "What grows where"), `around` draws the classes from above out of the heaps and works out the distance to the nearest border (`groundMap.ts`), `tracks` presses tyres and feet into sand (`tracks.ts`), `ground` holds the numbers. `aroundOf(go)`, `tracksOf(go)` and `groundOf(go)` give them to others, grass for one.
- **Streets** (`maps/streets.ts`, `streets.wgsl`, `cuts.ts`) know the lanes, the age of each surface, what was dug up and filled in, seams, cracks, covers and drains. **All of that is made up by rule from the map's lines; none of it is surveyed**, for no register of it is open: `ageOf` throws dice by the name of the street and the place, `cutsOf` by the ends of the way, the same in every game.
  Covers lie about every 48 m in a lane, drains at both kerbs every 34 to 48 m. Lanes are those the cars drive (`laneOf` in `src/game/ways.ts`).
  On older streets cuts also come in groups, as where a house has its pipes. What lies in the gutter is thicker under real trees (`land` tells where they stand) and at drains. Paths of gravel have two lines of wheels where they are broad, one where they are narrow. Paving has stones off tone and moss in its joints (`stoneAt` counts the same grid as `paint/surface.wgsl`: change both together).
- The ground's shader has all 16 textures a browser promises, so this map is a third layer of `around`'s (17 MB, from Medium up), in four quarters: lanes near (128 m) and far (640 m), cuts and seams near, iron near. Low has only the new stones and the old `repairs()`.
- Asphalt differs from WebGL on purpose: stones, ages and cuts instead of clouds. In `paint.mjs` and `kinds.mjs` its picture is therefore off, but its mean must not be: `EVEN` in `ground.wgsl` holds it to WebGL's within 2 % (sum over the views of a run; single places lay between 0.87 and 1.05 of it), and `LOST` makes up for what small copies of the painted stones lose.
- Stones strewn as copies have no `aBed`: `LOOSE` in the flags of a look tells them from the ground, whose material they share.
- What the game tells the fields (`Fields`) goes through `go.told`: a map calls `go.told.hear({ … })` for what it wants to know. `go.shapes` finds a mesh in the heaps.
- `node tools/kinds.mjs name ground` draws both renderers in one page with one camera and compares colour, direction, roughness and shade for each class, without light (`TRACKS=1` walks over the sand first). Edges only match because it shifts WebGL's picture as `go.jitter` shifts ours.
- `go.f.quality` is what the player has chosen. On Low the ground has no parallax, as in WebGL.

### Facades

- `kinds/facade.wgsl` is `facadeMaterial` in `src/world/buildings.ts` over again: walls, roofs, windows and the rooms behind them. Change both together, then `node tools/kinds.mjs name facade` compares each sort of surface and texture, and the light rooms give, by day and by night.
- Glass is told to the light as metal (`metal` 1), and its colour is what it mirrors, `gTint`: the light pass must take the colour of metal for its mirror, as WebGL does with `specularColor`. What is seen behind the pane is `glow`.
- `looks[…].glow.r` is no light here but the dial for lit windows, as `emissive` is in WebGL.
- A roof seen from its back shows boards (`turnedAway`), as in WebGL.
- **Homes differ from WebGL's on purpose, above Low** (`how.deep`): `kinds/homes.wgsl` has what hangs and stands in windows, balconies behind glass and the marks of use on walls. `tools/kinds.mjs name facade` therefore agrees only with `QUALITY=low`, where both draw the same; the rest is judged on pictures.
  `home()` sorts windows by flat (two or three bays) into light, middle and dark ones, about a third each, as photos of such houses show from across a street; 28 % go their own way. `id` and the lamp it decides are the same as before, so the same flats have light at night.
  `lounge()` shows a balcony through its glass. It repeats the draws of `belongings()` in `src/world/livedIn.ts` and the open panes of `balcony()` in `buildings.ts`: change them together.
  `roughHouse.wgsl` has the same three tones, switched by `frame.melts.y`. Walls keep their mean colour (`wallOf()` ends with the factor that holds it).
- **Shops and cafés** (`src/world/shopFront.ts`, `display()` in `kinds/facade.wgsl`): the front itself is triangles and stands on every quality, in WebGL too; what is in the window is worked out per point, above Low only. Two rows of goods lie 30 and 72 cm behind the pane, so they shift against the room as one rides by;
  they stand in groups, at three heights, some missing, and about one window in four is half empty. Nothing stands behind a door: `gDoor` keeps goods, furniture and people out of it. No words and no marks anywhere: lines on posters are dashes.
  Light on the pavement is the map of lamplight, not a light of its own: lamps 1.9 m up and 35 cm inside the pane, so the wall they shine out of stays dark.
  Cost on an M3 Pro on Ultra, 1500 × 855, two rounds by turns, close to shop windows and from the kerb opposite: nothing that stands out of the spread between rounds (`matter` 7.4 to 11.4 ms before and after), and 1 to 2 MB of shapes.
- What stands on balconies, downpipes, awnings and dishes are triangles and go to `Mesher.lived`, in squares of their own (`BlockScene.lived`): not on Low, 130 m on Medium, 260 m above (`LIVED` in `town.ts`). Balconies glazed later and coloured parapets belong to the house and show everywhere, also in WebGL.
  Cost on an M3 Pro, 1500 × 855, before a wall of windows at 25 and 80 m: nothing that stands out of the spread between rounds (`matter` 4.5 to 10 ms, at most 0.6 ms more at 80 m). Shapes there: 35 to 55 MB more on High and Ultra, 15 to 25 on Medium, 3 on Low.
  Open: by day light in windows does not know the shadow of the house opposite, so pale blinds in such a shadow are a little too light.
  None of this is surveyed: it is drawn by lot from age and place. What the map says of a balcony (`b.b`) goes first.

### People, cars and things

- **People**: `kinds/body.wgsl` paints skin, scalp and face, `person.wgsl` a whole walker by `aPart`, `skin`, `cloth` and `hair` the rider, `figure` those inside cars and trams, `bird` gulls and waterfowl. How light meets them is in `lib/people.wgsl`, called by `lib/light.wgsl` through the models `CLOTH`, `SKINNED` and `HAIR`. What `Surface` says means something else there: for cloth `thin` is the strength of its nap and `metal` how pale that is (0: from its colour); for skin `thin` is how soft light goes round it and `metal` the rider's bloom; for hair `coat` and `coatRough` are the way it is combed and `thin` the shift of its shine + 0.5.
- **Worn and lived in** (`lib/worn.wgsl`, above WebGL's on purpose; only shapes are shared): folds, seams and pockets were in the sculpted shapes all along but did not show, because most light on a person comes from the whole sky and nothing took it away in a hollow. So whatever sinks in also gives `hollow`, which takes sky (`open`), sun (`shade`) and a little colour. Nap is weak: a pale one looks like wax.
  Each fold is laid singly with `tuck()`, from where the cloth is held or pinched to where it runs out: armpit, shoulder blade, waist, crook of the elbow, crotch, hollow of the knee, shoe. Folds spread by rule or noise over the whole cloth were tried first and looked like worms; only skirts have `pleats()`. They are counted in the coordinates of the body at rest, so they go along with the cloth. `heavy` is how thick the cloth is: few and broad folds on a coat, none on a quilted jacket, almost none on the rider.
  A relief may not fall in more steeply than about 1 in 2: the quilting did, and its lips turned into the sun and glinted white (mended in `person.ts` as well).
  Faces: `faceHollow()` is the shade under brow, nose and chin, used at half strength; `livedSkin()` uneven skin and brows, `lightThrough()` ears and nose. Hair: `combing()` has strands half a millimetre apart that melt into their mean where a point is broader than they are; streaks that outlast that look like wood. The edge of a bob or a bun is still clean.
  Shoes, socks and bottles of the rider are layers of `cloth` (`LAYER.cloth`).
- **Under the sole**: `underSole()` in `contact.ts` lays the dark under each shoe of everyone on foot, within 40 m; it shrinks away as the foot rises. In both renderers.
- **Cars and trams in use**: `carPaint.wgsl` lays a film of road dust that grows towards the sill and behind the wheels (most cars nearly clean, a few dirty: `old`), `carPart.wgsl` has tread on the running face only and brake dust on the rims, `glass.wgsl` a film and the sweep of the wipers. `hull()` in `trams.ts` closes the front with a net, not a fan, which showed as creases in both renderers. The tram's windscreen mirrors the sky only: what it found on screen was drawn out into upright bands.
  Halos of lamps have a small bright middle and a faint wide rim here (`glow` in `passes/beams.wgsl`), so that one sees the lamp; WebGL keeps its broad disc.
  Calm in motion, measured on six frames in a row from a camera that rolls on, people at 5, 10, 17 and 25 m: no more flicker than before up to 17 m, a little more at 25 m (mean 1.15 against 1.07 of 255).
  Open: the tram driver's cab is hard to make out by day; the edge of a bob or a bun; drivers of cars have plain faces; on Low skin in the sun is rather orange, as it was before.
- In the saddle the rider is seen in the water alone: `Bike.onlyMirrored()` puts them into the layer `MIRRORED`, only while the new renderer draws. The head of the player on foot is left out by `headless`, but is mirrored and casts a shadow.
- **Cars, trams, street furniture**: `carPaint` (lines between panels from the pictures in `Row.picture`), `carPart`, `tram`, `signal`, `boat`, `prop`, `rail`, `sign`, `mat`, `platform`, `decal`, `glass`. Each is a function of `src/world/` over again and says in its first line of which: change both, but for the dust, wear and folds above, which only this renderer has.
- **The rough world**: `roughLand`, `roughHouse`, `roughTree` and `farShore`. `left()` in `lib/rough.wgsl` dissolves a square where real blocks stand.
  Its houses have windows of their own here, better than WebGL's on purpose: `storeysOf()` in `sketchDraw.ts` reads use and storeys from a house's height (right for 95 % of all walls; big offices of an odd height still pass for flats), `roughHouse.wgsl` draws bays, glass and lit rooms in the mean of `facade.wgsl`, and each point takes the share of window within it, so rows fade into their own mean. Balconies are painted on the wall: `tools/sketch.ts` lets `addBuilding` tell where it hangs them (`Mesher.hung`) and keeps four numbers a wall (`hung` in `sketch.ts`: house, side, colour of the parapets, `hungAs`), and the wall's mean colour leaves them out. WebGL does not draw them. After changing windows, roofs or lights in `facade.wgsl` run `node tools/rough.mjs folder`: the same views with real blocks and with the rough world, by day, at dusk and at night. Near rough houses look darker there at night because the lamps of their blocks are gone, too.
  Open, left as they are: glazed balconies are missing on rough houses, so blocks of flats that have them turn darker when the real ones come (single fields of the picture by up to 10 % by day); offices of an odd height and less than 2500 m² get the windows of flats, as the large one across the water from Lauttasaari's east shore.
- **Light of lamps**: `passes/beams.ts` draws patches of light and halos straight from the lists of `src/world/beams.ts`. They leave a trace of cover in alpha (`ADDED`), so that `haze.wgsl` dims them by small shadows together with the road, as WebGL does: without it the road before a car was a fifth too bright.
- **Headlamps**: above Low the nearest eight cars and trams are lamps (`headlamps()` in `lib/lamps.wgsl`, two each, dipped, with the line that climbs to the right), so their light shows the colour and grain of whatever it meets, also walls, trunks and people; tail lamps are faintly red on the road. `headlamps.ts` picks them from `Beams` in `src/world/beams.ts` and hands each over to its patch before it drops out of the eight.
  Further off, and on Low, the patch stays, multiplied by the colour of the ground, which WebGL's is not: there it lies on grass like milk. None of it counts as sunlight. They cast no shadows, so light reaches what stands behind a parked car.
- The ground keeps the direction of its corners as it is (`turnedAway`), as in WebGL. Turned to the viewer, a bank that falls away from the eye was lit from below.
- `CAST='{"foot":[0,1],"bike":[0],"car":[3],"tram":0.6,"turn":180}'` puts people, cars and a tram before the camera of `tools/kinds.mjs` and `tools/both.mjs` (`tools/stage.ts`). `tools/kinds.mjs name prop,sign,mat` compares several kinds in one go.

### Plants

- **Trees close by** are `kinds/leaf.wgsl` (leaves, needles and wood in one, told apart by `Wood` in `plants/woods.wgsl`). `moved` is the wind, asked for now, for a frame ago and for the shade; `holes` the cut-out the shade uses. Reeds, flowers and hedges have files of their own.
- **Far trees**: `plants/woods.ts` keeps the shapes of all models before their numbers leave the page and paints them with `Painter.trees()`, about 8 ms a frame after the start. `kinds/treePicture.wgsl` reads those pictures: 8 views (4 painted, the others are their mirror images), two mixed by dots, the way through the crown to the sun. What WebGL does in one shader is shared with the light pass through `FARLEAF` (`shade` is what the crown lets through, `coat` how far along the ray to the sun shade is asked for).
- Until the pictures are painted `farTrees(go)` gives null: nothing is drawn from them, and models of trees stay at every distance (the swap distance in `index.ts`). On a slow machine the woods come late, never with holes.
- Low and Medium draw a smaller part of a tree's shape, chosen after its numbers have gone to the card. `Shapes.spare` leads to the copy that `keepTree` holds (22 MB for all models), so that it can be packed again.
- **Grass**: `plants/grow.wgsl` goes through every place of every ring in compute (stage `choose`), and writes a `Blade` of 48 bytes for what is alive and in view; `plants/grass.wgsl` draws the list with two indirect draws after everything else solid (part `blades`). Rings come from `Frame.grass`, feet and wheels that press it down from `Frame.treads`: that is new, WebGL has it not. `MOST` in `plants/grass.ts` is how many blades fit at each quality; what does not fit is left out, so raise it with the rings: in development the console says when that happens. The fullest places seen fill 38 % of it. Low has no grass. On a slope each wheel and foot presses at the height of its own ground; whoever crosses a bridge leaves the grass below alone.
- The heights and colours in `grow.wgsl` began as those of `src/world/grass.ts`, and `kinds/land.wgsl` still gives ground and blades the same green in both renderers; what `kinds/lawn.wgsl` adds is this renderer's alone.
- **What grows where** is more than the class of the ground: `maps/lawns.ts` draws from above what stands on the blocks round the viewer (told by `Fields.stands`), and `kinds/lawn.wgsl` tells the ground and the blades alike what a gardener would know. **All of it is rule, none surveyed.**
  A near map (128 m, 12 cm) has metres to posts, trunks, walls and fences, where the mower leaves grass standing; to ground worn by feet: round trunks, before benches, across corners of paths (`shortcuts`); the shade of crowns; and gravel along houses. A far one (640 m, 2.5 m) has metres to streets, houses and paths: near them a meadow of the map is a verge that is cut (`mown`).
  The ground has no room for one more picture, so both are copied into a buffer of plain numbers (`yards`) and blended by hand: 8.5 MB, and 0.5 MB on Low, which has the far one alone. What the near one knows fades from 44 m on, what the far one knows from 240 m, and every kind of patch keeps the mean colour of its class (`EVEN_LAWN`, `EVEN_MEADOW`, `EVEN_WOOD`; `ALONE` in `ground.wgsl` where there is ground without blades, on Low and far off), so nothing begins at one distance. On this Mac it costs 0.9 to 1.5 ms of the card on Ultra, 0.5 to 0.9 on Medium.
- Compare with `node tools/kinds.mjs name leaf` (or `treePicture`, `reed`, `flower`, `hedge`). `GPU=1 node tools/alike.mjs` compares pictures of trees with the trees in the new renderer. With `QUALITY=low AWAY=17` it does so for Low where trees change there: run both after touching the light of leaves. `kinds.mjs` looks only at points where both renderers have the kind: whether one draws more of it, only `both.mjs` shows.
- WebGL turns the normals of flowers by the winding of their faces, which is wrong for some; here they face the viewer. They differ on purpose.

### Sky and picture

- `aboveAt(hour)` in `src/world/daylight.ts` holds all numbers of the sky for both renderers. `src/gpu/sky/` paints with them what `src/world/sky.ts` and `aurora.ts` paint: change both together, then `node tools/sky.mjs name` compares the painting, its light and four views at eight hours (`aurora`, `floor`).
- To read the sky: include `sky/lookup.wgsl` (`skyAt(d, lod)`, `notGreen`) and `sky/shine.wgsl` (`skyLight(n)`, which has the hour's strength in it and is not to be divided by pi, and `skyGloss(to, n, rough)`), and bind what `skyOf(go)` gives. Its views stay the same as long as the sky lives.
- `src/gpu/picture/` goes from `lit` to the screen in the order of `parts.ts`: `hollow` (small shadows), `bounce` (light thrown back), `sea` (puts both on), `haze` (small shadows on glass and ponds, haze, air, mist and fog; alpha is metres), `steady` (blends the frames and enlarges), `finish` (lens of the menu, glow, meter, film). The passes are those of `src/world/post.ts`: change both together, then `node tools/picture.mjs name` runs one small moving scene through `Post.render` and through the parts and compares every pass.
- `hollow` is put on in `sea`, by the alpha of `lit` (the share that is not direct sun or moon), as WebGL does. The light pass must not do it again. How open a point is comes from two searches, one to each side of it, and each begins where the surface itself ends the view; what lies in the surface's own plane hides nothing. `hollow.test.ts` runs the shader on level ground, walls and corners.
- `steady` finds still points by their depth, cars and trams by boxes as WebGL does, and everything else, each limb of the rider too, by `motion`: how far a point has moved by itself on the screen, in -1 to 1, y up. WebGL has no such picture, so its rider keeps stairs along the outline while riding.
- What riding costs in sharpness, measured with a dozen sets of numbers over the same frames (Ultra, 22 km/h, 60 pictures a second): fine contrast of asphalt 3 to 6 m off was 0.57 to 0.66 of what it is at rest. Of what was lost, nothing came from the range within which the past is believed (set free, asphalt stayed the same to the hundredth), nor from the sharpening at the end, which is the same at rest; all of it came from reading the past anew in every frame, each time a little off its points. With the plainest reading 0.46 was left, with the one there was 0.65, with Lanczos 0.78; fewer frames (3 instead of 5) and a narrower filter for each of them bring the rest. A picture of the past with four times the points does no better and costs 3 × the memory.
  Sharper kernels of four points reach the same numbers with a pattern like worms on asphalt: look at 1:1, numbers alone do not show it. Grass is no softer in motion than standing in the same wind.
  Wheels move along with the bike as one stiff piece (`turns()`), not by `motion`: at 30 pictures a second they turn by 34 degrees from one to the next, each bit of tyre was where the road is seen now, and the tyre had teeth, worst on Medium. Where there is no past at all, as on the road beside the rider's outline, the frame's points are averaged along the edge (`smooth_`), which helps only a little.
- Times by pass on Apple's cards overlap and hold waiting: even the meter, one point, shows milliseconds. Do not add them up.

### Water and air

- `src/gpu/water/water.ts` has the waves (compute, stage `fields`), the numbers all water reads (`Waters`, `watersOf(go)`), the sea and the kind of ponds. After `COMPOSE` in `src/world/post.ts`, `waves.ts`, `ponds.ts` and `brook.ts`: change both together. `node tools/picture.mjs name` has six scenes with sea.
- `sea` is one pass over the whole picture that writes light and depth anew: it swaps `lit` with `dry` and `depth` with `bed`, so after it `dry` and `bed` are the world without the sea. That is why `hollow` and `bounce` run before it.
- The same pass puts small shadows and thrown light (`closed()` in `picture/closed.wgsl`) on all that stands, wet or dry, and leaves 0 in the alpha of `lit`. Glass and ponds, laid over that, blend their cover into this alpha, and `haze` dims so much of the point by the same small shadows. WebGL does it for all at once, so `haze` first takes back what the sea's pass did to the ground behind, from `dry`, and then dims both by the share of the two. They matter: on open level ground the map says 0.01 to 0.2, so without them a pond is three times too bright.
- Ponds, pools, brook and the tiled pool are the kind `water` (`water/pond.wgsl`), drawn with glass. It has a `clear_` of its own, which `#unless` allows (`lib/cleared.wgsl`): water has one surface, not a coat over another.
- The view from below is one more view of the world (`mirror.ts`, part `mirror` in `world.ts`): half size, 1.16 times as wide, cut off at the water by `MIRROR` in the shaders, trees as pictures, without glass and grass. Small things are in it, as in WebGL: without them water between reeds is too blue. All views share their lists, so each one chooses and is drawn before the next chooses; the main view comes last.
- What water mirrors: first the sky, before it the view from below (`mirror`, `mirrorDepth`, whenever `go.mirror` is set; `water/mirror.wgsl` makes it ready, `still.wgsl` reads it), and where that is missing what `found()` meets on the screen. Without either, the banks of ponds are taken to be dark. How far off a mirrored thing is comes from true metres; WebGL turns three depths into metres by the slope of the middle one, which puts dark patches on the water before far shores (seen at the beach, 13.6 and 20.7 h). That is a known difference: do not count it as a fault of ours when comparing. The wood itself is mirrored in both.
- Ponds take the sky as light from `skyGloss()` (times `ambient`), not from `skyAt()`: the mirror view hides the difference on Ultra, on Low ponds were 13 % too dark. What is near they look for in the finished picture of the frame before (`seek()` in lib/past.wgsl, 24 steps, or a house across the pond is missing); raw light lacks the small shadows and made such a house too bright.
- Who is in the view from below (layer `MIRRORED`), in both renderers. `Town.unveil` gives it to what hangs in a block (ground, shore, bridges, houses, fences, reeds, lamps, signs, moored boats), though not to ponds. Whatever hangs beside the blocks has to take it where it is made, with `mirrored()`; after the world became one, trees and stones had lost it, and the sea mirrored houses that a wood hides (`waterMirror.test.ts`):
  - in it: pictures of trees, bushes and hedges (`plants.ts`, at any distance: a model close by would stand in its own picture), boulders (`boulders.ts`), the rough world (`sketchDraw.ts`), the far shore (`Town.shore`), stones of walls made when one comes near (`north/stonework.ts`), and through `join()` in `Game.ts` people, bicycles, cars, trams, birds and sailing boats;
  - not in it: grass (seen from below it hides behind the bank), models of trees close by, the sky (read from its panorama), water itself, halos and beams of lamps.
- A pond hands on its level (`own.x` in `pond.wgsl`), and lays the pattern of the wind in the metres of its sheet, as WebGL does.
- Panes mirror what the search ends on, also beyond its steps (`mirrored()`); what goes by behind something takes no colour from it. The waves of old glass (`gTilt` in `facade.wgsl` and `buildings.ts`) read their noise coarsely, or the windows of the house opposite appear as torn blotches.
- Whatever looks for a reflection in the frame before (`seek()` and `mirrored()` in `lib/past.wgsl`, `MIRROR` in `skyView.ts`, keep them alike) counts a hit only from distance / 1024 on: that frame keeps metres in 16 bits, half a metre a step from 512 m on, and with a fixed 2 cm far water found itself and mirrored no cloud, by chance from run to run.
- Which water the view from below is for: `levelAt()` in `src/world/waterMirror.ts` asks for a pond first and takes the map of waves only for the sea, since that map counts lakes as land. `ChosenWater` stays with one water until another has been the nearest for 0.6 s and fades between them, or the level changes many times along a shore with streams. `Frame.waterShare` says how much of it counts; both renderers read it. Any other pond in view goes by the screen and its dark bank.
- A texture of another size is made in the middle of a frame (`reflect()` in `water.ts`), when ponds may have read the old one already: the old one goes with the next frame. Destroyed at once, the whole frame is lost ("used in a submit").
- Two films of water can only be compared with the same `game.clock` at their start: rippled and calm patches (`shiver`) drift over a pond within some 20 seconds, so one film showed a smooth pond and the other ripples at the same metre. With the same clock both renderers have the same ripples.
- Open points: where two streams meet at Otaniemi (-3603, -3520) the map has two surfaces, 0.69 and 0.67 m, one over the other for some metres; the seam shows in both renderers, and they differ in which lies on top. Of several waters in view only one has the view from below, the others go by the screen.
- An even difference in brightness over a whole picture at dusk comes from `tools/both.mjs`: it stops the clock before the exposure has settled. After 15 s of running clock both agree.
- three.js writes the depth of see-through things too, so in WebGL small shadows, thrown light and haze go by the surface of a pond. `water/top.ts` makes a depth `top` with that surface for these passes; with the bed's depth the steps of a pool's walls stood on its water as bright squares.
- A kind that reads depth is marked `behind` in its table entry and goes with the glass, whatever its material says: the tiled pool at Didrichsen is not see-through, was drawn with the solid things and made the card throw every frame away.
- What the sea looks like differs from WebGL on purpose since January 2027: the sea scenes of `tools/picture.mjs` no longer agree.
  - Light on waves (`flash()`, `facets()` in `sea.wgsl`): each patch of water a few points wide has a tilt of its own by chance, which takes `TILTED` of the slopes too small to see. Sun, moon, boats' lamps and street lamps fall apart into flashes. The patches are measured by the middle of a point's length and width: by the longer one, as before, each was wider than the whole beam, and calm water carried a solid white bar. Towards the eye the spread grows (`close`), for there even the smallest ripples flash one by one, and the path broadens.
  - Looking into it (`sunk()`): light bends, so the bed is looked for along the bent ray, in the picture of the dry world. Along the straight line of sight a low eye saw through metres of water above a bed a hand's breadth down, and the shallows were black a step from the shore. At the foot of the picture, where the bent ray leaves it, the line goes straight on little by little.
  - Street lamps less than 30 m from the sea draw streaks (`Waters.lit`: the strongest 24, 16 on Medium, 8 on Low; each grows from nothing as it comes among them).
  - The shorter waves (`RUNS` in `water.ts`) come from further apart than WebGL's: nearly all along the wind they looked combed. Turning whole squares against each other instead wove a net.
- The land along the sea: `coastOf()` in `maps/lawns.ts` puts metres to the sea and how far one sees across it into the buffer `yards`, every 5 m; `kinds/coast.wgsl` reads it for ground and blades alike. A lawn ends in bare earth, stones and sedge; rock has algae, dark wet stone and a pale bare band below its lichen, higher up where the shore is open; sand is wet as far as waves run and has loose tufts of weed just above. Pebbles on shore and bed come in three sizes from one layer (`few`, `out_` in `ground.wgsl`): one size alone looked like cracked mud.
  - Trees in the water that end in an upright edge are no fault by themselves: ripples look up over low trees, and only the tall ones beside them show.
- `swell` is written three times, for what floats, GLSL and WGSL: `swell.test.ts` compares them.
- `src/gpu/air/` is `src/world/air.ts` with a real volume: `fill` makes each cell, `add` sums from the eye outwards, `haze` reads it through `air/seen.wgsl`. One single cell stands for clear air and for Low.
- `src/gpu/maps/lamps.ts` paints the map of street lamps' light with the same numbers as WebGL (`lampNumbers()` in `lamplight.ts`), a little each frame; ground, houses and air read it.
- Things thinner than a point (`src/world/thin.ts`: wires, bars, mesh) have `thin: true` in `kinds/table.ts`. `veils` (`air/veils.ts`) draws them after the haze at the picture's full size: `thinned()` widens them to a point, `coverOf()` says how much of it they fill. They carry haze, mist and fog themselves, for they come after it. In motion they need a distance as well: without one the blending of frames follows the water behind them and wipes them out. On Low and Medium `mark_` (`lib/thinned.wgsl`, `lean.bars`) writes it into the alpha of `hazed` where a bar covers a quarter of its point or more; Ultra draws more points, so there it begins further off, as in WebGL.
- Under `?gpu=1` there is no WebGL at all: `standIn()` in `aside.ts` stands where the game expects its renderer, draws nothing, and hands shapes on as they pass. That took 1.6 GB off the browser's graphics process. `&webgl` puts a real one back, for tools that compare both on one page (`tools/kinds.mjs`).
- Under `?gpu=1` WebGL's `Sky` and `Aurora` only count (`paints` false) and `Game` sets the clock of its waves, by which boats bob.

### Pictures there are

| Name | Format | Holds |
|---|---|---|
| `colour` | `rgba8unorm-srgb` | Base colour; a: `open` |
| `glow` | `rg11b10ufloat`, else `rgba16float` | Light it gives |
| `direction` | `r32uint` | Normal 2 × 14 bits, model 4 |
| `matter` | `r32uint` | Roughness 8, metal 4, coat 6, `shade` 8, `thin` 6 |
| `number` | `r32uint` | Line in `looks` 16, roughness of the coat 6 |
| `motion` | `rg16float` | How far a point has moved by itself since the frame before, -1 to 1, y up; 0 for what stands still, whatever the eye does. So far 0 everywhere |
| `depth` | `depth32float` | 0.2 / metres ahead; 0 is nothing there |
| `lit` | `rgba16float` | Linear light in the sun's units; a: share that is not direct sun or moon; from `sea` on, how much of the point glass and ponds cover |
| `dry`, `bed` | as `lit`, `depth` | The same without the sea, once it is drawn |

The first six come to 32 bytes a point by WebGPU's reckoning, which is what every machine has: numbers of 32 bits packed by hand (`keep()`, `kept()`) cost half of `rgba8unorm`. A test asks a device with bare limits.

## Step 0: what there is

Counted on 30 December 2026 in the running game, Ultra, a minute after the start (everything in the scene, also what is hidden just then):

| | |
|---|---|
| Meshes | 8,183, of them 5,259 instanced |
| Shapes | 4,968, 856 MB |
| Triangles | 33.1 million, instances counted |
| Materials | 398; three of them carry 63 % of the triangles |
| Textures | 167 |

The owner's Mac (Apple, `metal-3`): 10 storage buffers a stage, 4 GB a buffer, 48 textures a stage, 128 bytes a sample, all optional features the design wishes for, `atomic-vec2u-min-max` too. The floor for all machines is far below: 8 buffers, 128 MB a binding, 16 textures, 32 bytes. 856 MB is too much for a machine with 4 GB of shared memory: packing (section 2) and a budget per setting belong to the core from the start.

## The renderer of our own: design

Written 30 December 2026 from reading the code and current WebGPU documents. Nothing was built or run. What is a guess or still has to be measured says so.

**In one paragraph.** The graphics card holds the world in a few large buffers, cut into clusters of up to 128 triangles. Compute passes choose what each view sees. About 25 kinds of surface write a thin G-buffer, and heavy kinds are shaded only where they are really seen. One compute shader lights everything, instead of 47 patched copies of Three's lighting. Sea, air, blending of frames and tone follow as passes. Builders go on making `THREE.Mesh` and `InstancedMesh`; an adapter translates them. WebGL stays behind a switch until nothing is missing.

### 1. Inventory

By grep: 47 places set `onBeforeCompile`, 23 make a `ShaderMaterial`, 17 call `pooled`, and 18 files in `src` use the renderer. Three's own shader text is changed in `sunShadow.ts:23-59` and `post.ts:16-27`, and cut apart in `textures.ts:380`, `plants.ts:37`, `person.ts:400` and `bikeModel.ts:106`.

**L** = line by line, **R** = redesign, **X** = nobody would miss it.

#### Ground
| What | Needs | |
|---|---|---|
| Ground material, `surfaces.ts:97-399` | Position, normal, `aClass`, `aBed`; colour, relief and lump arrays; noise; ground map; tracks; screen derivatives. The dearest shader: `skin()` runs up to 4 times a pixel | L for `skin`, `blocks`, `repairs`; its light R |
| Surface textures, `textures.ts:232-300` | 1024² arrays, drawn once through a float draft, with mipmaps | L, as compute |
| Ground map, `groundMap.ts:9, 92-152` | Classes drawn from above, then jump flooding; 2 × 2048² for 128 and 640 m | L; flooding as compute |
| Tracks, `tracks.ts:7, 26-114` | 4096² half floats for 32 m, up to 256 stamps, fading in stripes | L |
| Sports mats, turf, platforms, skate places, ruts (`mats.ts:75`, `north/kentta.ts:53-110`, `platformDraw.ts:36`, `skateDraw.ts:64`, `north/lot.ts:32`) | Small hooks on the standard material | L, as branches of two kinds |
| Boulders, `boulders.ts:195-240` | 4 finenesses, lists refilled by the processor, count changed per shadow ring | Shapes L; choosing R (GPU) |

#### Houses
| What | Needs | |
|---|---|---|
| Facades with weather, `buildings.ts:615` on | `aWall` (4 floats), `aStyle` (3 floats: kind, texture + 16 × era + 64 × part, seed), colour, surface arrays, noise | L |
| Rooms behind panes: `room`, `hall`, `gallery`, `venue`, `office` in the same shader | Eye ray in wall space, seed, clock | L. Room colour goes to the glow target, the pane keeps its reflection |
| Small parts, `smallParts.ts:46` | Same material, made near the viewer | Unchanged |

#### Trees, grass, plants
| What | Needs | |
|---|---|---|
| Near trees, `plants.ts:252-275` | `aSoft`, `aBark`, `aRows`, `aFoot`; table of twig places read in the vertex shader; leaf pictures; bark layers; wind; dissolving by dots | L; choosing (`Batch`, `plants.ts:95-115`) R |
| Pictures of trees, `plants.ts:277-325, 418-470` | Colour and direction pictures (448 px a cell, 4 sides); march through the crown towards the sun | L |
| Grass, `grass.ts:103-252` | No list of places: height, walls, ground map and noise are read in the vertex shader. Ultra: some 520,000 tufts, 2.26 million blades (reckoned from `Game.ts:239`) | R: compute writes living blades once; text of kinds and shapes L |
| Reeds, flowers, hedges from afar (`reeds.ts:59-76`, `flowers.ts:193`, `props.ts:267`) | Instances with wind | L |

#### People, cars, moving things
| What | Needs | |
|---|---|---|
| People, `person.ts:380-470` | 19 bones, `aPart`, `aMoved`, 13 colours and more per person; sheen, soft skin, hair light through changed Three chunks | Paint L; skin, hair and cloth become lighting models |
| Rider and bike, `bikeModel.ts:60-121`, `head.ts:237-257`, `body.ts:279` | Skinned meshes, cloth, skin, hair | L |
| Driver, passengers, birds (`driver.ts:39`, `passengers.ts:55`, `waterfowl.ts:131`, `life.ts:593`) | Instances with a few numbers each | L |
| Cars, `cars.ts:33-160` | Paint with clear coat, array of panel lines, turning wheels (`aRoll`), glass, shade beneath | L; room per fineness (`cars.ts:121`) X |
| Trams, boats, signals, parked bikes (`trams.ts:113`, `sailing.ts:125`, `signals.ts:227`, `parkedBikes.ts:48`) | Small hooks, glow | L |

#### Water, sky, light, air
| What | Needs | |
|---|---|---|
| Sea, in `COMPOSE` (`post.ts:227-484`) | Depth, colour, waves, shelter map, mirror view, sky, wakes, birds | L, but a pass of its own |
| Waves, `waves.ts:10-40` | 26 trains a square, 256² each with mipmaps | L, as compute |
| Mirror, `waterMirror.ts:74-116` | Second drawing of the scene from below | R: one more view of the same machinery |
| Ponds, brook, pools (`ponds.ts:9-36`, `brook.ts:35`, `north/didrichsen.ts:236`) | Clear coat, `STILL_WATER` branches in `skyView.ts:113-155` | R: one water shader |
| Sky, `sky.ts:10, 41-180` | 6144 × 2048 half floats, noise block 128³, up to 520 steps, painted in 96 strips | March L; strips as compute tiles |
| Blurred sky for reflections, `sky.ts:226, 334-377` | Three's PMREM | X: own small chain |
| Aurora, `aurora.ts:7-92` | 1536 × 768 in strips | L |
| Sun shadows, `sunShadow.ts` | 3 rings of 4096² in one 8192² map, soft by distance, light through leaves | Looks L; machinery R |
| Sky view, `skyView.ts:12-60, 190-240` | 4 m grid, 6 heights, 32 rays a point | L, as compute |
| Bounced light, `bounce.ts:18-160` | 128 × 128 × 6 points, 20 rays each, part by part | L first, then R (section 2) |
| Lamplight and underpasses, `lamplight.ts:20-134` | Map of lamps made by the processor, list of bores | L, once, in the lighting pass |
| Mirror in glass, `skyView.ts:75-102` | Frame before, 18 steps | L |
| Air, `air.ts:8-83` | 160 × 90 × 64 cells packed into a flat picture | L, into a real 3D texture |

#### Picture and the rest
| What | |
|---|---|
| Occlusion, screen bounce, blur (`post.ts:46-131, 215`) | L; screen bounce X once probes stand |
| `STEADY`, `post.ts:133-213` | R: real motion replaces the boxes round bike and cars (`post.ts:680-690`) |
| `METER`, `FINISH`, bloom, `LENS` (`post.ts:487-565`) | L, constants untouched |
| Thin wires and nets, `thin.ts:8-72` | L, a late pass |
| Contact shade (`contact.ts:12`), light cones and halos (`beams.ts:28-41`) | Contact becomes a decal in the G-buffer; cones L |
| Rough world, `sketchDraw.ts:50-140` | L; its dissolve becomes a number per 200 m square |
| Far shore, `farShore.ts:159-163` | L |
| Signs and prints on canvas (`signs.ts:88-125`, `platformDraw.ts:114-134`, `pyrkka.ts:59`, `trams.ts:142`) | One shared array of pictures |
| Overview map, `mapImage.ts` | Canvas 2D only: stays as it is |
| Hardware antialiasing on Low, all `ALPHA_TO_COVERAGE` branches | X: Low gets the blending of frames too |
| `slim.ts:33-41` (drawing one triangle to upload), provoking vertex (`Game.ts:128`), `gate.ts` | X: WebGPU's flat values come from the first corner by default |

#### Traps in going from GLSL to WGSL
- `dpdy` runs down the picture, `dFdy` up. Widths do not mind, but whatever works out a direction from it does (`cross(dpdx, dpdy)`, which way is up on a wall): there it must be `-dpdy`. Colours look right all the same, only relief and rooms are turned round, so compare directions.
- Pictures start at the top, not the bottom. Every `gl_FragCoord`, `vUv` and `uv * 2 - 1` pair must be checked once, in shared helpers. Depth runs 0 to 1; ours stays reversed.
- `texture2D` with implicit derivatives is only allowed where control flow is uniform. Take derivatives at the top and use `textureSampleGrad`, as `readSurface` already does.
- `mod` of negative numbers differs from `%`; `a ? b : c` becomes `select`, which works out both sides, so dear branches need `if`.
- Lists of three numbers take four places in buffers.
- `a || dFdx(b) < c` leaves the derivative to chance wherever a neighbouring point stops at `a`. In `photograph` (plants.ts) it thins the crowns of far trees on the owner's Mac, and `EVEN` was measured so; `paint/trees.wgsl` does the same by a rule, alike on every card.

### 2. Architecture

#### The choice: thin G-buffer with depth laid first
| Way | Why (not) |
|---|---|
| **G-buffer (chosen)** | Materials keep `fwidth` and `dFdx`, on which ground, facades, bark and props lean everywhere, so 3,100 lines carry over. Light is written once |
| Forward | Every kind carries all light code; leaves over ground pay for both. This is today's trouble |
| Visibility buffer | Best with tiny triangles, but wind, skinning and grass must be worked out again for each pixel, and all derivatives by hand. Kept as a later step for ground and houses |

**Order within the G-buffer.** (1) Depth alone for ground and houses. (2) Trees, grass, props, people and cars with depth writes: their own shaders are cheap. (3) Ground and houses again with depth `equal`, so a dear pixel is shaded only where neither leaf nor wall hides it. Positions are marked `@invariant`.

| Target | Format | Holds |
|---|---|---|
| Colour | `rgba8unorm-srgb` | Base colour; a: hollow (`gOpen`) |
| Direction | `rgb10a2unorm` | Normal packed in two numbers; third: thickness of leaf or sheen |
| Matter | `rgba8unorm` | Roughness, metal, clear coat, own shade (`gLit`) |
| Glow | `rg11b10ufloat` | Rooms, lamps, lit signs |
| Number | `r32uint` | Lighting model (4 bits), flags, thing (24 bits) |
| Motion | `rg16float` | Where the point was in the frame before, wind and bones included |
| Depth | `depth32float` | Reversed |

By the spec's reckoning that is 40 bytes a sample. The default limit is 32; 99% of Macs and all Windows machines in the survey allow 64 [3], so 64 is asked for. If refused, motion is worked out from depth for still things.

#### Frame graph
1. **Upload**: finished pages of blocks, changed instances, bones, frame data.
2. **Fields**, only when due: ground map, tracks, waves, sky tiles, sky view, probes, lamp map.
3. **Skin**: compute writes bent corners of people and riders, now and one frame ago.
4. **Choose** for each view: things, then clusters. **Grass** writes its blades.
5. **Shadows**: 4 rings, depth only.
6. **G-buffer**, first half: what was seen last frame. Then the depth pyramid; the rest is tested against it; second half.
7. **Decals**: contact shade, puddles, ruts.
8. **Mirror view**: steps 4, 6 and 9 at lower size, only when water is in view.
9. **Light**, compute, into `rgba16float`: sun, moon, helmet lamp, street lamps, underpasses, sky view, probes, occlusion, reflections.
10. **Water**: sea, ponds and brook in one pass.
11. **Air**, then **transparent** things, back to front, forward.
12. **Blending of frames and enlarging** to full size, then thin wires at full size.
13. **Lens** (menu), bloom, meter, film curve, to the canvas.

The graph is a plain list in `src/gpu/frame.ts`: each pass names what it reads and writes, and textures whose lives do not overlap share memory. No general graph library.

#### Choosing and drawing
- **WebGPU in Chrome has no multi-draw without a flag**: `chromium-experimental-multi-draw-indirect` needs "Unsafe WebGPU" [4], and 0.13% of surveyed browsers have it [2]. So one draw must cover many clusters.
- **Cluster as instance**: each kind is one `drawIndirect` with 384 corners an instance. `instance_index` leads to a visible cluster and the vertex shader fetches corners from the heap; spare corners collapse. That makes about kinds × heaps × 2 draws a view, some 100 to 200 a frame, whatever the world holds. The price: corners shared by triangles are worked out more than once. House walls share none today anyway (`Mesher.quad`, `buildings.ts:72-74`).
- Alternative: compute writes a fresh index list. It saves corners but costs 12 bytes for each visible triangle. The trial measures both.
- **Tests**: view, depth pyramid of the last frame and then of this one, size on screen. No test for clusters that look away: ground and house materials show both sides (AGENTS.md:289).
- **Fineness**: trees and stones keep their own steps and cross-fade by dots, chosen on the card. Built blocks get one coarser version, made in a worker with borders locked, for the time when blocks reach 2-3 km. No tree of clusters as in Nanite until the numbers ask for it.
  Tried on 1 January 2027, not in the game yet. Thinning the real ground does not work: its kerbs and seams hold it up. What works: heights asked from `Terrain` every 2 m, thinned to 0.3 m, a rim that hangs down 1.5 m, and the classes as a picture of a byte a metre; houses with their real walls, without faces under 2 m²; trees as they are.
  Over 360 blocks drawn from all sheets a file is 11 kB packed on the rough sheet and 14 to 21 kB on the others (55 at most), 113 MB for the whole world; on the card 93 to 185 kB a block on average, 684 at most. Reckoned for 3 km: some 70 MB on the card and 8 MB of downloads at a start.
  In place of real blocks beyond 600 m, seen from 45 m up through 24 to 30°, whole pictures differ by up to 0.14 %, the worst of 192 fields by 1.3 % of white; the rough world by up to 0.83 and 3.7 %. What one sees of it are trees with their real outline and the relief of houses; from the saddle hardly anything.
- **Shadow rings** have lists of their own; `userData.small` becomes a flag.

#### Memory and streaming
- **Heaps**: 1 to 3 storage buffers of up to 1 GB, in pages of 64 kB. The default binding limit is 128 MB [1]; 96% of Macs and all Windows machines allow 1 GB [3]. The adapter's real limit decides the heap size.
- **Corner format**: position as 3 × 16 bits within the cluster, normal in 2 bytes, then per kind. A house corner falls from 52 bytes (after `packed()`, `slim.ts:61`) to about 24.
- **Things**: 64 bytes each: place, turn, scale, tint, seed, kind, first cluster, block. Matrices of three rows for what leans.
- **No jerks**: `slim.ts:1-3` already treats still arrays as the card's alone, so builders' arrays are *transferred* to a packing worker, which cuts clusters and returns finished pages. The page thread only calls `writeBuffer`, at most 4 MB a frame (to be tuned). A block is shown when all its pages are in: one flag in the table of blocks.
- **Freeing** returns pages after two frames. No compaction: pages of one size do not fragment.
- **Pictures**: arrays instead of single textures, as bindless is still a proposal [5]. One array for surfaces, one for leaves, one 2048² array for signs.

Reckoned for a MacBook at 3024 × 1964, drawn at three quarters: G-buffer 80 MB with depth, full-size history 95 MB, shadows 268 MB (as today), sky about 330 MB (as today). Blocks within 1 km: **not known**, since triangles per block have not been counted. That is the first number to measure.

#### Materials: a table, and few pipelines
- **Kind** = one pipeline: ground, facade, prop, bark and leaf, tree picture, grass, reed and flower, cloth and skin, hair, bird, car paint, car parts, tram, sign, mat and turf, platform, rough land, rough houses, far shore, rail and plain, decal, glass, water, wire, cone and halo. About 25, times up to three uses (depth, G-buffer, shadow).
- **Row** in the material table (64 bytes) = what differs within a kind: colour, roughness, picture layer, flags.
- A `pooled` key maps to kind + row: `prop true false` → prop with flag "world heights"; `mat <colour> …` → mat with colour and floodlights; `padel glass` and `shelter glass` → two rows of glass.
- **Lighting models** in the light pass: plain, leaf (light through it), cloth, skin, hair, coated, water bed.
- One pipeline for everything with a `switch` was rejected: long compile, and every wave pays for the largest branch.

#### Shadows
Four rings of 4096² in a depth array. Ends at 14 and 70 m stay; the third at about 300 m, the last at 1,000 m, later further. The two near rings are drawn every frame. The outer two keep still things in a stored layer, redrawn when the sun or the ring moves or a block comes; movers are drawn over a copy. Softness (`gSoft`), light through leaves (`sunThrough`) and shade of clouds carry over as functions, called from one place. Virtual shadow maps: rejected for now, as grass and leaves in wind void their pages every frame.

#### Reflected light
- **First**: today's block of points as it is, in compute, so pictures can be compared.
- **Aim**: probes round the viewer in four nested blocks (spacing 1, 2, 4, 8 m), traced in compute through a **voxel copy of the world**: 128 × 64 × 128 cells at 0.5, 1, 2, 4 and 8 m, 8 bytes each (colour, direction, glow, cover), about 42 MB. Blocks are entered when they come; movers are left out. The picture itself answers the last metres.
- **Tried and not built out** (1 January 2027): the aim above, whole, behind a switch. Five nested grids of 128 × 64 × 128 cells at 0.5 to 8 m, filled by drawing the heaps into them, crowns as density; four nested blocks of 64 × 16 × 64 points at 1 to 8 m, 32 rays a point a turn, sky and thrown light held together. Cost on Ultra at 1500 × 855 on an M3 Pro, standing: 9 to 11 ms more a frame (34 ms instead of 25) and some 92 MB on the card (reckoned). Gain at equal strength: clearly better only in the mouth of an underpass, a little in the corners of a courtyard, none to be seen in a wood or an evening street. Most of what had looked better was the strength of the thrown light, which today's points can have for nothing. So today's points stay, with that strength and a better falloff in underpasses. Not tried: High, a real jump, movers. The code and pictures are on the owner's external disk, `helsinki-ride/scratch/voxel-light`.
- **Reflections**: screen first, then voxels, then sky. The sea keeps its mirror view, since voxels are too coarse for a still pond.
- WebGPU has no ray tracing hardware: it is not among the spec's features [1]. Triangle trees in software: only later, and only for mirrors.

#### Blending of frames
`STEADY` as compute, with motion from the G-buffer. Its rules stay: dropping the past where something nearer stood, and clamping to neighbours. Leaves keep their moving dots. The size drawn still varies (`Game.pixels`).

#### Transparent things
Car, shelter and court glass, the orange net, cones and halos: sorted on the page thread (few), lit forward with the same WGSL light functions, reading probes and one shadow lookup. Wires go last, as today.

#### Compilation without stalls
All pipelines are known at start; none depends on a block. `createRenderPipelineAsync` for all, in this order: rough world and sky, ground, houses, trees, the rest. The menu waits for the first two only. `Town.compiled` (`town.ts:145`) goes away. Quality settings are numbers in a buffer or fixed variants compiled ahead.

#### Low and Medium
Same passes, smaller numbers: no mirror, probes or relief (`uDeep`), two shadow rings, less grass, half-size light on Low.

#### Limits that matter
| Limit or feature | Default or spread | What we do |
|---|---|---|
| Bind groups | 4 [1] | 0 frame, 1 pass, 2 kind, 3 heap |
| Sampled textures a stage | 16 [1] | The light pass wants about 17: put the three probe textures into one, and ask for more |
| Storage buffers a stage | 8; Mac ≥10: 94%, ≥16: 28% [3] | Never more than 8 |
| Storage textures a stage | 4 [1] | Passes split accordingly |
| Largest buffer | 256 MB [1] | Ask for the adapter's limit |
| Small values per draw ("immediates") | 64 bytes, since Chrome 149-150 [6] | View and heap number |

**Ask for if present**: `timestamp-query` (98%), `indirect-first-instance` (99.97%), `rg11b10ufloat-renderable` (99.98%), `float32-filterable` (91%), `shader-f16` (93%), `subgroups` (71%), `primitive-index` (88%) [2]. Only `rg11b10ufloat-renderable` is required; the glow target falls back to `rgba16float`.
**Do without**: multi-draw, bindless, ray tracing, mesh shaders, `subgroups` for anything but speed.
**New and worth watching**: `atomic-vec2u-min-max`, announced 15 December 2026 [7], allows drawing tiny triangles in compute. By a commit in Dawn, Metal has it from Apple 8 on Mac, so an M3 should. Not in the first version.

#### Finding faults and timing
- Timestamps round every pass, only with `?gpu=1&times`: asking for them costs 3 ms a frame on an M3 Pro (35.5 against 38.5 ms, four rounds by turns). `times()` gives each pass what it adds after the end of all that ended before it (`shares` in `frame.ts`), and `card`, their sum: how long the card was busy with the frame.
  The card works on several passes at once and a stamp pair spans the waiting, so until 31 December the numbers were wrong: added up they came to four or five times the frame. Bloom read 40 to 120 ms and costs 0.2, `ground map` 400 to 900 and costs up to 100 on a busy computer, 5 on a free one. It ran seldom and was evened out by a tenth each time, so it seemed to grow; it only crept up to its false value. Do not compare older times of passes with new ones.
  On a ride of 5 minutes, about 2 km, in Lehtisaari on Ultra (1500 × 855, nothing else on the computer) frames took 30 to 45 ms in the middle and none over 0.2 s. Back at the start they took 53 ms instead of 37, for 43 blocks from the ride were still drawn: hence no blocks from earlier in `SPREAD`. Other browsers on the same card make everything up to ten times slower: measure with `ALONE=1`. Chrome rounds them to 0.1 ms unless "WebGPU Developer Features" is on [8].
- `uncapturederror` and compile messages go to `console.error` beginning with "Shader Error", so `tools/look.mjs` fails on them as it does now.
- `?show=normal|matter|glow|motion|cluster|kind|probes|ring`. An unknown material is drawn magenta and named once in the console.
- WGSL lives in `.wgsl` files joined by a small `#include`. A test checks each joined text in headless Chrome: today neither types nor tests see shader faults (AGENTS.md:100).

### 3. The seam

Builders keep returning `THREE.Object3D`. Two new files know neither WebGL nor WebGPU.

```ts
// src/draw/kinds.ts: what a material is, by name. Called where the material is made, one line each.
export interface Row { colour?: string; rough?: number; metal?: number; layer?: number; flags?: number; own?: Float32Array }
export function named<M extends THREE.Material>(m: M, kind: Kind, row?: Row): M;
export function kindOf(m: THREE.Material): { kind: Kind; row: Row } | null;

// src/draw/drawing.ts
export interface Held { readonly bytes: number }                   // still things, on the card
export interface Live { stale(): void }                            // things whose places, count or bones change
export interface Drawing {
  readonly name: 'webgl' | 'webgpu';
  ready(): Promise<void>;                                          // enough for a first picture
  /** Take a still tree of shapes. Its arrays are empty afterwards. */
  take(root: THREE.Object3D, o: { at: [number, number]; block?: string; mirrored: boolean; small: boolean }): Parts<Held>;
  show(h: Held, on: boolean): void;
  drop(h: Held): void;
  live(root: THREE.Object3D, o: { mirrored: boolean; small: boolean }): Live;
  fields: Fields;
  quality(q: Detail & { shadow: number; reach: number }): void;
  resize(w: number, h: number, outW: number, outH: number): void;
  frame(f: Frame): void;
  picture(): Promise<ImageBitmap>;                                 // for reports
  times(): Record<string, number>;
  dispose(): void;
}
/** Maps drawn or worked out from the world. */
export interface Fields {
  ground(classes: THREE.Object3D, on: boolean): void;              // GroundMap
  land(d: MapData, mid: [number, number]): Parts<() => void>;      // SkyView, Bounce, heights for grass
  roofs(o: THREE.Object3D, on: boolean): void;
  lamps(spots: readonly Spot[], half: number, mid: [number, number]): void;
  bores(list: readonly Bore4[]): void;
  shore(s: Shelter): void;
  press(stamps: Float32Array, count: number): void;                // Tracks
}
/** All that changes from frame to frame; today it is spread over Post, Sky, Town and Game. */
export interface Frame {
  camera: THREE.PerspectiveCamera; cut: boolean; time: number; dt: number;
  look: Look; weather: Weather; sun: THREE.Vector3; aurora: number;
  waterLevel: number | null; wakes: readonly Wake[]; paddlers: readonly (readonly number[])[];
  headlight: { at: THREE.Vector3; to: THREE.Vector3; power: number };
  focus: { at: number; blur: number }; dark: number; bank: number; bike: THREE.Object3D | null; rollers: readonly Roller[];
}
```

**As built (30 December 2026).** What stands in the code goes before the sketch above.
- `src/draw/frame.ts` has `Frame`, `Fields`, `Press`, `Wake` and `Roller`; `drawing.ts` passes the first two on. `Game.picture` is the only place that fills a `Frame`, right before it is drawn; `Post.render(stage, frame)` and `Drawing.frame(frame)` get the same one. It is good for that picture only: copy what has to last.
- More than planned: `hour`, since the whole sky depends on it alone; `relit`, for when the clock jumps; `scene` and `plants`.
- WebGL takes from elsewhere only what it made itself: its painted sky, the rings of shadow, its waves, and the maps in `Maps`.
- `src/world/maps.ts` (`Maps`) is WebGL's side of `Fields`. `Town.tell` lets every listener know: `Maps` first, then `drawing.fields` where there is one, so both can run side by side. `land` is worked out by each in turn, and all put theirs in place in the same frame.
- `Tracks.update` only works out what is to be pressed (`Press`); drawing it is the listener's part, once a frame.

Still pushed past the seam, and so to be taken from `Frame` by a kind that needs it:

| Number | Set by | From `Frame` |
|---|---|---|
| Time of water, plants, grass, reeds, moored boats (`uTime`, `uAfloat`) | `Town.follow` | `time` |
| Street lamps `uLampOn`, lit windows (`facade.emissive`), bulbs, beacons | `Town.light` | `look.lamps`, `look.windows` |
| Lamps of cars, trams, boats; halos in mist | `Game.light`, `Life`, `Trams`, `Sailing` | `look.lamps`, `weather.mist` |
| Traffic lights by day and night (`uGlow`) | `Town.light` | `look.lamps`, or `row.live` |
| Sun for relief (`uSun`) | shares the vector of `Sky` | `sun` |
| Swap of trees and pictures, room before the camera (`swap`, `close`, `half`, `shade`, `room`) | `Town.show`, `Game.step` | `plants` |
| Relief and sharpness (`uDeep`, `uFine`) | `Game.apply` | not in it: by quality |
| Where the rough world dissolves | `RoughLand.update` | `row.live` |
| Reflected light, sky view | `Bounce`, `SkyView` | worked out from `Fields` |

**How today's pieces map**

| Today | Through the seam |
|---|---|
| `sending`, `reach`, `compiled` in `Town.build` (`town.ts:98-101`) | `yield* drawing.take(scene.group, …)` |
| `Town.unveil` and `gone` (`town.ts:156-163`) | `show`, and `drop` in `Quarter.dispose` |
| `Builder.mesh` (`ground.ts:427`), `Mesher.geometry` (`buildings.ts:86`) | Unchanged; the adapter knows their attribute names |
| `Nearby.onAdd` and its `drop` argument (`smallParts.ts:17-19`) | `take` and `drop`, no other change |
| `Batch.hold` (`plants.ts:106`), `Boulders`, `CarSet.end` | First `live`; later the whole list goes to the card and these fall away |
| `Life`, `Trams`, `Sailing`, bike, people | `live`; the adapter reads `matrixWorld`, `count`, bones and marked attributes each frame |
| `BlockScene.classes` and `roofs` (`blockDraw.ts:56`) | `fields.ground`, `fields.roofs` |
| `post.*` set by `Game` (`Game.ts:526-542`) | Fields of `Frame` |

**Rules of the adapter.** `LOD` becomes a distance on the thing. `layers` become flags (mirrored, thin). `customDepthMaterial` is ignored, as the kind has its own shadow shader. Attributes not known to a kind are an error with the kind's name.

**The switch.** `?gpu=1`, read in `Game.create` (`which.ts`). A canvas can have only one kind of context, so changing means a new canvas (a new `round` in `App.tsx`). `src/draw/webgl.ts` wraps today's classes without changing them. It is loaded with `import()`, as is `src/gpu/`, so that WebGL's changes to `ShaderChunk` never run in the other. If there is no adapter, the game stays on WebGL and says so.

**Three.** `three.core.js` is there but is not among the package's exports, so at the end an alias in `vite.config.ts` points `three` to `build/three.core.js`. Until then the import stays.

**Comparing pictures.** `GAME='http://localhost:5173/?gpu=1' node tools/look.mjs …` already works, since the address is taken whole (`look.mjs:13, 24`). New: `tools/both.mjs` takes a fixed list of places with both, holds the clock still, and writes left, right and difference side by side. It prints, per picture, mean brightness, mean colour and contrast in a grid of 8 × 6 fields. Not pixel by pixel: grain and leaves never match. Proposed bounds: 4% in brightness overall, 8% in a field. A person or agent still looks at each pair at full size.

### Kinds

`src/draw/kinds.ts` has the list, with names for flags (`FLAG`) and layers (`LAYER`). Every material of the world is given its kind where it is made. `tools/look.mjs` fails when it meets one without; `KINDS=1 node tools/look.mjs …` prints what stands in the world, with the lists of corners each kind really gets. `kinds.test.ts` counts the places in the source.

**The row.** `kindOf(m).row` reads colour, roughness, metal, glow (linear, times its strength), varnish, nap, opacity, sidedness and picture from the material when asked, so they need no telling. `moves` marks those whose colour or glow changes while the game runs: ask again for each picture. `live` has the holders of numbers and pictures others change: read `.value` for each picture, never keep it. `own` is fixed.

**Corners.** `position` and `normal` always. `*` is one value for each piece (instance). A mesh with `instanceColor` gives its colour times that of the material. Lists a kind does not read may still hang on a shape, left over from joining: `aStuff` on `glass`, `uv` on `cloth`, `skin`, `plain`; leave them alone. `color` without a word below is the linear base colour. Skinned shapes have `skinIndex` and `skinWeight`.

**Code.** File and first to last line of the hook, as of 30 December 2026; look for the name if they have moved. All but `sky`, `cone`, `halo`, `decal` 0 and the unlit ones are Three's standard or physical material underneath, and go through the shared code below the table.

| Kind | Corners it reads | `flags`, `layer`, `own`, `live` | Code that makes its look | Pictures and lists it reads |
|---|---|---|---|---|
| `plain` | `skin…` on people | flags `light`: colour × instance colour is light, unlit, without the film curve's shoulder; `night`: `own` = light it gives [r, g, b] at full street lamps, × `uLampOn`; `film`: `own` = [strength, refraction, thickest in nm] | None, but `padelDraw.ts:57`, `platformDraw.ts:134` (glow × `uLampOn`) | None |
| `ground` | `aClass` (surface, `SURFACES` in `surfaces.ts`), `aBed` (three shares of 1; missing means 0. Walls of class 18: which stone, its shade, then 64 stone, 90 mortar or 115 gap of 255. Third = 1: bottom of the sea, with the shares of sand and rock, the rest gravel. On the sea's own meshes it has 4 numbers, the last unused). As instances: loose stones, which take no map | None | `surfaces.ts:98` to the end of the function: `blocks`, `lot`, `lots`, `repairs`, `green`, `greenColour`; `BUMP` `:69`, `GREEN_GLSL` `:79`; `EDGE_GLSL` (`around`, `border`, `broad`, `frayed`, `mapped`; `groundMap.ts:18`); `TRACKS_GLSL` (`tracks`, `dentAt`; `tracks.ts:13`); `SURFACE_GLSL`, `LUMP_GLSL`, `SHADED` (`textures.ts:334-385`) | `uColour`, `uRelief` (arrays), `uLumps`, `uNoise`, `uGroundMap` (array), `uTracks`, `uColours[21]` |
| `facade` | `color`, `aWall` (metres along, metres up from the floor, width of a bay, height of a storey), `aStyle` (`STYLE`, then texture + 16 × era + 64 × part, then a seed; read flat) | `moves`: `glow` is how many windows are lit | `buildings.ts:615` to the end of the function: `weather`, `drips`, `office`, `venue`, `gallery`, `hall`, `room`, `somebody`, `sunIn`, `rect`, `rnd`; `SURFACE_GLSL`, `BUMP`, `SHADED` | `uColour`, `uRelief`, `uNoise`, `MIRROR` |
| `prop` | `color`, `aStuff` (roughness, metal, how it ages: 1 to 3 wood along x, y, z, 4 zinc, 5 paint, 6 hull, 7 cloth, else plain); `aThin` (from the middle of the bar to here) with `bars` and `veil`; `aHome` with `home` | flags `world`: no splashes from the ground; `afloat`: sways, phase from the instance's place; `bars`, `veil`: see `thin` below; `home`: gone where nearer than `live.uEye.z` to `live.uEye.xy` | `propKit.ts:40-90` (`grit`, `cloud` in `NOISE_GLSL` `:34`); `thin.ts:15-41`; `parkedBikes.ts:128` | `veil`: `uSeen` |
| `rail` | `aThin` | flags `bars`, `veil` as for `prop` | `thin.ts:15-41` | `veil`: `uSeen` |
| `leaf` | `color`, `uv`, `aSoft` (1 leaf, 0 wood), `aBark` (round, up, bark of `BARK` or length of the spray, radius, below 0 on trunks); with `twigs` also `aRows`* (first row in the table, number of rows), `aFoot` (foot of the leaf, how much it grows as others go) | flags `fine`: near model, else it fades out for it; `twigs`: `position` is one twig, its place comes from `uTable` | `plants.ts:54-86` (`dots`, `MELT`, `UNDER`, `SHADE`, `ROOM`, `GRAINY`), `:228-247` (`hook`), `:253-358`; `asFine`, `asPicture`, `shades`; `THROUGH_LEAVES` (`sunShadow.ts:65`) | Leaf atlas `map`, `uFacing`, `uTable`, `uColour`, `uRelief`, `uLumps` |
| `bark` | Not used: wood is the half of `leaf` with `aSoft` 0 | | As `leaf` | |
| `treePicture` | `uv`, `aModel`* (which model), instance colour | None | `plants.ts:360-412` (`spot`, `ownWay`), `hook` `:225` | `map` (8 views a model), `uDirection`, `uBack` |
| `grass` | `position` (side, height along the blade, which blade of the tuft), `aSquare`* (first cell). No other places: a blade is `gl_InstanceID` | `own`: step, from, to, step of the first ring, cells across the ring, cells across a square | `grass.ts:104` to the end of the function (`byMouth`, `fineAt`, `groundAt`, `h1`), `GREEN_GLSL`, `EDGE_GLSL` | `uHeights`, `uFine`, `uCutAt`, `uCuts`, `uNoise`, `uGroundMap`: square of 2 km round `uMid` |
| `reed` | `color`, `aSide` (sideways, so that far stalks stay visible) | None | `reeds.ts:70-90` | None |
| `cloth` | `uv` on `bib` and `tape` | layers `jersey` (moves: dyed anew), `bib`, `tape` | `bikeModel.ts:58-92`, `SHEEN` above it | None |
| `skin` | `skin…` | `own`: colour of the hair [r, g, b], beard | `bikeModel.ts:101-122`; `head.ts:186-243` (`paintSkin`, `paintFace`, `hairline`, `scalp`, `crease`, `SOFT_SKIN`) | None |
| `hair` | | None | `head.ts:249-258`, `HAIR_LIGHT` `:244` | None |
| `person` | `aPart` (part of the body, share along it), `aMoved` (from the pose it was sculpted in), `skin…` | `live`: `uCol` 13 colours by part, `uKind` (pattern, top, bottom, gloves), `uFace` (beard, woman, age, hair back), `uSeam` (seam of the sleeve), `uEye` (shut, where they look) | `person.ts:380-472`; all of `head.ts:186-248` | None |
| `figure` | `color`, `aPart` (0 skin, 1 hair, 2 clothes, 3 shoes), `aSkin`*, `aHair`*; passengers also `aLegs`*, `aWho`* (long hair, a number of their own) | flag `passenger`: `own` = [leaning], `live`: `uLamps` light in the tram, `uIdle` clock | `driver.ts:38-41`; `passengers.ts:54-79` | None |
| `unseen` | | Casts shadows only: the rider's own head, bags of walkers | None | None |
| `bird` | `color`, `aLook` (roughness, metal). Gull: `aFlap`*. Others: `aPart`, `aPose`*, `aMove`*, `aMark` (`waterfowl.ts:105, 130`) | flag `gull`. Others `own`: pivot of the head [3], of the neck [3], length of the inner wing, rows of feathers to a metre and round the body | `life.ts:598-601`; `waterfowl.ts:130-158` (`nod`) over `cars.ts:110-118` | None |
| `carPaint` | `aPlain` (0 paint, else bare parts), instance colour | `layer`: first of four pictures of lines. `own`: grip [4 numbers of `grip`], axles (3), radius of a wheel | `cars.ts:30-78` (`nearLine`, `speck`) | `uLines` (array), clear coat with `MIRROR` |
| `carPart` | `color`, `aLook` (roughness, metal; third: light, or 1 paint, 2 saddle on bicycles); `rolls`: `aHub` (middle of the wheel z, y; or stroke of a letter, -1), `aRoll`* (turn, lamps, plate, steering); `painted`: `aPaint`*, `aSeat`* | flags `rolls`, `painted`, `worn` (rain streaks and verdigris) | `cars.ts:81-97` (`rolled`, `stroke`), `:110-118`; `parkedBikes.ts:47-53`; `monuments.ts:170-190` (`hash3`, `soft3`) | None |
| `tram` | `aPart` (`tramInside.ts:46`), `aDoor`, `aTram`* (`trams.ts:116`) | flags `end`: the part with a cab; `pane`: glass only, premultiplied. `live.uTramNight` | `trams.ts:60-135` (`tramLook`, `tramGrain`) | None |
| `sign` | `uv`; `lit`: `aGlow` | flags `plate`: cut at 0.5, aluminium behind; `lit`: picture × `aGlow` × `uLampOn`; `on`: `glow` × picture, always | `signs.ts:119-126`; `platformDraw.ts:135`; none for the rest | `picture` |
| `signal` | `color` (the lit lens) | `live.uGlow`: how bright | `signals.ts:226-229` | None |
| `boat` | `color`, `aMore` (1 sailcloth, 1 lit window) | `live`: `uGlow` of the windows; `uSunAt`, `uSunIs`: sun through the sails | `sailing.ts:123-141` | None |
| `mat` | | layers `line`, `turf`, `dyed`, `rubber`, `pitch`. `own` of the first three: height and power of masts, then x, z of each. `pitch`: height, power, then x, z of its four masts, then its lines | `mats.ts:73-96` (`TURF`, `PILE`, `DYED`); `north/kentta.ts:50-97` | None |
| `platform` | `aAt` on `paving` (`platformDraw.ts:20`), `color` on `concrete` and `wood` | layers `paving`, `concrete`, `wood`, `poolside` | `platformDraw.ts:35-56`; `skateDraw.ts:62-75`; `ponds.ts:28-38` | None |
| `decal` | `contact`: `uv` (metres from the middle), `aEdge` (half its size); `ruts`: `aRut` | layers `contact` (`own`: how dark, how soft; flag `instanced`), `ruts` | `contact.ts:11-18`; `north/lot.ts:31-42` | None |
| `glass` | `tinted`: `color` with 4 numbers | flag `tinted`: colour is the tint, mirror added (premultiplied). Else `alpha` and `colour` | `cars.ts:100-105`; none for the rest | `MIRROR` |
| `water` | `brook`, `tiled`: `aRun` (metres along the flow or the pool, across) | layers `pond`, `pool`, `brook`, `tiled` (`own`: axis x, z; width, depth, length) | `ponds.ts:9-25`; `brook.ts:35-50`; `north/didrichsen.ts:235-253` (`net`, `ripple`) | `STILL_WATER`, `STILL` (`waterMirror.ts:24`): `uStill`, `uStillDepth` |
| `wire` | `uv` in metres | layers `welded` (`own`: spacing [2], thickness [2] of wires), `net`, `orange` (`own`: mesh [2] in metres, half a cord [2] in shares of a mesh) | `thin.ts:52-73`; `north/kentta.ts:104-111`; `north/lot.ts:63-70` | None |
| `cone` | `uv`, `aPower` | None. In the world's places, added to the picture | `beams.ts:28-36` | None |
| `halo` | `aSpot`* (place, size), `aTint`*. `position` is a card that faces the eye | None. Added to the picture | `beams.ts:39-46` | None |
| `hedge` | | `own`: how strongly it is speckled | `props.ts:531-543` | `uNoise` |
| `flower` | `color`, instance colour | None. Sways by its height | `flowers.ts:190-200` | None |
| `farShore` | `color`, `aYard` (1 among houses), `aKin` (green above 0 or paved below, strongest at the edge of the world's own ground) | None | `farShore.ts:158-185` | `uNoise` |
| `roughLand` | `beyond`: `color` | layers `map`, `beyond`, `bridge`. `live`: `uSkGone`, `uSkGrid`, `uSkFrame`: where it dissolves for real blocks; `map` also `uSkMap`, `uSkBox` | `sketchDraw.ts:45-78` (`going`: `skGone`), `:85-92` | `uSkGone`, `uSkMap`, `uSkNoise` |
| `roughHouse` | `color`, `aRow` (metres along, metres up; below 0 on roofs), `aHouse`, `aHung` | `live` as above | `sketchDraw.ts:45-78`, `:126-132` | `uSkGone` |
| `roughTree` | `uv`, instance colour | `live` as above | `sketchDraw.ts:45-78`, `leafy` (`tufts`, `tuftAt`) | `uSkGone` |
| `sky` | | None. A ball round the eye | `sky.ts:235-279`, `SKY_LOOKUP` `:20` | `uSky`, `uAurora`, moon, stars |

**Under all of them** (all but unlit ones), put in by `Lamplight.reach` or as changes to Three's own pieces:

| What | Where | Reads |
|---|---|---|
| Street lamps, light in underpasses | `lamplight.ts:16-56`, `inBore` | `uLampMap`, `uLampOn`, `uBoreAt`, `uBoreSize` |
| Sky view, bounced light, mirrors of the frame before | `skyView.ts:19` (`SHUT`), `:53-187` (`PARS`, `MIRROR`, `LIGHT`) | `uSkyView` (array), `uSkyLand`, `uFlowR/G/B`, `uLast` |
| Shadows of the sun in rings, of clouds and leaves | `sunShadow.ts:18-150` | Three rings, `uPlaceAt` |
| How much of the light is the sun's, in alpha (`notSun`), and the helmet's lamp | `post.ts:16-29` | None |

**Inside `ground`** (`skin()` and what follows it in `surfaces.ts`; numbers of `SURFACES`). Each point is painted once by its own class, and again by its neighbour's within a ragged border.

| Surface | Lines | What is special |
|---|---|---|
| All | 121-146, 147-160, 278-289 | `repairs`, `lots`, `blocks`; layer by `LOOK`, relief larger than stones (`lump`); axes: from above, east or south, two of them blended |
| 1 road, 13 yardAsphalt | 161-171, 330-337 | Oil, new asphalt, patches, cracks; wheel tracks, damp hollows |
| 16 paint, 17 rubber | 172-177 | Paint worn off the stones |
| 0 yard, 6 lawn, 7 meadow, 11 plants, 14 reed | 178-184 | The shared green (`uColours`) over the blades of the picture |
| 8 forest | 185-186 | Litter and needles |
| 9 rock | 187-208, 361-376 | Granite, crystals, black streaks, algae, lichen, moss; then broken faces, only with `uDeep` |
| 12 kerb | 209-223 | Rain streaks; upright: granite courses at sea level, cast concrete above |
| 18 fieldstone | 224-238 | By `vBed`: stone, mortar or gap |
| 19 rendered, 20 brickwork | 239 | |
| 3 cobble, 5 gravel, 10 sand | 240, 241-249, 250-271 | Shore pebbles; wet line, weed, prints and tyre tracks (`uTracks`) |
| Sea bed (`vBed.z` 1) | 290-305 | The two commonest of sand, rock, gravel |
| Borders | 306-360 | `around`, `border`, `frayed`: earth, grit, leaves, trodden middle of gravel |
| Waterline | 378-388 | Lichen and weed on stone, damp ground |

**Inside `facade`** (`buildings.ts`; `kind` is `aStyle.x` as in `STYLE`, `tex` and `part` come from `aStyle.y`).

| Style | Lines | What is special |
|---|---|---|
| All | 842-876 | Axes on the wall, layer of `textures.ts` by `kind` and `tex`, shade of single bricks, undersides boarded |
| 4 roof, 5 tile, 9 sheet | 877, 934 | |
| 6 balcony | 878-888 | Water marks; glazing in panes, some lit |
| 7 metal | 889 | `tex` 1 is a lamp |
| 10 timber | 890-898 | Grain, cracks, knots; `tex` 1 new boards |
| 8 glazed | 899-933 | `tex` 1, 2: gallery (`hall`, `gallery`); 3: coated office glass (`office`); 4 and up: furnished rooms (`venue`); else glass between posts |
| 1 home, 2 work, 3 shop: the wall | 935-971 | Panels, cast concrete, `weather`, cellar windows |
| The same: windows | 972-1031 | Opening by `era`, reveal, frame, sash, `room` or `venue`, curtains, nets, plants, glow |
| The same: round the window | 1032-1048 | Sill and its marks, bricks on end, painted surround |
| Light | 1051-1058 | Roughness of glass, tilt of panes, tint of coated panes, `gGlow` |

**Not kinds.** These paint pictures for the others or change the finished one, and do not stand in the world: `textures.ts`, `groundMap.ts`, `tracks.ts`, `aurora.ts`, `bounce.ts`, `air.ts`, `skyView.ts`, `waves.ts`, `waterMirror.ts`, `post.ts`, all but the ball in `sky.ts`, and the painting of trees in `plants.ts:415-450`. `customDepthMaterial` (trees, rough world) belongs to its kind. `slim.ts`, `treesAhead.ts` and `block.worker.ts` make one each that is never drawn.

### 4. Order of work

| Step | Content | Check |
|---|---|---|
| 0 | Count triangles, bytes and materials per block today; read the M3 Pro's limits and features | Table in this file |
| 1 | Seam: `src/draw/`, `named()` on every material, WebGL behind it | Same pictures as before; all tests pass |
| 2 | Core: device, heaps, packing worker, adapter, cluster drawing, frame list, times, `both.mjs` | A block in plain grey, right shape, no page fault over 10 min of streaming |
| 3 | **Trial block** (below) | Its numbers; choices fixed here |
| 4 | Parts side by side (below) | Each by `both.mjs` at its own places |
| 5 | Whole world: streaming, jumps, memory, Low to Ultra | Ride across the world; memory back to where it was |
| 6 | Nothing missing: every row of section 1 ticked | Eight hours of the day named in AGENTS.md:80, all sights |
| 7 | WebGPU is the standard: `STANDARD` in `src/draw/which.ts`. WebGL stays as it is for machines without a full adapter, and takes over by itself where WebGPU cannot start or loses the card twice (if both came within two minutes, Chrome makes it wait that long, and the game says so); it gets no new looks, and may fall out of step | `?webgl` asks for the old one; `__tests__/which.test.ts`; a start without WebGPU, one that fails and two lost cards all end in a game that runs |
| 8 | Looks: ~~voxel light~~ (tried, see "Reflected light"), blocks to 2-3 km, denser woods, "Maximum" | Owner |

**Step 6: the sweep.** `node tools/sweep.mjs folder` starts each renderer once and goes with both through some 480 places of the whole world, about 1300 pictures each, then writes `index.html` with all pairs, the worst first. `tools/places.ts` finds the places by rule: all sights and starts, and a few of every kind of thing. About three hours for all; it goes on where it broke off, and `ONLY=` and `FIRST=` take a part.
Numbers only sort the pairs. Look at the worst, and at some taken evenly from the rest. `node tools/film.mjs folder` films a ride, a wood, a walk and jumps with both, for what no still shows. The hour and the drawing size are held (`HOUR`, `QUALITY`, `FLOOR`, `RATE`): with a running clock, or a picture made smaller on a busy machine, the two cannot be compared.
On Low the frames are blended at the page's full size too, though never finer than one point of the page (`Game.apply`): in motion near trees are then as sharp as on Ultra (mean step between neighbouring points 8.5 against 8.3 in crowns, 4.7 against 4.9 at a railing). At 1920 × 1080 the pass alone, with `&floor`, takes 0.89 ms instead of 0.60 on the owner's Mac (M3 Pro, nothing else running; surfaces take 3.7 there and light 0.9) and 12 MB more; no weaker card has been measured. On Medium, when the game has come down to three quarters of the points (1440 × 810 on a page of 1920 × 1080), it takes 0.86 ms instead of 0.51, of some 15 ms for the whole picture. Both ways of timing agree within 0.02 ms: recording the pass a hundred times over and waiting for the card (Low), and `&times`, which gives each pass only what it adds (Low 0.91 and 0.61). These times are from before the past was read with Lanczos (13 readings instead of 5; see "What riding costs"): since then the pass takes half as much again (0.118 and 0.124 ms against 0.181 and 0.189 on the small scene of `tools/picture.mjs`, by turns with nothing else drawing); at full size that has not been measured anew. From before is also what follows: a tighter clamp of old colours, or each point's own distance instead of the nearest, gives nothing one sees, or combed edges.
What smeared the nearest trees was the change from tree to picture: on Low it lies 17 m off and took 4 m of road, so trees along the road were always two layers of changing grain that five frames cannot even out. There it takes a metre now (`melts` in `lean.ts`); the films show no more jumps than before, or than in WebGL. Medium and above change further off and slowly, as before.
Near crowns on Low let less of what is behind them through than in WebGL (14 % of the points against 26 beside a birch), at rest as in motion, so it is not the blending: WebGL's Low lets Three thin every leaf by its alpha, while WebGPU follows the way of Ultra on every quality, and there both agree (6.7 and 6.5 %). Riding closes one or two points of a hundred, in both.
Near crowns on Low were up to twice as bright as on Ultra, and as their own pictures 17 m off, so each tree along the road turned pale at a stroke: a crown there has few, large cards and no sky view, so nothing kept the light from its leaves. The crown as a whole gives the shade now (`LOW_SUN`, `LOW_SKY`, `LOW_WOOD` in `kinds/leaf.wgsl`), from which way a leaf hangs in it. Picture against tree at the change, over 23 kinds in sun, under a cloud and at 20.7 h: 0.73 to 0.98 before, 0.93 to 1.06 now. WebGL's Low has the same jump and stays as it is.
Spruces had gaps through which the sky and the bare pole showed, in both renderers: each twig was one flat card, nearly level, seen from its edge. Against open sky the middle model covered 0.82 to 0.87 of what the tree with real needles does, its picture 0.74 to 0.90. Twigs of spruce have two crossed cards now (`grow()` in `crowns.ts`), pines on Low and Medium too, which had them on High already, with half as many twigs there so that the triangles stay the same. Spruces cover 1.01 to 1.03 and their pictures 1.01 to 1.09 (Ultra, 30 to 150 m). Picture against near tree where they change, by cover: spruces 0.96 on Low, pines 0.86 to 0.95 on Low and 0.97 to 1.06 on Medium (up to 1.23 before). Other kinds have no flat twigs.
After the small shadows were put right (`hollow.wgsl`), pictures of all 23 kinds were too dark, by 3 to 12 % in sun and 6 to 18 % under a cloud: they had been judged beside trees which those shadows darkened too much. One cause, one mend: pictures took 0.70 of the sky's light and take all of it now (`s.open` in `treePicture.wgsl`, the same in `plants.ts`); only on Low, which has no small shadows, 0.70 stays. Besides, `EVEN` of the spruces and `LOW_PINE` in `leaf.wgsl`. Brightness of the picture against the middle model it takes over from, on Ultra: 0.97 to 1.02 in sun, 0.95 to 1.03 under a cloud, all kinds. Against the tree with real leaves, as `tools/alike.mjs` counts it: 0.93 to 1.01 and 0.90 to 1.01; samples on Medium 0.97 to 1.07, on Low 0.96 to 1.06, in WebGL on Ultra 0.91 to 1.01.
Trunks in the pictures were 10 to 35 % darker than on the trees, and the wrong colour: birches grey, pines without their red. Two causes, neither the light deep in the crown nor the normal. The painter took bark from the old grey strip of `foliage.ts` times the colours of the model, which the bark close by (`bark*` in `textures.ts`) never used; and it multiplied the sky that a crown takes from its own trunk into the colour, so that sun was lost too. Now `barkOf` in `paint/trees.wgsl` (the same in `photograph` in `plants.ts`) has the mean colours of those layers by kind and height, a thin trunk no longer mixes with the dark ground of its picture (`halved`), and the colour a tree's leaves have of their own stays off its wood. On Low `LOW_WOOD` had made the near trunks of pines as dark as those pictures were: trunks have `LOW_TRUNK` now.
Trunks by themselves, picture against middle model, each colour, lower and upper half, at 13.6 h in sun and under a cloud: birch 0, pine 3, alder 1 and leaf 4 lie between 0.89 and 1.10 at 30, 60 and 120 m, in both renderers, and on Medium at 27 m. Of all kinds at 60 m on Ultra only some upper halves are further off: leaf 0, leaf 2 and apple 0 up to 1.15, and the blue of birch 1 and 4 under a cloud (1.13, 1.18). Crowns there: 0.92 to 1.06. `alike.mjs` measures trunks apart from crowns since then.
Crowns far off were measured up to a quarter too dark beside trees with real leaves, and that of pine 3 too bright close by. Three causes, the first in the measuring:
- `alike.mjs` measured the trees with leaves too bright from 90 m on: leaves fall between the points of the widest ring of shadows, so those crowns lay in no shade of their own. It now lays the middle ring where the trees stand (`near` of the rings). Casting their shade from their picture is no way out: the half of the crown before that card gets none (10 to 15 % too bright).
- In the smaller copies of a picture leaves are mixed with its dark empty ground. `filled` in `treePicture.wgsl` takes that out again by how much is covered, as far as those copies are read; at the finest the dark stays, for it stands for the depth of the crown and `EVEN` is fitted to it.
- Where pictures begin close by, on Low and Medium, one looks up into the crown and sees the shaded undersides of its branches, which a picture painted from straight ahead has not: `BELOW` darkens leaves seen steeply from below. That, and not the colour of its needles, made pine 3 too bright there.
Crowns now, picture against real leaves (on Low and Medium against the middle model), sun and cloud at 13.6 h, in our renderer on Ultra: 20 of 23 kinds 0.94 to 1.03 at 120 m; birch 0, leaf 4, pine 3 and alder 1 1.00 to 1.07 at 60 m and 0.91 to 0.96 at 250 m, birch in sun 0.86 there. Six kinds on Medium at 27 m 0.96 to 1.08, on Low at 17 m 0.98 to 1.02. WebGL, the same four: 0.94 to 1.03 at 120 m, 0.97 to 1.06 at 60 m.
Spruces close by looked like bottle brushes on orange sticks, in both renderers: a twig was a few thick tufts round a thick stem. Now it is a flat spray (`twigShape()` in `crowns.ts`): a thin grey-brown stem in last year's darker needles, side shoots of differing length on both sides, this year's ends lighter, bending down. A bough that keeps less than 45 % of its twigs goes altogether, or its bare side twigs stood out of the crown like a rake. With real needles such a tree has 262,000 to 290,000 triangles on High and Ultra, 108,000 to 119,000 once half the needles are left out; Low and Medium never draw them and keep their counts. A first try with 860,000 was no better to look at.
From 24 m on, where cards take over from needles, such a crown was pale gauze without boughs, though its mean brightness was right. Three causes, all from the sprays being open: needle cards fade out softly in their small copies (good for the tufts of pine; spruce has edges now, `DENSE` and `spray` in `leaf.wgsl`, the same in `plants.ts`); their shade was asked of the bare alpha, which falls under the threshold in those copies, so hardly any fell into the crown (`holes`); and the empty ground of their cells was light grey, which the copies mix in (`foliage.ts` fills it with the needles' own mean colour).
Judge cards not by brightness alone: at the same points of the crown, cards against needles at 25 m, all lights, spread of brightness 0.95, fine contrast 0.85, sharpness of the outline 0.87 (0.97, 0.84 and 0.77 as gauze). With the shade right, one factor does for the pictures in sun and under a cloud.
Far spruces still read as broad-leaved trees then: round clumps, a pale pole from foot to tip, too yellow. Brightness and cover had been about right all along, so look at a layer as painted beside the needles painted from the same side before changing numbers. The causes:
- Cards painted small close up into clumps without direction. Painted from all their needles the sprays hang and have a fringe.
- `treePicture.wgsl` cut the cover of a point at one value, which rounds every outline. Of spruces (`SPRUCE`) it counts as it is, spread over the frames; Low blends no frames and cuts, at a lower value.
- The trunk shows where the model has gaps, close by in the shade of the boughs. `under` in `trees.wgsl` and `BOUGHS` in `plants.ts` (WebGL too) paint that shade, for spruces alone: other trunks wear the same bark.
- Light sent on through leaves was tinted as for broad leaves.
- On Medium and Low the few large cards stood 3 % higher than the tree, which shrank as its picture took over: `cards()` in `crowns.ts` starts them lower (`grown.test.ts`).
Spruce 0, picture against needles at 60 m on Ultra, red, green and blue: 0.96 to 1.09, by sun, cloud and at 6.75 and 20.35 h; fine contrast 0.95, outline 0.99, cover 0.99 (cards 0.95, 0.98, 1.00). At 120 m 0.90 to 1.04. On Medium (27 m) and Low (17 m) the few cards are darker than a whole crown, so the picture takes 0.85 there: 1.04 and 1.03 on average over sun and cloud, 20 % too bright on Low against the sun. The pictures shimmer less than before, at rest and in motion. What did not help: cards painted four times as large, grain at the outline, leaves at the rim left in.
Open: at 250 m even the moved ring has points of about 11 cm and the small leaves of birches still fall through, so that its real crown is measured too bright; how much of the 0.86 that is, is not known.
Open: with the low sun behind them (20.7 h, on Ultra) pictures of trees were 1.06 to 1.17 times as bright as the trees, in every kind (since the mend above 0.95 to 1.10); one factor for a kind (`EVEN`) cannot mend that, as by day and under a cloud they agree.
Result of the last sweep (31 December 2026, commit 0450a74, Ultra, M3 Pro only): 1286 pairs of 482 places, none over the limit (score 1: 4% in the mean, 10% in a field or a quarter of the squares in another colour), the worst 0.52; the card refused nothing. It led to one more mend: broad leaves no longer lean over the edge of paths (`grow.wgsl`).
Two things make pairs differ that are no fault: exposure carries a little of the place before along (up to 2%, alike in both, so take both with the same list), and from the air WebGL keeps 60 blocks of earlier places beyond 1 km, WebGPU kept 30 then and keeps none now.
For map work: the rough world has the shore of Laajalahti elsewhere than the blocks, land where they have water. Seen from 400 m over (-3899, -2247) towards the north-east.
What it found lives on in the code: panes keep the colour behind them and the colour they mirror apart (`glazed()` in `src/gpu/lib/surface.wgsl`); what reads the depth of the picture is drawn with the glass (`behind` in `kinds/table.ts`); rails, girders and padel cages take shadow in WebGL too; panes of trams count as the nearest thing for small shadows (`pane` in `kinds/table.ts`), or the inside is darkened twice; `smooth_` wraps round, so a picture that ends at its rim must be clamped (`inside()` in `roughLand.wgsl`).
Not mended: car windows in WebGL hide small shadows in the cabin, bowls of hanging lamps show only a sliver there, and a few edges are lit as if seen from behind. The rider's glasses are purple all over in WebGPU and dark below in WebGL, which leaves the film out of the light it mirrors from the ground: WebGPU is right. Drawing calls on whole sheets that lay two colours in one plane are many, most of them inside walls; nobody has gone through them by eye.

**Step 4: who owns what.** All may read `src/gpu/core/` and `src/gpu/lib/*.wgsl`; only the core's owner changes them.

| Agent | Files | After |
|---|---|---|
| A core | `src/gpu/core/`, `src/draw/`, `frame.ts` | 1 |
| B ground | `ground.wgsl`, `surfaces.ts`, `groundMap.ts`, `tracks.ts`, mats | 2 |
| C houses | `facade.wgsl`, `rooms.wgsl`, signs, props, glass | 2 |
| D plants | `leaf.wgsl`, `treePicture.wgsl`, `grass.wgsl`, reeds, stones | 2 |
| E light | `light.wgsl`, shadows, sky view, probes, lamps | 2 |
| F sky and air | `sky.wgsl`, aurora, air, blurred sky | 2 |
| G picture | blending, bloom, meter, film, lens, wires | 2 |
| H water | sea, waves, ponds, mirror view | E, F |
| I who moves | skinning, people, bike, cars, trams, birds, boats | E |
| J afar | rough world, far shore | B, E |

B to G can run at once after the trial. H to J follow. The names `ground.wgsl` and so on lie in `src/gpu/kinds/`, passes in `src/gpu/passes/`.

**Trial block: contents.** One 200 m block of a finished sheet with a street, houses with home windows and at least one glazed front, a wood, lawn and bare rock, plus its eight neighbours so that shadows and hidden parts are real. Sky, one shadow ring set, light with today's sky view and bounced light, blending of frames, film curve. One walking person and one car, for motion. No water.

**Trial: numbers to measure**, each beside WebGL, on the M3 Pro and if possible on a strong Windows card, at 6 fixed places, 13.6 h and 20.7 h:

| Question | Measure | Decides |
|---|---|---|
| Cluster instances or written index lists? | G-buffer and shadow time, corners worked out | The cheaper one; under 10% apart: instances |
| Is laying depth first worth it? | G-buffer time with and without, in the wood and on the street | Kept if it saves on either without losing over 5% on the other |
| Is the G-buffer enough? | Share of pixels shaded for nothing (small triangles) in ground and houses | Over 40% wasted: visibility buffer for these two |
| Does streaming jerk? | Longest page-thread piece while 9 blocks load; upload MB a frame | Must stay under 8 ms (today's bar is 30) |
| Memory | Bytes a block, packed; total for 1 km; reckoned for 2 and 3 km | Page size, coarse version of blocks |
| Compile time | From empty cache and from warm | First picture must not come later than today's 1.7 s |
| Page-thread time a frame | Against today | Expected far lower; if not, the adapter is at fault |
| Do they look alike? | `both.mjs` | Light functions right before parts begin |

### 5. Risks, largest first

| Risk | Sign | What we would change |
|---|---|---|
| **The look drifts**: 3,100 lines and years of tuning by eye, with Three's own light formulas underneath | Field differences over 8% that nobody can explain | Copy Three's BRDF functions first, test them by numbers against WebGL on spheres, and only then port materials |
| **Tiny triangles**: leaves, grass and spokes make small quads dear, worst on the M3 | Wood takes over half the frame | Fewer leaves via pictures sooner; then visibility buffer; then drawing in compute with 64-bit atomics |
| **Memory at 2-3 km**: 3 km has nine times the blocks of 1 km | Packed blocks over 2 GB at 1 km | Coarse version of blocks beyond 600 m, made in the map build instead of the worker |
| **Two renderers for a long time**: new things must be drawn twice | Parts fall out of step | No new WebGL looks (already decided); new kinds only in `src/gpu/` |
| **Limits differ by machine** (storage buffers, attachments, buffer size) | Device request refused | Every ask has a fallback; step 0 lists the real ones |
| **Leaking light and lag** in probes and voxels | Glow through walls, slow change at a jump | Stay with today's block of points, which is good enough to ship |
| **Compile stalls** of ground and facade on Windows | Seconds without houses | Split by class: rock, walls and rest as pipelines of their own |
| **Skinning, wind and `equal` depth disagree** | Flickering holes | Lay depth first only for what stands still, as designed |
| **Lost device** | Black picture | Start once more in the same page, then WebGL, if need be after two minutes' wait |

**What would change the design as a whole**: multi-draw in Chrome without a flag (then real clusters with index lists), bindless textures (then a layer per material and larger pictures), or ray tracing in WebGPU (then it replaces the voxels).

### A page that was closed

On 1 January 2027 the tab crashed when the game was opened for the fourth time in it (Ultra, each time with a jump to the middle of Espoo). The card was idle; the tab's process had grown from 3.4 to 4.2 and 6.1 GB. Nothing ended a game when its page was closed, and two things outlived the page and kept all of it:
- `device.lost.then(…)`. When the page goes, Chrome puts whoever waits into a queue that never runs again. Emptying what the function knows is not enough, for through its module it still holds the rest. `hear()` in `src/gpu/index.ts` therefore feels the card's pulse once a second and asks for `device.lost` only when that fails. Tried by ending Chrome's process for the card: the game came back by itself after 4 s.
- `AbortSignal.timeout()` on the blocks' downloads, which runs on after the page.

Since then twelve openings in a row went well, and the tab levelled off at 7 to 7.5 GB. Open: why so much. After a forced clearing some 0.4 GB a page are still there for a minute or so and then go by themselves; without WebGPU it is under 0.1 GB. Snapshots of the heap show what holds them (`HeapProfiler.takeHeapSnapshot`, then the shortest way from a root). In dev the recorder waits for every order and so keeps closed pages too: measure with `&unrecorded`.

### The card hangs

On 30 and 31 December 2026 the graphics card of the owner's computer (M3 Pro, macOS 27.2.1, Chrome 159) was reset several times without anyone asking for it. **The cause is not known.** It happened with the new renderer and once with the old one alone, so the state of that computer, the system or the browser may be behind it as well: it had been up for five days with 12 GB swapped out. No other machine has been tried.

Standing still at one place (`rough-niipperi-from-the-air`, Medium, 13.6 h, `&floor` for the new renderer), with no other browser of ours unless noted:

| What drew | Seconds | Resets |
|---|---|---|
| New, copy of 8b98baa, each pass handed over by itself | 2,674 | 2: "firmware-detected lockup", `matter` was the oldest pass under way, after 317 and 2,036 s |
| New, the same copy, as the game draws | 2,049 | 1 lockup, 2 s after Apple's tracer had closed: counted neither way |
| New, the same copy, `matter` six times over | 600 | 0 |
| New, the same copy, `matter` split by pipeline | 1,200 | 0 |
| New, f68ff6a | 2,701 | 0 |
| New, f68ff6a, `matter` in seven passes, a WebGL page beside it | 2,293 | 1 of another kind: "MMU interrupt", culprit unknown |
| The same, alone; 882 s of it with the buffers of `matter` destroyed and made anew after every frame | 1,034 | 0 |
| Old (WebGL) | 2,701 | 0 |

Elsewhere, by rough count: 10 to 15 hours of the new renderer in tools (Ultra for the most part) with four resets: 30 December 23:55 (marked a victim), 31 December 03:25 on High, 17:14 and 17:15 at the place above; about 7 hours of WebGL with one: 31 December 21:20, "progress timeout", nobody else drawing.

- What these numbers can show: at one hang in some 3,000 s a quiet run of 2,700 s comes about two times in five. So neither the split nor the newer state of the code is shown to help, and `matter` stays one pass.
- Ruled out at that place: numbers that are not numbers in the frame's uniforms; the store for triangles running over (Metal System Trace shows no "Partial Render" there, though it does with 24 times the triangles); buffers and blocks coming and going (there are none); loops without an end (`shaders.test.ts`); a second program drawing beside it as a sure trigger (422 s).
- 1 January 2027, 03:47:16: once more, in a tool that goes through places and hours (14dbf25, Ultra, `wood` at [330, -613], on the way from 20.7 to 21.6 h, the thirtieth picture), a second page of the new renderer beside it, which was marked a victim. The report gives reason 9, "CDM Kill timeout", guilty_dm 3, signature 659. The reasons differ from hang to hang (2, 4, 9, 10), which speaks for no single pass.
  CDM is the part that runs compute. Of ours the longest by far is `sky view`, 5 to 8 ms in the frames that run it, then `thrown light`, 0.7 to 1.6 ms, `light`, 0.6 to 1.6, and `air`, 0.2 to 1.4 (M3 Pro, 1500 × 855, Medium to Ultra, one measurement at each of five places). That shows where to look first, not what was to blame: all are far below any time limit.
- 1 January 2027, 04:30:22: a third time that night, in the trial of coarse blocks (Ultra, a jump from Matinkylä to Lauttasaari with 334 blocks and 1.04 GB of shapes on the card, more than the game ever holds), about ten seconds after a page of `tools/alike.mjs` had been started beside it. Reason 9 again, "CDM Kill timeout", but guilty_dm 1 and signature 657. This page was marked a victim.
- 1 January 2027, 09:25:40: `tools/look.mjs` (Ultra, started 52 s before, still loading the world) and one more page of the new renderer that had started at the same time. Reason 9, "CDM Kill timeout", guilty_dm 3.
- 1 January 2027, 10:38:29: `tools/rough.mjs` (Ultra, its fifth place, blocks just changed for the rough view), tests of ours opening and closing browsers beside it. Reason 9 again, guilty_dm 2. So all four of 1 January are "CDM Kill timeout"; those of the days before were lockups, MMU interrupts and one progress timeout.
  Tried because of it: one page standing on Ultra while a second one starts, draws for up to 9 s and ends, 76 times killed in the midst of its work and 67 times emptied first, in 29 minutes: no reset. So neither two pages at once nor a page that ends is a sure trigger, and starts are not either. What the four have left in common: one page had just jumped, changed the hour or the blocks it shows, or was loading.
  Tried as well: 176 jumps among ten places with a change of hour each, 1.5 to 10 s apart, in 21 minutes on Ultra, other tools of ours beside it: no reset. The longest passes of compute anywhere in it were `sky view` with 12 ms and `thrown light` with 9, so nothing runs into a limit of time by itself.
- 1 January 2027, 12:24:18: a browser of ours was being ended after its work had gone well, and no other page of ours was drawing (the next started two seconds later and noticed nothing). Reason 9, guilty_dm 2.
- **A lead that did not hold: killing a browser in the midst of its drawing.** The system's log has each reset to the millisecond (`/usr/bin/log show --start … --end … --predicate 'eventMessage CONTAINS "GPURestartBegin"'`; plain `log` is zsh's own command; add `process == "kernel" AND`, or the search finds itself and looks like one more reset). At all five of 1 January a browser of ours ended 0.3 to 1.3 s after the reset, and it takes 0.3 s and more to end once told to. Our tools and tests ended 1,206 in those nine hours, one every 28 s, so chance is a poor explanation. In four of the five it may also be the other way round, for a tool whose page loses the card ends its browser; at 12:24:18 it was not.
  One reset in some 250 ends also explains why 76 kills in a row showed none. Since 13:10 that day `tools/gently.ts` ends every browser of the tools and tests: no new frames, half a second for the card, then a plain goodbye. If "CDM Kill timeout" stays away through the next thousand or two, that was it. The lockups and MMU interrupts of the days before came while a page stood still and drew: they are another matter, and none has come since 31 December 21:20.
- 1 January 2027, 14:23:58: reason 9 again, guilty_dm 2, and no browser was ending: two pages of ours drew on Ultra, `tools/rough.mjs` at Tapiola (88 s after its start, blocks standing) and `tools/weigh.mjs` between two jumps (185 s). Browsers were already ended gently by then, after 60-odd ends. So ending one is not the cause, or not the only one; `gently.ts` stays, for it does no harm.
  The recorder's first two lists: both pages got nothing back any more from about 0.45 s before the reset. So one piece of work stood still on the card, and was not simply long: the longest compute we have takes 12 ms. Under way just then were a whole ordinary frame of the one page, and of the other the sky (`sky halve`, `sky between`) with a frame of nine `ground map` passes and `thrown light`. Both were told they were victims.
  What now holds for five of the six of 1 January: two pages with compute at the same time. The sixth, 12:24:18, had one of ours, which was ending, and the system's own drawing beside it. A player has one page.
- 1 January 2027, 14:41:43, 14:48:21 (reason 9), 14:49:44 (an MMU interrupt and reason 9 at once), 14:53:22 (MMU interrupt): four more, each with two pages of ours drawing on Ultra, as far as the logs tell, one of them riding or jumping to a far place.
- **It can be brought about** (from 15:00 that day): two pages on Ultra, each jumping every 2 to 7 s, out of step with each other, among the six densest places of the world. The first two hangs below are MMU interrupts, with a page fault at 15:23 as well: the card read or wrote memory it may not. The third left no report, so its kind is not known:

  | Two pages side by side | Jumps together | Hangs |
  |---|---|---|
  | As the game draws | about 370 | 2 (15:08:03, 15:23:49) |
  | Every pass handed over by itself (`submit` after each) | 432 | 0 |
  | What is destroyed stays until the card is done with all it was given before | 139 | 1 (15:44:21) |
  | A frame handed over in parts: after each ring of shade, the mirror, `matter` and the water's mirror | 460 | 0 of their own |

  At 15:53:31 it came by itself in the same way: `tools/saddle.mjs` was named the cause, just after a jump to a place it had been to before, with `tools/rough.mjs` bringing blocks beside it, both on Ultra.
  At 16:14:57 again, beside a page that handed over in parts: the cause was `tools/look.mjs`, an ordinary page, on its first jump 19 s after its start. `tools/rough.mjs` was named the cause at 15:55:29, on its first jump as well (to Munkkivuori, 23 s after its start).
  So giving memory back too early is **not** the cause, though it looked like it: in ten places the renderer destroys a picture or a buffer as soon as the new one is there.
  **Handing a frame over in parts does not prevent it either**, though 460 jumps without a hang of their own looked like it. Every frame goes over like that since 16:20 on 1 January 2027 (`PARTS` in `src/gpu/frame.ts`; 31.9 ms a frame on Ultra either way), and at 16:31:13 such a page was named the cause: `tools/rough.mjs`, Ultra, on its first jump, 42 s after its start, to the centre of Espoo. It stays, for it costs nothing and narrows the search: the last part that ended was the sky's; the first that never did held `waves`, `choose`, `lists` and `ring 0`.
  Three of the last six pages named the cause were fresh ones on their **first long jump** (19 to 42 s after the start), when the heaps and the lists of `choose` first grow to their size. Next: fresh pages that jump once, with every pass an order of its own, until one of these four passes is named.
  Of those, 27 went without a hang (19:09 to 19:23). At 19:16:27 `tools/alike.mjs` was named the cause beside them, 129 s after its start, and at 19:59:46 another page of that tool had stood still for at least 0.76 s when the card was started anew, beside `tools/look.mjs`; both pages were told they were victims. **Neither tells the pass**: the recorder kept 40 orders, and the oldest shown was not the first that got stuck. Since 20:15 it keeps every order that has not ended. `choose` and `lists` go to the card by themselves now as well (no dearer: 51 against 57 ms a frame in turns, with other work going on).
- Since then the dev build writes down what is handed to the card (`src/gpu/core/recorder.ts`): a lost card names its last orders on the console and in `reports/hangs.log`. Look there first after the next hang, and compare several before blaming a pass.
- What the player notices is in "State": the ride goes on by itself.
- To look further, start the computer afresh and run `node tools/hold.mjs 4 <folder>`, with nothing else open: it stands at the same place on Medium and High, half an hour with either renderer in turns, and adds up seconds and resets. If the new renderer holds for hours, it was the machine. The reports lie in `/Library/Logs/DiagnosticReports/gpuEvent-*.ips`; "Caused GPU Hang" in the message means this page, "InnocentVictim" says little, for Chrome names only the first order that came back.

### Sources
1. Limits and features: https://www.w3.org/TR/webgpu/
2. Spread of features: https://web3dsurvey.com/webgpu
3. Spread of limits: https://web3dsurvey.com/webgpu/limits/maxStorageBufferBindingSize, and the pages `maxStorageBuffersPerShaderStage` and `maxColorAttachmentBytesPerSample` beside it
4. Multi-draw, experimental: https://developer.chrome.com/blog/new-in-webgpu-131. The release list up to Chrome 157-160 names no later change: https://developer.chrome.com/docs/web-platform/webgpu/news
5. Bindless still discussed: https://www.w3.org/groups/cg/gpu/activity/2026/
6. Immediates: https://developer.chrome.com/blog/new-in-webgpu-149-150; the 64 bytes are from [1]
7. 64-bit atomics: https://developer.chrome.com/blog/new-in-webgpu-157-160; on Metal: https://dawn.googlesource.com/dawn/+/b620b2fe514a5ee2e6a2d924fd998c514019da87
8. Rounding of times: https://developer.chrome.com/blog/new-in-webgpu-120

**Not checked**: the M3 Pro's own limits; triangles and bytes per block; Metal's cost of many indirect draws (no source found). The bytes per sample of the G-buffer are reckoned from memory of the spec's format table: check them in step 2.
