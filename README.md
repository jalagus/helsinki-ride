<img src="public/favicon.svg" width="96" alt="" />

# Helsinki Ride

A cycling game: ride around Helsinki on an indoor trainer, steering and
acting with the Zwift Ride controllers.

**[Play it in the browser](https://jalagus.github.io/helsinki-ride/)**. No bike needed: the keyboard works too.

A web app for Chrome or Edge on a laptop, using Web Bluetooth. Safari and
Firefox do not support it.

The game has Lauttasaari and, over a bridge to the north, Kaskisaari, Lehtisaari
and Kuusisaari. From there the road goes on east to Munkkiniemi with its trams, and west to
Otaniemi and Keilaniemi in Espoo. All of it is built from open map data:
streets, paths, buildings, trees, lamps, piers, shoreline and hills are where
they are in reality. Facades, trees, cars, people, the sky and everything else you
see are generated in code, and so is every sound; there are no asset files.

The rest of Espoo is there as a draft: every road and building, but not yet looked at place by place.

## The new graphics

A renderer of our own on WebGPU is nearly ready to take over. Try it by adding `?gpu=1` to the address:
<https://jalagus.github.io/helsinki-ride/?gpu=1>. `?gpu=1&floor` keeps to what WebGPU promises on every machine.
Where WebGPU is missing the game goes back to WebGL by itself. Plan and state are in [docs/webgpu.md](docs/webgpu.md).

## Playing

Pick a starting place, or a sight from the map, and pedal. Without a trainer the keyboard does it.

There are two ways to ride. In a **free ride** you steer yourself and can go anywhere: streets, paths, parks
and shores. With **follow roads** the bike keeps to the road and you choose the turns. Switch at any time.

| Keyboard | Ride controller | |
|---|---|---|
| W or ↑, Shift | pedals | Pedal, sprint |
| Q | | Keep pedalling |
| A / D or ← / → | left / right | Steer, or choose the next turn when following roads |
| S or ↓ | down | Brake; hold at a standstill to back up in a free ride |
| X | B | Turn back |
| F | Y | Free ride or follow roads |
| R | | Back to the nearest road |
| Drag the mouse | | Look around |
| C | up | Camera |
| E | power-up | Get off the bike, or back on |
| L | Z | Helmet lamp on or off; it also comes on by itself at dusk |
| M | | Map and sights; click to move there |
| B | | Report a spot that looks wrong, with a picture |
| N | | Reported spots, to add a note |
| Esc or P | A | Pause |

On foot, W A S D walks, Shift runs and the mouse or the arrow keys look around.

Connect the trainer and controllers on the Bike screen.

When something looks wrong, put it in the middle of the picture and press B, or choose "Report this spot" in the pause menu.
While the game runs from this folder, reports land in `reports/` and `node tools/reports.mjs` lists them. On the published page they stay in the browser until you send them to GitHub.

There are 104 sights to find, from the church and the manor to a concrete bear
in a park. A short note appears when you reach one, and the map remembers it.
Sound, traffic and people can be turned down or off in Settings, and northern lights switched on for the nights.

## The map

```bash
uv run tools/map/fetch.py   # download the open data into tools/map/cache
uv run tools/map/build.py   # write public/map (about 5 min)
node tools/join.mjs         # make the one world of the game from it, public/world (about 2 min)
```

`tools/map/area.py` says which part of the city is built. How to make a new one look right is in
[docs/modelling-an-area.md](docs/modelling-an-area.md). Sources: City of Helsinki open data
(building, tree, street and habitat registers, 2021 elevation model; CC BY 4.0),
[HSY](https://www.hsy.fi/) (Helsinki region canopy cover dataset 2024; CC BY 4.0),
[Natural Resources Institute Finland, Luke](https://kartta.luke.fi/) (multi-source
national forest inventory 2023, made with the National Land Survey's topographic
database; CC BY 4.0), for Otaniemi and Keilaniemi the City of Espoo (base map, street and park register,
buildings, city model and aerial photos, from its [open interface](https://kartat.espoo.fi/teklaogcweb/wfs.ashx); CC BY 4.0)
and the National Land Survey of Finland (2 m elevation model, from [CSC's copy](https://www.nic.funet.fi/index/geodata/mml/dem2m/); CC BY 4.0), and
© OpenStreetMap contributors (ODbL). Keep these credits if this is published.
Facade and roof materials of older buildings come from the Helsinki City Museum's
Lauttasaari building survey (2001–2002).

Known simplifications: building heights are estimated from floor counts and
volume, and the ground is as it was measured in 2021, which leaves an odd mound
by the metro station. Works of art are impressions of the originals, not copies.

Each fact about a sight has its source beside it in `src/areas/`: mostly
the city's
[Lauttasaari brochure](https://www.hel.fi/static/ymk/esitteet/lauttasaari-en.pdf),
the city museum's survey of buildings,
[HAM Helsinki Art Museum](https://www.hamhelsinki.fi/en/) and Wikipedia.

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
