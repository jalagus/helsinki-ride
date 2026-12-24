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
  `tools/map/curves.py` rounds road bends and corners, `outcrops.py` finds bare rock from the shape of the ground; the whole build takes about 110 s.
- Underpasses are listed in `tools/map/underpass.py` and drawn in `src/world/underpass.ts`. One point then has two floors: pass `y` to
  `Terrain.ride()`, `bore()` and `Obstacles.push()`. `ground()` is the top.
- `groundMap.ts` draws the ground's classes from above around the eye; `border()` there makes neighbouring surfaces blend, for ground and grass alike.
- Facades age in `weather()` in `buildings.ts`.
- The ground at Lauttis and at Lauttasaari manor has two levels, split at walls: `tools/map/lauttis.py` and `manor.py` hold the outline,
  stairs and blocked lines, `Terrain.level()` tells which one a point is on. Use `Terrain.side()` right at the edge. Positions in
  `lauttis.ts` and `manor.ts` must match. `shapes.ts` has the shared pieces for buildings modelled by hand.
- `bjerges.ts` holds Villa Bjerges and the walls, steps and pond of its rock garden, `flowers.ts` the planting (species as in the real garden) and hand-laid stones;
  `tools/map/bjerges.py` has the ground, steps and trees, and positions must match.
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
