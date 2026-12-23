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
  start. `landmarks.ts` holds buildings modelled by hand. `sunShadow.ts` patches
  Three's sun shadow shader; recheck it when updating Three.
- `src/game/`: rider, road following, camera, game loop (`Game.ts`). No React.
  `walker.ts` is the player on foot (E gets off the bike).
  `body.ts` sculpts the rider from distance functions (`sculpt.ts`) and bends it with bones.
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
