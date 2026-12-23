<img src="public/favicon.svg" width="96" alt="" />

# Helsinki Ride

A cycling game: ride around Helsinki on an indoor trainer, steering and
acting with the Zwift Ride controllers.

**[Play it in the browser](https://jalagus.github.io/helsinki-ride/)**. No bike needed: the keyboard works too.

A web app for Chrome or Edge on a laptop, using Web Bluetooth. Safari and
Firefox do not support it.

The first area is Lauttasaari, 3.2 by 3.2 km, built from open map data:
streets, paths, buildings, trees, lamps, piers, shoreline and hills are where
they are in reality. Facades, trees, the bike, the sky and everything else you
see are generated in code; there are no asset files.

## Playing

Pick a starting place and pedal. Without a trainer the keyboard does it.

| Keyboard | Ride controller | |
|---|---|---|
| W or ↑, Shift | pedals | Pedal, sprint |
| Q | | Keep pedalling |
| A / D or ← / → | left / right | Choose the next turn, or steer in free steering |
| S or ↓ | down | Brake |
| X | B | Turn back |
| F | Y | Follow roads or steer freely |
| C | Z or up | Camera |
| E | power-up | Get off the bike, or back on |
| M | | Map; click it to move there |
| Esc or P | A | Pause |

On foot, W A S D walks, Shift runs and the mouse or the arrow keys look around.

Connect the trainer and controllers on the Bike screen.

## The map

```bash
uv run tools/map/fetch.py   # download the open data into tools/map/cache
uv run tools/map/build.py   # write public/map (about 30 s)
```

`tools/map/area.py` sets the area. Sources: City of Helsinki open data
(building, tree and street registers, 2021 elevation model; CC BY 4.0) and
© OpenStreetMap contributors (ODbL). Keep both credits if this is published.
Facade and roof materials of older buildings come from the Helsinki City Museum's
Lauttasaari building survey (2001–2002).

Known simplifications: building heights are estimated from floor counts and
volume, pedestrian tunnels are left out, and the ground is as it was measured
in 2021, which leaves an odd mound by the metro station.

## What the game builds on

```tsx
const bike = useBike();            // src/bike/BikeContext.tsx
bike.liveRef.current.speedMs       // road speed; read it from the game loop
bike.setGrade(4)                   // the road tilts 4%: the trainer gets harder
bike.onPad((button, down) => {})   // every controller button, press and release
```

Shifting is handled inside: the shift levers change the virtual gear and the
trainer is told. Everything known about the hardware, and every problem
already solved, is in [docs/zwift-hardware.md](docs/zwift-hardware.md).

## Commands

```bash
npm install
npm run dev         # http://localhost:5173
npm test            # includes riding 60 km on the real map files
npm run typecheck
npm run lint
npm run build       # static site in dist/
```

Every push to `main` is tested and published to GitHub Pages
(`.github/workflows/pages.yml`).

Bluetooth works only on `localhost` or HTTPS. Close other apps that are
connected to the trainer or controllers first.
