# Helsinki Ride

A cycling game: ride around Helsinki on an indoor trainer, steering and
acting with the Zwift Ride controllers.

So far this is only the hardware side, carried over from Pedal
(`~/dev/hobby/zwift-clone`): the app finds the trainer and controllers,
connects, and shows live speed, power, cadence, gear and button presses on a
bike-check screen. There is no game yet.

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
npm test            # protocol and physics tests
npx tsc --noEmit
npx expo lint
```

Building and installing: see the end of `docs/zwift-hardware.md`. Bluetooth
needs native code, so the app does not run in Expo Go.
