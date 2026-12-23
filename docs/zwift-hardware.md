# Zwift hardware: what we know

Everything learned while building Pedal (`~/dev/hobby/zwift-clone`) about
talking to a Wahoo KICKR CORE (Zwift Cog) and Zwift Ride controllers over
Bluetooth, first from a React Native app. This project is a web app: the
protocol modules in `src/ble/` and `src/sim/` are Pedal's, and the connection
code was rewritten for Web Bluetooth. This file is the reasoning behind it and
the list of things that went wrong on the way.

"Confirmed" below means seen on the real trainer or controllers, from Pedal on
Android. Anything else is marked. **The Web Bluetooth connection code has only
been tested against fake devices so far**, not the real hardware.

## The hardware

- **Trainer:** Wahoo KICKR CORE with Zwift Cog (one physical sprocket,
  virtual gears). Speaks FTMS, Cycling Power, and Zwift's own trainer protocol.
- **Controllers:** Zwift Ride handlebar (left and right units). Also decoded,
  from BikeControl's source and not tried on hardware: Click, Click v2, Play.
- **Computer:** a Mac with Chrome or Edge. Pedal ran on Android (OnePlus).

## Where things are

| File | What |
|---|---|
| `src/ble/gatt.ts` | One Web Bluetooth link: connect, operation queue, subscribe, write |
| `src/ble/connections.ts` | Device chooser; `TrainerConnection`, `ControllerConnection`, `HeartRateConnection` |
| `src/ble/zwiftTrainer.ts` | Zwift trainer protocol: handshake, gradient, gear ratio, riding data |
| `src/ble/zwiftController.ts` | Controller buttons, battery, vibration |
| `src/ble/ftms.ts`, `cyclingPower.ts`, `heartRate.ts` | Standard Bluetooth services |
| `src/ble/protobuf.ts`, `bytes.ts` | Tiny protobuf decoder, hex and reader helpers |
| `src/sim/physics.ts` | Gear table, road power model, FTMS gear emulation |
| `src/bike/BikeContext.tsx` | The above wrapped as game input (`useBike()`) |
| `src/ui/BikeCheck.tsx` | Bike-check screen |
| `__tests__/fakeBluetooth.ts` | Fake trainer and controller for tests |

## Trainer

### Three ways to control it, in order of preference

1. **Zwift protocol (`mode: 'zwift'`)**: send the virtual gear ratio and the
   road gradient; the trainer's firmware works out resistance and reports its
   own road speed. This is what Zwift does and it feels the same. Confirmed.
2. **FTMS simulation (`mode: 'ftms'`)**: send grade, rolling resistance and
   drag; the app fakes gears by scaling them (see below). Works, but in low
   gears it hits the trainer's resistance floor and feels unlike Zwift.
3. **ERG / target power** (`wahoo` legacy, or FTMS `setTargetPower`): last
   resort. Do not drive a free ride with it (see problems).

`TrainerConnection.connect()` tries 1, falls back to 2, then 3, then
power-only. FTMS data notifications stay subscribed in every mode.

### Zwift trainer protocol

- Services: `0000fc82-0000-1000-8000-00805f9b34fb` or
  `00000001-19ca-4651-86e5-fa29dcdd09d1`. Characteristics under either:
  `…0002` notify (async), `…0003` write, `…0004` indicate (sync replies).
- Frame: `[opcode][protobuf]`.
- Handshake: write `RideOn` + `02 01`; the trainer answers with a frame
  starting `RideOn`. No answer in 3 s means the trainer does not speak it.
  Then write log level `41 08 05`, as Zwift does.
- `0x04` config set:
  - field 4, simulation: wind ×100 (zigzag), incline % ×100 (zigzag),
    CWa ×10000, Crr ×100000.
  - field 5, physical: gear ratio ×10000, bike kg ×100, rider kg ×100.
  - field 3: ERG target watts.
- `0x03` riding data (notify): field 1 power W, 2 cadence rpm, 3 speed.
- After each gear change write `00 08 88 04` (GET object 520); the `0x3c`
  reply carries the ratio the trainer applied. Zwift does this too.
- Zwift's defaults: CWa 0.51, Crr 0.004. Gear table: `GEAR_RATIOS` in
  `physics.ts` (24 gears, 0.75 to 5.49, start gear 12 = 2.40).

Rules that cost time to find:

- **Send a gradient before the first gear.** The trainer ignores gear
  commands until it has had a gradient at least once.
- **Never send CWa or Crr as 0.** The gear then has no effect.
- **Speed is in cm/s**, not km/h ×100. Confirmed: 651 at 73 rpm in gear 2.61
  is 23.4 km/h.
- **Do not also request FTMS control** in this mode; the two fight.
- **Frames need an MTU above the default 20-byte payload.** Otherwise they
  arrive split and fail to decode (the parsers return null on a fragment
  rather than throwing). On Android we asked for 247. Web Bluetooth has no way
  to ask; macOS should negotiate it by itself (not checked). If speed or power
  is missing in `zwift` mode, look here first.
- Only send what changed (`setZwiftState` keeps the last frames and compares).

Sources: qdomyos-zwift (`zwift_hub.proto`, `ftmsbike.cpp`), incyclist/devices,
OpenBikeControl `zp.proto`, csanz91/kickr_esp32, makinolo.com "Zwift trainer
protocol". The encoders are tested byte-for-byte against Zwift's own frames
in `__tests__/zwiftTrainer.test.ts`.

### FTMS

- Service `0x1826`; Indoor Bike Data `0x2AD2` (notify); Control Point
  `0x2AD9` (write with response, plus indicate).
- Indoor Bike Data flag bit 0 is "more data": speed is present when it is
  **clear**. Cadence is in half-rpm.
- Request control (`0x00`) then start (`0x07`) before anything else.
- **One control-point operation at a time.** All operations go through
  the promise queue in `GattLink`.
- Simulation (`0x11`): wind ×1000, grade ×100, Crr ×10000 (one byte, max
  0.0255), drag kg/m ×100 (one byte, max 2.55).

Faking gears in simulation mode: the trainer computes resistance from its
flywheel speed, which follows the physical chain. For a virtual gear with
`k = virtual ratio / physical ratio`, send `crr·k`, `grade·k`, `drag·k³`;
trainer power at flywheel speed then equals road power at the virtual speed.
The physical ratio is estimated from trainer speed and cadence
(`RatioEstimator`), and road speed is flywheel speed × k.

### Problems we hit, and the fixes

| Symptom | Cause | Fix |
|---|---|---|
| No bike data and no control on Android; every subscribe and write failed | Android caches the GATT table of a bonded device; after a trainer firmware update the cache is stale and writes land on the wrong handle | On Android, connect with `refreshGatt: 'OnConnected'`. No equivalent in a browser; try turning Bluetooth off and on |
| Power swung wildly on a climb (245 → 33 → 144 → 29 W) | ERG target recomputed from cadence every second fought the trainer's own ERG loop | Use simulation mode or the Zwift protocol; the trainer then has no feedback loop to fight |
| Hills felt far steeper than in Zwift | Zwift sends only half the gradient by default ("trainer difficulty" 50%) | `gradeFeel` 0.5 in `RiderParams`; scale the gradient before sending |
| Low gears felt wrong under FTMS | Resistance floor of the trainer in simulation mode | Zwift protocol |
| Speed 3.6× off | Riding-data speed is cm/s | Convert `(v / 100) * 3.6` |
| Trainer cadence jumpy | It is estimated by the trainer | Light smoothing (0.4 old + 0.6 new) |
| Ride stops when another tab or window covers the page | Browsers slow down or pause timers in hidden tabs | Keep the game visible. The page holds a screen wake lock while it is |

For a game: downhill gradients are sent to the trainer but it can only reduce
resistance, not push. The game has to model coasting speed itself if descents
should feel fast.

## Controllers

- Advertised with manufacturer data, company id `0x094A`; the next byte is
  the device type: `0x07` Ride right, `0x08` Ride left, `0x09` Click,
  `0x0A`/`0x0B` Click v2, `0x02`/`0x0E` Play right, `0x03` Play left.
- **Connect to the Ride's left unit only.** It relays both sides. The right
  unit is excluded from the browser's device chooser.
- Same characteristic UUIDs as the trainer. Subscribe to `…0002` and `…0004`,
  then write plain `RideOn` (no `02 01`) to `…0003` without response. No
  encryption on current firmware.
- Opcodes: `0x23` Ride / Click v2 buttons, `0x07` Play, `0x37` Click v1,
  `0x19` battery, `0x15` idle (sent constantly; ignore), `0x52` handshake reply.
- **Ride buttons: protobuf field 1 is a bitmask where a clear bit means
  pressed.** Idle is all ones.
- Battery: percent is in field 2 (captured `19 10 4a` = 74%).
- Vibration: write `12 12 08 0a 06 08 02 10 00 18 20` to `…0003`. Ride and
  Play have a motor; Clicks do not. Skip a buzz while one is in flight or
  fast shifting queues writes.
- Buttons report state, not events, on every notification. Use the edge
  detectors (`ShiftEdgeDetector`, `PadEdgeDetector`) or a held button repeats.

Ride button bits (`RIDE_BUTTON_BITS`):

| Bit | Button | Status |
|---|---|---|
| `0x0001` | left | from BikeControl, not checked |
| `0x0002` | up | confirmed |
| `0x0004` | right | not checked |
| `0x0008` | down | confirmed |
| `0x0010` `0x0020` `0x0040` `0x0080` | A, B, Y, Z | not checked |
| `0x0100` `0x0200` | left shift up / down | confirmed |
| `0x0400` `0x0800` | left power-up, on/off | not checked |
| `0x1000` `0x2000` | right shift up / down | confirmed |
| `0x4000` `0x8000` | right power-up, on/off | not checked |

**First job in this project:** open the bike-check screen, press every button
once, and compare "Seen so far" with this table. Fix `RIDE_BUTTON_BITS` and
this table from what the device reports.

Analog paddles: field 3, repeated `{1: location, 2: value (zigzag)}`. A real
Ride sends four entries (locations 0 to 3) in every packet. The code treats
location 0 as left and 1 as right with a threshold of 25; what 2 and 3 are
is not known. They may be usable for steering.

Debugging: raw packets go to the browser console. Filter it with
`/ZWIFT|TRAINER|ZSIM|ZGEAR|APP/`.

## Connecting (Web Bluetooth)

- Chrome and Edge only; Safari and Firefox do not have it. The page must be on
  `localhost` or HTTPS.
- **The page cannot scan.** `requestDevice` opens the browser's own chooser and
  must be called from a click. Services the page will use must be listed in the
  filters or `optionalServices`, or they look absent.
- The controller filter uses Zwift's manufacturer id, and `exclusionFilters`
  (Chrome 114+) hides the Ride's right unit.
- The advertised device type is not visible to the page, so the kind of
  controller (which decides whether it can vibrate) is guessed from its name.
- **GATT operations must not overlap** on a device, or the browser may reject
  them. `GattLink` queues them all.
- A reload forgets the devices, so both must be picked again. Reconnecting
  without the chooser needs `getDevices()` and `watchAdvertisements()`, which
  are behind a Chrome flag (checked December 2026).
- On an unexpected drop, retry up to five times with a growing delay. Removing
  a device stops that.
- The trainer or controllers may not be offered while another app or phone is
  connected to them.
- Bluetooth callbacks capture React state at subscribe time. Keep the latest
  gear, gradient and rider in refs and read those inside callbacks.

## Heart rate (not wired up here)

`HeartRateConnection` reads any standard strap (service `0x180D`). To use it,
add a chooser option for that service in `pickDevice`. Pedal's Wear OS
companion app cannot reach a web page.

## The Android version

Commit `b9c3a9a` is the last React Native version, with its build notes.
