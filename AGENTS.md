# Helsinki Ride

A cycling game around Helsinki, played on a smart trainer with Zwift Ride
controllers. A web app (Vite, React, TypeScript) for Chrome or Edge on the
owner's laptop. Hobby project.

## Commands

```bash
npm run dev         # http://localhost:5173 (fixed port: Bluetooth permission is per origin)
npm test            # Vitest
npm run typecheck
npm run lint
npm run build
uv run tools/map/build.py   # rebuild public/map after changing tools/map
```

Run lint, typecheck and tests before declaring any task done.

## Layout

- `tools/map/`: Python that turns open data into `public/map/`. The file format
  is read in `src/world/data.ts`; change both together.
- `src/world/`: terrain, buildings, plants, props, sky. All visuals are
  generated in code; do not add asset files.
  `sky.ts` paints one sky panorama that light, haze and water all read.
  `post.ts` turns the lit scene into the picture (occlusion, sea, haze, bloom,
  tone); the sea is drawn there, not as a mesh. `plants.ts` swaps tree models
  for pictures of them with distance. `grass.ts` places blades on the GPU.
- Realism comes before frame rate: the owner has said smoothness on their M3 Pro
  is not a limit. Ultra is the default; keep Low and Medium light.
- `textures.ts` paints the surface materials (colour, height, normals) on the GPU at
  start. `landmarks.ts` holds buildings modelled by hand, `lauttis.ts` the shopping centre, `manor.ts` the manor and its garden. `sunShadow.ts` patches
  Three's sun shadow shader; recheck it when updating Three.
- `daylight.ts` holds the clock: sun and moon position, and brightness by sun height. `Game.setHour` applies it;
  the sky is repainted one strip per frame. Lamps light the ground through a map (`lamplight.ts`), not real lights:
  materials added later must go through `Lamplight.reach`.
- Close trunks and branches wear the `bark*` layers of `textures.ts`, chosen by `aBark` in `treeModels.ts`; the bark in `foliage.ts` is only for pictures of far trees.
- `rock.ts` shapes bare rock (ice-smoothed backs, clefts, broken walls), `boulders.ts` scatters stones and heaps of split blocks under steep rock. `Terrain.ground()` includes the rock, so wheels and feet follow it.
- The survey is kept every 4 m, and every 1 m where the ground is rough (`fine_heights` in `build.py`, `Terrain.isRough`, `cutFine`).
  `tools/map/curves.py` rounds road bends and corners, `outcrops.py` finds bare rock from the shape of the ground; the whole build takes about 135 s. `unstep()` takes small jogs out of kerbs.
- Corrections to the open data in `build.py`: `REDRAWN` moves a way that is mapped wrong, `FINE` lets a lane use the 1 m heights, `without_bridges()` takes small bridges out of
  the survey where a road goes beneath. Kerbs are cut along their centre line, so ways that only touch them do not shave them. Each crossing is painted once.
- Natural shores (`stony_shore()`, the slope in `fine_heights`, `buildShore` in `ground.ts`) slope under the water; harbour edges stay walls. `boulders.ts` strews stones along `world.stony`.
- Roads lie up to a kerb lower than `Terrain.ground()`: put anything that stands on them at `Terrain.street()`.
- In `surfaces.ts` texture axes on steep natural ground are fixed; only laid surfaces follow the wall. Per-pixel axes make zigzags. `masonry()` in `props.ts` draws walls with straight tops.
- Underpasses are listed in `tools/map/underpass.py` and drawn in `src/world/underpass.ts`. One point then has two floors: pass `y` to
  `Terrain.ride()`, `bore()` and `Obstacles.push()`. `ground()` is the top.
- `groundMap.ts` draws the ground's classes from above around the eye; `border()` there makes neighbouring surfaces blend, for ground and grass alike.
- Facades age in `weather()` in `buildings.ts`.
- The ground at Lauttis and at Lauttasaari manor has two levels, split at walls: `tools/map/lauttis.py` and `manor.py` hold the outline,
  stairs, blocked lines and what is paved whatever the city's drawing says (`PAVED`), `Terrain.level()` tells which one a point is on. Use `Terrain.side()` right at the edge. Positions in
  `lauttis.ts` and `manor.ts` must match. `shapes.ts` has the shared pieces for buildings modelled by hand.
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
- `cars.ts` sweeps smooth car bodies from outlines and draws windows, lamps and gaps on them in the shader (`bodyMaterial`), sized by `SHAPES`; `tools/map/cars.py` decides where they are parked: aisles, kerbs of wide streets, walls and rows in asphalt yards. `src/game/life.ts` has traffic, cyclists, walkers, gulls and swans around the viewer.
- On streets the rider keeps off the kerb as drawn (`clearSide` in `rider.ts`), since widths in the map are guesses. Cars stay `TAIL` metres behind a cyclist: the camera rides in between.
  `yieldTo()` in `life.ts` tries speeds against the rider's path ahead (`Rider.foresee`, every `STEP` seconds), so traffic does not drive through them; `swung` is how far the rider is off their usual line.
- Shade in daylight is set by `ambient` in `daylight.ts` and by the curve in `film()` in `post.ts`; judge both on shaded asphalt, which should be mid grey, not black.
  `Sky.ready` takes the red of lit clouds out of the shade when the sun is low; measure it at 6, 7, 19 and 20 h.
- `src/game/sound.ts` synthesises all sound. It starts at the first key or click (`Game.wake`). `src/game/sights.ts` lists the sights with a
  sourced fact each: do not add facts without a source.
- `src/game/`: rider, road following, camera, game loop (`Game.ts`). No React.
  Walls, trunks and lamp posts that stop people are in `src/world/obstacles.ts`; water is in `terrain.ts`.
  `walker.ts` is the player on foot (E gets off the bike), `pedestrian.ts` their body and gait; the head is left out of the picture but casts a shadow.
  `body.ts` sculpts the rider from distance functions (`sculpt.ts`) and bends it with bones; `posture()` there decides how hips, back and head move, `armOf()` and `leg()` keep hands and feet in place.
- Depth is reversed (1 near, 0 far, floats) where the browser allows it: in shaders use `linear()` in `post.ts`, never the raw value. Flat faces have map
  positions, not wall positions, in `vWall`, so clamp them before using them as heights in the facade shader.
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
