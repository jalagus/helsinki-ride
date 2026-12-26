// Glue between Web Bluetooth and the pure protocol modules.
import { toHex } from './bytes';
import {
  CPS_MEASUREMENT, CPS_SERVICE, WAHOO_TRAINER_CONTROL, cadenceFromCrank,
  parsePowerMeasurement, wahooSetErg, wahooUnlock, type PowerMeasurement,
} from './cyclingPower';
import {
  FTMS_CONTROL_POINT, FTMS_INDOOR_BIKE_DATA, FTMS_SERVICE, parseControlResponse,
  parseIndoorBikeData, requestControl, setSimulation, setTargetPower, startOrResume, type BikeData,
} from './ftms';
import { GattLink } from './gatt';
import { HR_MEASUREMENT, HR_SERVICE, parseHeartRate } from './heartRate';
import {
  PadEdgeDetector, RIDE_ON, RIDE_RIGHT_TYPE, ShiftEdgeDetector, VIBRATE, ZWIFT_ASYNC, ZWIFT_COMPANY_ID,
  ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE, ZWIFT_SYNC_RX, ZWIFT_SYNC_TX, canVibrate, kindFromName,
  parseControllerMessage, type PadButton, type ShiftButton,
} from './zwiftController';
import {
  GET_GEAR, LOG_LEVEL, TRAINER_RIDE_ON, ZOp, encodePhysical, encodeSimulation, isRideOnReply,
  parseGearResponse, parseRidingData, type ZwiftPhysical, type ZwiftSim,
} from './zwiftTrainer';

export type Log = (msg: string) => void;
export type DeviceRole = 'trainer' | 'controller';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** False in Safari and Firefox, and on any page that is neither HTTPS nor localhost. */
export const bluetoothSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

// The page may only touch services named here or in a filter.
const ZWIFT_SERVICES = [ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE];

/** Show the browser's device chooser. Must be called from a click. Null when the user closes it. */
export async function pickDevice(role: DeviceRole): Promise<BluetoothDevice | null> {
  // exclusionFilters (Chrome 114+) is missing from @types/web-bluetooth.
  const options: RequestDeviceOptions & { exclusionFilters?: BluetoothLEScanFilter[] } = role === 'trainer'
    ? {
      filters: [{ services: [FTMS_SERVICE] }, { services: [CPS_SERVICE] }, { namePrefix: 'KICKR' }, { namePrefix: 'Wahoo' }],
      optionalServices: [FTMS_SERVICE, CPS_SERVICE, ...ZWIFT_SERVICES],
    }
    : {
      filters: [{ manufacturerData: [{ companyIdentifier: ZWIFT_COMPANY_ID }] }, { namePrefix: 'Zwift' }],
      // The Ride's left unit relays both sides, so hide the right one.
      exclusionFilters: [{
        manufacturerData: [{ companyIdentifier: ZWIFT_COMPANY_ID, dataPrefix: Uint8Array.of(RIDE_RIGHT_TYPE) }],
      }],
      optionalServices: ZWIFT_SERVICES,
    };
  try {
    return await navigator.bluetooth.requestDevice(options);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'NotFoundError' && /cancel/i.test(e.message)) return null;
    throw e;
  }
}

// ---------------------------------------------------------------------------

/**
 * zwift:    Zwift's trainer protocol; the trainer does virtual shifting itself (best)
 * ftms:     FTMS simulation mode; the app emulates virtual shifting
 * wahoo:    legacy Wahoo control, ERG only
 * readonly: power data only
 */
export type TrainerMode = 'zwift' | 'ftms' | 'wahoo' | 'readonly';

const TRIES = 5; // in a row for one state that cannot be sent
const CRANK_STILL_MS = 3000;

/** Some steps of connecting go on after a failure: this ends it when the link itself is gone. */
const needLink = (link: GattLink) => { if (!link.connected) throw link.why ?? new Error('link lost'); };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TrainerConnection {
  mode: TrainerMode = 'readonly';
  private link?: GattLink;
  private stop = new AbortController();
  private lastPm?: PowerMeasurement;
  private debugCount = 0;
  private zwift?: { service: string; withResponse: boolean };
  /** What was sent last of each kind, and how many times in a row it failed. */
  private sent = new Map<'sim' | 'phys' | 'ftms', { key: string; fails: number }>();
  private crankAt = 0;

  constructor(
    private onData: (d: BikeData) => void,
    private onDisconnect: () => void,
    private log: Log,
  ) {}

  get connected() {
    return this.link?.connected ?? false;
  }

  async connect(device: BluetoothDevice) {
    const link = await GattLink.connect(device, () => this.onDisconnect(), this.stop.signal);
    this.link = link;
    console.log(`TRAINER services ${link.serviceUuids.join(' ')}`);

    if (link.hasService(FTMS_SERVICE)) {
      await link.subscribe(FTMS_SERVICE, FTMS_INDOOR_BIKE_DATA, (bytes) => {
        const data = parseIndoorBikeData(bytes);
        if (this.debugCount++ % 20 === 0) console.log(`TRAINER ibd ${toHex(bytes)} => ${JSON.stringify(data)}`);
        this.onData(data);
      }).catch((e) => this.log(`Bike data subscribe error: ${message(e)}`));
      await link.subscribe(FTMS_SERVICE, FTMS_CONTROL_POINT, (raw) => {
        const r = parseControlResponse(raw);
        if (!r) console.log(`TRAINER cp ${toHex(raw)}`);
        if (r && !r.ok) this.log(`FTMS op 0x${r.op.toString(16)} failed (result ${r.result})`);
      }).catch((e) => this.log(`Control point subscribe error: ${message(e)}`));
    }

    // Prefer Zwift's protocol: the trainer then does virtual shifting itself, as with Zwift.
    // FTMS data notifications stay on; FTMS control is NOT requested so the two don't conflict.
    const zwift = await this.tryZwiftProtocol(link);
    needLink(link);
    if (zwift) {
      this.mode = 'zwift';
      this.log('Trainer connected (Zwift virtual shifting)');
      return;
    }

    if (link.hasService(FTMS_SERVICE)) {
      this.mode = 'ftms';
      await this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, requestControl());
      await this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, startOrResume());
      needLink(link);
      this.log('Trainer connected (FTMS)');
    } else if (link.hasService(CPS_SERVICE)) {
      await link.subscribe(CPS_SERVICE, CPS_MEASUREMENT, (bytes) => {
        if (this.debugCount++ % 4 === 0) console.log(`TRAINER cps ${toHex(bytes)}`);
        const pm = parsePowerMeasurement(bytes);
        const cadence = this.lastPm ? cadenceFromCrank(this.lastPm, pm) : undefined;
        if (pm.crankRevs != null) {
          if (pm.crankEventTime !== this.lastPm?.crankEventTime) this.crankAt = Date.now();
          this.lastPm = pm;
        }
        // The same crank event again and again means the feet stand still.
        const still = pm.crankRevs != null && cadence == null && Date.now() - this.crankAt >= CRANK_STILL_MS;
        this.onData({ powerW: pm.powerW, cadenceRpm: still ? 0 : cadence });
      });
      if (await link.characteristic(CPS_SERVICE, WAHOO_TRAINER_CONTROL)) {
        this.mode = 'wahoo';
        await link.subscribe(CPS_SERVICE, WAHOO_TRAINER_CONTROL, () => {})
          .catch((e) => this.log(`Wahoo control subscribe error: ${message(e)}`));
        await this.write(CPS_SERVICE, WAHOO_TRAINER_CONTROL, wahooUnlock());
        needLink(link);
        this.log('Trainer connected (Wahoo legacy control)');
      } else {
        this.log('Trainer connected (power only; no resistance control)');
      }
    } else {
      throw new Error('Device has neither FTMS nor Cycling Power service');
    }
  }

  /** Handshake over Zwift's trainer protocol. Returns false if the trainer doesn't answer. */
  private async tryZwiftProtocol(link: GattLink): Promise<boolean> {
    for (const service of ZWIFT_SERVICES) {
      const rx = await link.characteristic(service, ZWIFT_SYNC_RX);
      if (!rx || !(await link.characteristic(service, ZWIFT_ASYNC)) || !(await link.characteristic(service, ZWIFT_SYNC_TX))) continue;

      const offs: (() => void)[] = [];
      try {
        let replied: () => void = () => {};
        const reply = new Promise<boolean>((resolve) => { replied = () => resolve(true); this.stop.signal.addEventListener('abort', () => resolve(false)); });
        offs.push(await link.subscribe(service, ZWIFT_ASYNC, (bytes) => {
          const data = parseRidingData(bytes);
          if (data) {
            if (this.debugCount++ % 20 === 0) console.log(`TRAINER zwift ${JSON.stringify(data)}`);
            this.onData({ powerW: data.powerW, cadenceRpm: data.cadenceRpm, virtualSpeedKmh: data.speedKmh });
          } else if (bytes[0] !== ZOp.Log) {
            console.log(`TRAINER zwift async ${toHex(bytes.subarray(0, 24))}`);
          }
        }));
        offs.push(await link.subscribe(service, ZWIFT_SYNC_TX, (bytes) => {
          if (isRideOnReply(bytes)) replied();
          const gear = parseGearResponse(bytes);
          console.log(gear != null ? `TRAINER zwift gear confirmed ${gear}` : `TRAINER zwift sync ${toHex(bytes.subarray(0, 24))}`);
        }));
        this.zwift = { service, withResponse: rx.properties.write };

        await this.writeZwift(TRAINER_RIDE_ON);
        if (await Promise.race([reply, sleep(3000).then(() => false)])) {
          await this.writeZwift(LOG_LEVEL);
          return true;
        }
        this.log(`No reply to Zwift handshake on ${service.slice(4, 8)}`);
      } catch (e) {
        this.log(`Zwift protocol failed on ${service.slice(4, 8)}: ${message(e)}`);
      }
      offs.forEach((off) => off());
      this.zwift = undefined;
    }
    return false;
  }

  private writeZwift(bytes: Uint8Array) {
    const z = this.zwift;
    return z ? this.write(z.service, ZWIFT_SYNC_RX, bytes, z.withResponse) : Promise.resolve(true);
  }

  /**
   * Send a state unless it is what was sent last. One that fails counts as not
   * sent, so the next call tries again, up to `TRIES` times in a row. Returns
   * whether a write was started.
   */
  private sendState(kind: 'sim' | 'phys' | 'ftms', bytes: Uint8Array, write: (b: Uint8Array) => Promise<boolean>, onFail?: () => void) {
    const key = toHex(bytes), last = this.sent.get(kind);
    if (last?.key === key) return false;
    const now = { key, fails: last?.fails ?? 0 };
    this.sent.set(kind, now);
    void write(bytes).then((ok) => {
      if (ok) { now.fails = 0; return; }
      now.fails++;
      if (this.sent.get(kind) !== now) return; // something newer is on its way
      if (now.fails < TRIES) { now.key = ''; onFail?.(); }
      else now.fails = 0; // enough for this state; the next change starts afresh
    });
    return true;
  }

  /**
   * Zwift-protocol state: road gradient plus virtual gear. Only sends what
   * changed. The gradient goes first because trainers ignore gear commands
   * until a gradient has been sent at least once.
   */
  setZwiftState(sim: ZwiftSim, phys: ZwiftPhysical) {
    if (this.mode !== 'zwift') return;
    const send = (b: Uint8Array) => this.writeZwift(b);
    // A gear that follows a lost gradient may have been ignored: send it again too.
    const again = () => { const p = this.sent.get('phys'); if (p) p.key = ''; };
    if (this.sendState('sim', encodeSimulation(sim), send, again)) console.log(`ZSIM grade=${sim.gradePct.toFixed(2)}% cwa=${sim.cwa} crr=${sim.crr}`);
    if (this.sendState('phys', encodePhysical(phys), send)) {
      console.log(`ZGEAR ratio=${phys.gearRatio}`);
      void this.writeZwift(GET_GEAR); // Zwift confirms each gear change this way
    }
  }

  /** Writes run one at a time (GattLink queues them), which FTMS also requires. Failures are logged; false if it failed. */
  private write(service: string, char: string, bytes: Uint8Array, withResponse = true): Promise<boolean> {
    if (!this.link?.connected) return Promise.resolve(true); // a new link starts with nothing sent
    return this.link.write(service, char, bytes, withResponse).then(() => true, (e) => { this.log(`Write failed: ${message(e)}`); return false; });
  }

  get supportsSimulation() {
    return this.mode === 'ftms';
  }

  /** Only sends what changed. Returns whether a write was started. */
  setSimulation(gradePct: number, crr: number, cwKgM: number) {
    if (this.mode !== 'ftms') return false;
    return this.sendState('ftms', setSimulation(gradePct, crr, cwKgM), (b) => this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, b));
  }

  setTargetPower(watts: number) {
    if (this.mode === 'ftms') return this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, setTargetPower(watts));
    if (this.mode === 'wahoo') return this.write(CPS_SERVICE, WAHOO_TRAINER_CONTROL, wahooSetErg(watts));
    return Promise.resolve(true);
  }

  /** Also gives up an attempt to connect that is under way. */
  disconnect() {
    this.stop.abort();
    this.link?.close();
  }
}

// ---------------------------------------------------------------------------

export class ControllerConnection {
  private link?: GattLink;
  private stop = new AbortController();
  private edges = new ShiftEdgeDetector();
  private padEdges = new PadEdgeDetector();
  /** Game input: every button press and release (Zwift Ride / Click v2 only). */
  onPad?: (button: PadButton, down: boolean) => void;
  private service?: string;
  private hasMotor = false;
  private buzzing = false;

  constructor(
    private onShift: (b: ShiftButton) => void,
    private onDisconnect: () => void,
    private log: Log,
    private onBattery?: (pct: number) => void,
  ) {}

  get connected() {
    return this.link?.connected ?? false;
  }

  /** Short haptic buzz on the controller. Skipped while a buzz is in flight, so fast shifting doesn't queue writes. */
  vibrate() {
    if (!this.connected || !this.service || !this.hasMotor || this.buzzing) return;
    this.buzzing = true;
    this.link!.write(this.service, ZWIFT_SYNC_RX, VIBRATE, false)
      .catch((e) => this.log(`Vibrate failed: ${message(e)}`))
      .finally(() => { this.buzzing = false; });
  }

  async connect(device: BluetoothDevice) {
    const link = await GattLink.connect(device, () => {
      this.releaseAll();
      this.onDisconnect();
    }, this.stop.signal);
    this.link = link;
    this.hasMotor = canVibrate(kindFromName(device.name));
    const service = ZWIFT_SERVICES.find((s) => link.hasService(s));
    if (!service) throw new Error('Zwift controller service not found');
    this.service = service;

    const handle = (label: string) => (bytes: Uint8Array) => {
      // Raw packets go to the browser console for protocol debugging: filter by "ZWIFT".
      if (bytes[0] !== 0x15) console.log(`ZWIFT ${label} ${toHex(bytes)}`);
      const ev = parseControllerMessage(bytes);
      if (ev.type === 'buttons') {
        if (ev.pad) this.updatePad(ev.pad);
        for (const b of this.edges.update(ev.pressed)) {
          if (b !== 'shiftUp' && b !== 'shiftDown') continue; // the arrow pad belongs to the game
          this.log(b === 'shiftUp' ? 'Shift up' : 'Shift down');
          this.vibrate();
          this.onShift(b);
        }
      } else if (ev.type === 'battery') {
        this.onBattery?.(ev.percent);
      } else if (ev.type === 'handshake') {
        this.log(`Controller handshake OK (${toHex(bytes.subarray(6, 8))})`);
      } else if (ev.type === 'other' && ev.opcode !== 0x15) {
        this.log(`${label} 0x${ev.opcode.toString(16)}: ${toHex(bytes.subarray(0, 16))}`);
      }
    };
    await link.subscribe(service, ZWIFT_ASYNC, handle('async'));
    await link.subscribe(service, ZWIFT_SYNC_TX, handle('sync'));
    await link.write(service, ZWIFT_SYNC_RX, RIDE_ON, false);
    this.log('Controller connected, sent RideOn');
  }

  private updatePad(now: Set<PadButton>) {
    const e = this.padEdges.update(now);
    e.pressed.forEach((b) => this.onPad?.(b, true));
    e.released.forEach((b) => this.onPad?.(b, false));
  }

  /** Nothing stays held in the game when the link goes away mid-press. */
  private releaseAll() {
    this.updatePad(new Set());
  }

  /** Also gives up an attempt to connect that is under way. */
  disconnect() {
    this.stop.abort();
    this.link?.close();
    this.releaseAll();
  }
}

// ---------------------------------------------------------------------------

/** Any standard heart rate strap. Not wired up yet; the device needs HR_SERVICE in its chooser filter. */
export class HeartRateConnection {
  private link?: GattLink;

  constructor(private onBpm: (bpm: number) => void, private onDisconnect: () => void) {}

  async connect(device: BluetoothDevice) {
    this.link = await GattLink.connect(device, () => this.onDisconnect());
    await this.link.subscribe(HR_SERVICE, HR_MEASUREMENT, (bytes) => {
      const bpm = parseHeartRate(bytes);
      if (bpm != null && bpm > 0) this.onBpm(bpm);
    });
  }

  disconnect() {
    this.link?.close();
  }
}
