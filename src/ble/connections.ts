// Glue between react-native-ble-plx and the pure protocol modules.
import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, type Device, type Subscription } from 'react-native-ble-plx';
import { base64ToBytes, bytesToBase64, sameUuid, toHex } from './bytes';
import {
  CPS_MEASUREMENT, CPS_SERVICE, WAHOO_TRAINER_CONTROL, cadenceFromCrank,
  parsePowerMeasurement, wahooSetErg, wahooUnlock, type PowerMeasurement,
} from './cyclingPower';
import {
  FTMS_CONTROL_POINT, FTMS_INDOOR_BIKE_DATA, FTMS_SERVICE, parseControlResponse,
  parseIndoorBikeData, requestControl, setSimulation, setTargetPower, startOrResume, type BikeData,
} from './ftms';
import {
  PadEdgeDetector, RIDE_ON, ShiftEdgeDetector, ZWIFT_ASYNC, ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE, ZWIFT_SYNC_RX,
  ZWIFT_SYNC_TX, VIBRATE, canVibrate, parseControllerMessage, zwiftKindFromManufacturerData,
  type PadButton, type ShiftButton, type ZwiftDeviceKind,
} from './zwiftController';
import { HR_MEASUREMENT, HR_SERVICE, parseHeartRate } from './heartRate';
import {
  GET_GEAR, LOG_LEVEL, TRAINER_RIDE_ON, ZOp, encodePhysical, encodeSimulation, isRideOnReply,
  parseGearResponse, parseRidingData, type ZwiftPhysical, type ZwiftSim,
} from './zwiftTrainer';

export const ble = new BleManager();

export type Log = (msg: string) => void;

export async function ensureBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS prompts on first use (Info.plist text)
  const api = Number(Platform.Version);
  const perms = api >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  // Ask for notifications here too (optional), so the ongoing-ride
  // notification doesn't prompt in the middle of starting a ride.
  const extra = api >= 33 ? [PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS] : [];
  const res = await PermissionsAndroid.requestMultiple([...perms, ...extra]);
  return perms.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

export type DeviceRole = 'trainer' | 'controller' | 'hr';

export interface FoundDevice {
  id: string;
  name: string;
  role: DeviceRole;
  kind?: ZwiftDeviceKind;
  rssi: number | null;
}

export function classify(d: Device): FoundDevice | null {
  const name = d.localName ?? d.name ?? '';
  const uuids = d.serviceUUIDs ?? [];
  const kind = zwiftKindFromManufacturerData(d.manufacturerData);
  const isZwiftSvc = uuids.some((u) => sameUuid(u, ZWIFT_SERVICE) || sameUuid(u, ZWIFT_RIDE_SERVICE));
  if (kind || isZwiftSvc) {
    // BikeControl skips the Ride's right unit: the left unit relays both sides.
    if (kind === 'rideRight') return null;
    const label = kind === 'rideLeft' ? 'Zwift Ride (both sides)' : name || `Zwift ${kind ?? 'controller'}`;
    return { id: d.id, name: label, role: 'controller', kind: kind ?? 'unknown', rssi: d.rssi };
  }
  const isTrainer = uuids.some((u) => sameUuid(u, FTMS_SERVICE) || sameUuid(u, CPS_SERVICE)) || /kickr/i.test(name);
  if (isTrainer) return { id: d.id, name: name || 'Trainer', role: 'trainer', rssi: d.rssi };
  if (uuids.some((u) => sameUuid(u, HR_SERVICE))) return { id: d.id, name: name || 'Heart rate', role: 'hr', rssi: d.rssi };
  return null;
}

export function startScan(onFound: (d: FoundDevice) => void, onError: (e: Error) => void) {
  ble.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
    if (error) return onError(error);
    const found = device && classify(device);
    if (found) onFound(found);
  });
  return () => ble.stopDeviceScan();
}

async function connect(id: string, onDisconnect: () => void): Promise<{ device: Device; sub: Subscription }> {
  // refreshGatt: Android caches the GATT table of bonded devices. After a
  // firmware update (e.g. a KICKR adding services) the cache is stale and every
  // write/subscribe lands on the wrong handle. Force a fresh discovery.
  // requestMTU: Zwift-protocol frames can exceed the default 20-byte payload (Android; iOS negotiates itself).
  const device = await ble.connectToDevice(id, { timeout: 10000, refreshGatt: 'OnConnected', requestMTU: 247 });
  await device.discoverAllServicesAndCharacteristics();
  const sub = device.onDisconnected(() => onDisconnect());
  return { device, sub };
}

// ---------------------------------------------------------------------------

/**
 * zwift:    Zwift's trainer protocol; the trainer does virtual shifting itself (best)
 * ftms:     FTMS simulation mode; the app emulates virtual shifting
 * wahoo:    legacy Wahoo control, ERG only
 * readonly: power data only
 */
export type TrainerMode = 'zwift' | 'ftms' | 'wahoo' | 'readonly';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TrainerConnection {
  mode: TrainerMode = 'readonly';
  private device?: Device;
  private subs: Subscription[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private lastPm?: PowerMeasurement;
  private debugCount = 0;
  private zwift?: { service: string; withResponse: boolean };
  private zSent = { sim: '', phys: '' };

  constructor(
    private onData: (d: BikeData) => void,
    private onDisconnect: () => void,
    private log: Log,
  ) {}

  async connect(id: string, opts: { native?: boolean } = {}) {
    const { device, sub } = await connect(id, () => this.handleDisconnect());
    this.device = device;
    this.subs.push(sub);
    this.zSent = { sim: '', phys: '' };
    const services = await device.services();
    console.log(`TRAINER services ${services.map((s) => s.uuid).join(' ')}`);
    const has = (uuid: string) => services.some((s) => sameUuid(s.uuid, uuid));

    if (has(FTMS_SERVICE)) {
      this.subs.push(device.monitorCharacteristicForService(FTMS_SERVICE, FTMS_INDOOR_BIKE_DATA, (err, c) => {
        if (err) { this.log(`Bike data subscribe error: ${err.message} (${err.errorCode}, att ${err.attErrorCode}, android ${err.androidErrorCode})`); return; }
        if (!c?.value) return;
        const bytes = base64ToBytes(c.value);
        const data = parseIndoorBikeData(bytes);
        if (this.debugCount++ % 20 === 0) console.log(`TRAINER ibd ${toHex(bytes)} => ${JSON.stringify(data)}`);
        this.onData(data);
      }));
      this.subs.push(device.monitorCharacteristicForService(FTMS_SERVICE, FTMS_CONTROL_POINT, (err, c) => {
        if (err) { this.log(`Control point subscribe error: ${err.message} (${err.errorCode}, att ${err.attErrorCode}, android ${err.androidErrorCode})`); return; }
        if (!c?.value) return;
        const raw = base64ToBytes(c.value);
        const r = parseControlResponse(raw);
        if (!r) console.log(`TRAINER cp ${toHex(raw)}`);
        if (r && !r.ok) this.log(`FTMS op 0x${r.op.toString(16)} failed (result ${r.result})`);
      }));
    }

    // Prefer Zwift's protocol: the trainer then does virtual shifting itself, as with Zwift.
    // FTMS data notifications stay on; FTMS control is NOT requested so the two don't conflict.
    if (opts.native !== false && (await this.tryZwiftProtocol(device, services))) {
      this.mode = 'zwift';
      this.log('Trainer connected (Zwift virtual shifting)');
      return;
    }

    if (has(FTMS_SERVICE)) {
      this.mode = 'ftms';
      await this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, requestControl());
      await this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, startOrResume());
      this.log('Trainer connected (FTMS)');
    } else if (has(CPS_SERVICE)) {
      this.subs.push(device.monitorCharacteristicForService(CPS_SERVICE, CPS_MEASUREMENT, (err, c) => {
        if (err || !c?.value) return;
        const pmBytes = base64ToBytes(c.value);
        if (this.debugCount++ % 4 === 0) console.log(`TRAINER cps ${toHex(pmBytes)}`);
        const pm = parsePowerMeasurement(pmBytes);
        const cadence = this.lastPm ? cadenceFromCrank(this.lastPm, pm) : undefined;
        if (pm.crankRevs != null) this.lastPm = pm;
        this.onData({ powerW: pm.powerW, cadenceRpm: cadence });
      }));
      const chars = await device.characteristicsForService(CPS_SERVICE);
      if (chars.some((c) => sameUuid(c.uuid, WAHOO_TRAINER_CONTROL))) {
        this.mode = 'wahoo';
        this.subs.push(device.monitorCharacteristicForService(CPS_SERVICE, WAHOO_TRAINER_CONTROL, () => {}));
        await this.write(CPS_SERVICE, WAHOO_TRAINER_CONTROL, wahooUnlock());
        this.log('Trainer connected (Wahoo legacy control)');
      } else {
        this.log('Trainer connected (power only; no resistance control)');
      }
    } else {
      throw new Error('Device has neither FTMS nor Cycling Power service');
    }
  }

  /** Handshake over Zwift's trainer protocol. Returns false if the trainer doesn't answer. */
  private async tryZwiftProtocol(device: Device, services: { uuid: string }[]): Promise<boolean> {
    for (const svcUuid of [ZWIFT_RIDE_SERVICE, ZWIFT_SERVICE]) {
      const svc = services.find((s) => sameUuid(s.uuid, svcUuid));
      if (!svc) continue;
      const chars = await device.characteristicsForService(svc.uuid);
      const rx = chars.find((c) => sameUuid(c.uuid, ZWIFT_SYNC_RX));
      if (!rx || !chars.some((c) => sameUuid(c.uuid, ZWIFT_ASYNC)) || !chars.some((c) => sameUuid(c.uuid, ZWIFT_SYNC_TX))) continue;

      let replied: () => void = () => {};
      const reply = new Promise<boolean>((resolve) => { replied = () => resolve(true); });
      const asyncSub = device.monitorCharacteristicForService(svc.uuid, ZWIFT_ASYNC, (err, c) => {
        if (err || !c?.value) return;
        const bytes = base64ToBytes(c.value);
        const data = parseRidingData(bytes);
        if (data) {
          if (this.debugCount++ % 20 === 0) console.log(`TRAINER zwift ${JSON.stringify(data)}`);
          this.onData({ powerW: data.powerW, cadenceRpm: data.cadenceRpm, virtualSpeedKmh: data.speedKmh });
        } else if (bytes[0] !== ZOp.Log) {
          console.log(`TRAINER zwift async ${toHex(bytes.subarray(0, 24))}`);
        }
      });
      const txSub = device.monitorCharacteristicForService(svc.uuid, ZWIFT_SYNC_TX, (err, c) => {
        if (err || !c?.value) return;
        const bytes = base64ToBytes(c.value);
        if (isRideOnReply(bytes)) replied();
        const gear = parseGearResponse(bytes);
        console.log(gear != null ? `TRAINER zwift gear confirmed ${gear}` : `TRAINER zwift sync ${toHex(bytes.subarray(0, 24))}`);
      });
      this.subs.push(asyncSub, txSub);
      this.zwift = { service: svc.uuid, withResponse: rx.isWritableWithResponse };

      await this.writeZwift(TRAINER_RIDE_ON);
      const ok = await Promise.race([reply, sleep(3000).then(() => false)]);
      if (ok) {
        await this.writeZwift(LOG_LEVEL);
        return true;
      }
      this.log(`No reply to Zwift handshake on ${svc.uuid.slice(4, 8)}`);
      asyncSub.remove();
      txSub.remove();
      this.subs = this.subs.filter((s) => s !== asyncSub && s !== txSub);
      this.zwift = undefined;
    }
    return false;
  }

  private writeZwift(bytes: Uint8Array) {
    const d = this.device;
    const z = this.zwift;
    if (!d || !z) return Promise.resolve();
    const p = this.queue.then(() => (z.withResponse
      ? d.writeCharacteristicWithResponseForService(z.service, ZWIFT_SYNC_RX, bytesToBase64(bytes))
      : d.writeCharacteristicWithoutResponseForService(z.service, ZWIFT_SYNC_RX, bytesToBase64(bytes))),
    ).catch((e) => this.log(`Zwift write failed: ${e?.message ?? e}`));
    this.queue = p;
    return p;
  }

  /**
   * Zwift-protocol state: road gradient plus virtual gear. Only sends what
   * changed. The gradient goes first because trainers ignore gear commands
   * until a gradient has been sent at least once.
   */
  setZwiftState(sim: ZwiftSim, phys: ZwiftPhysical) {
    if (this.mode !== 'zwift') return;
    const simMsg = encodeSimulation(sim);
    const simKey = toHex(simMsg);
    if (simKey !== this.zSent.sim) {
      this.zSent.sim = simKey;
      console.log(`ZSIM grade=${sim.gradePct.toFixed(2)}% cwa=${sim.cwa} crr=${sim.crr}`);
      this.writeZwift(simMsg);
    }
    const physMsg = encodePhysical(phys);
    const physKey = toHex(physMsg);
    if (physKey !== this.zSent.phys) {
      this.zSent.phys = physKey;
      console.log(`ZGEAR ratio=${phys.gearRatio}`);
      this.writeZwift(physMsg);
      this.writeZwift(GET_GEAR); // Zwift confirms each gear change this way
    }
  }

  /** Serialized write: FTMS allows one outstanding control-point op at a time. */
  private write(service: string, char: string, bytes: Uint8Array) {
    const d = this.device;
    if (!d) return Promise.resolve();
    const p = this.queue.then(() =>
      d.writeCharacteristicWithResponseForService(service, char, bytesToBase64(bytes)),
    ).catch((e) => this.log(`Write failed: ${e?.message ?? e}`));
    this.queue = p;
    return p;
  }

  get supportsSimulation() {
    return this.mode === 'ftms';
  }

  setSimulation(gradePct: number, crr: number, cwKgM: number) {
    if (this.mode !== 'ftms') return Promise.resolve();
    return this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, setSimulation(gradePct, crr, cwKgM));
  }

  setTargetPower(watts: number) {
    if (this.mode === 'ftms') return this.write(FTMS_SERVICE, FTMS_CONTROL_POINT, setTargetPower(watts));
    if (this.mode === 'wahoo') return this.write(CPS_SERVICE, WAHOO_TRAINER_CONTROL, wahooSetErg(watts));
    return Promise.resolve();
  }

  private handleDisconnect() {
    this.cleanup();
    this.onDisconnect();
  }

  private cleanup() {
    this.subs.forEach((s) => s.remove());
    this.subs = [];
    this.device = undefined;
    this.zwift = undefined;
  }

  async disconnect() {
    const d = this.device;
    this.cleanup();
    if (d) await d.cancelConnection().catch(() => {});
  }
}

// ---------------------------------------------------------------------------

export class ControllerConnection {
  private device?: Device;
  private subs: Subscription[] = [];
  private edges = new ShiftEdgeDetector();
  private padEdges = new PadEdgeDetector();
  /** Game input: every button press and release (Zwift Ride / Click v2 only). */
  onPad?: (button: PadButton, down: boolean) => void;
  private serviceUuid?: string;
  private buzzing = false;
  battery?: number;

  constructor(
    private onShift: (b: ShiftButton) => void,
    private onDisconnect: () => void,
    private log: Log,
    private onBattery?: (pct: number) => void,
    private kind: ZwiftDeviceKind = 'unknown',
  ) {}

  /** Short haptic buzz on the controller. Skipped while a buzz is in flight, so fast shifting doesn't queue writes. */
  vibrate() {
    const d = this.device;
    if (!d || !this.serviceUuid || !canVibrate(this.kind) || this.buzzing) return;
    this.buzzing = true;
    d.writeCharacteristicWithoutResponseForService(this.serviceUuid, ZWIFT_SYNC_RX, bytesToBase64(VIBRATE))
      .catch((e) => this.log(`Vibrate failed: ${e?.message ?? e}`))
      .finally(() => { this.buzzing = false; });
  }

  async connect(id: string) {
    const { device, sub } = await connect(id, () => {
      this.cleanup();
      this.onDisconnect();
    });
    this.device = device;
    this.subs.push(sub);
    const services = await device.services();
    const svc = services.find((s) => sameUuid(s.uuid, ZWIFT_RIDE_SERVICE))
      ?? services.find((s) => sameUuid(s.uuid, ZWIFT_SERVICE));
    if (!svc) throw new Error('Zwift controller service not found');
    this.serviceUuid = svc.uuid;

    const handle = (label: string) => (err: unknown, c: { value: string | null } | null) => {
      if (err || !c?.value) return;
      const bytes = base64ToBytes(c.value);
      // Raw packets go to logcat (tag ReactNativeJS) for protocol debugging:
      //   adb logcat -s ReactNativeJS | grep ZWIFT
      if (bytes[0] !== 0x15) console.log(`ZWIFT ${label} ${toHex(bytes)}`);
      const ev = parseControllerMessage(bytes);
      if (ev.type === 'buttons') {
        if (ev.pad) {
          const e = this.padEdges.update(ev.pad);
          e.pressed.forEach((b) => this.onPad?.(b, true));
          e.released.forEach((b) => this.onPad?.(b, false));
        }
        for (const b of this.edges.update(ev.pressed)) {
          this.log({ shiftUp: 'Shift up', shiftDown: 'Shift down', gradeUp: 'Grade up', gradeDown: 'Grade down' }[b]);
          this.vibrate();
          this.onShift(b);
        }
      } else if (ev.type === 'battery') {
        this.battery = ev.percent;
        this.onBattery?.(ev.percent);
      } else if (ev.type === 'handshake') {
        this.log(`Controller handshake OK (${toHex(bytes.subarray(6, 8))})`);
      } else if (ev.type === 'other' && ev.opcode !== 0x15) {
        this.log(`${label} 0x${ev.opcode.toString(16)}: ${toHex(bytes.subarray(0, 16))}`);
      }
    };
    this.subs.push(device.monitorCharacteristicForService(svc.uuid, ZWIFT_ASYNC, handle('async')));
    this.subs.push(device.monitorCharacteristicForService(svc.uuid, ZWIFT_SYNC_TX, handle('sync')));
    await device.writeCharacteristicWithoutResponseForService(svc.uuid, ZWIFT_SYNC_RX, bytesToBase64(RIDE_ON));
    this.log('Controller connected, sent RideOn');
  }

  private cleanup() {
    this.subs.forEach((s) => s.remove());
    this.subs = [];
    this.device = undefined;
  }

  async disconnect() {
    const d = this.device;
    this.cleanup();
    if (d) await d.cancelConnection().catch(() => {});
  }
}

// ---------------------------------------------------------------------------

export class HeartRateConnection {
  private device?: Device;
  private subs: Subscription[] = [];

  constructor(
    private onBpm: (bpm: number) => void,
    private onDisconnect: () => void,
    private log: Log,
  ) {}

  async connect(id: string) {
    const { device, sub } = await connect(id, () => {
      this.cleanup();
      this.onDisconnect();
    });
    this.device = device;
    this.subs.push(sub);
    this.subs.push(device.monitorCharacteristicForService(HR_SERVICE, HR_MEASUREMENT, (err, c) => {
      if (err) { this.log(`Heart rate error: ${err.message}`); return; }
      if (!c?.value) return;
      const bpm = parseHeartRate(base64ToBytes(c.value));
      if (bpm != null && bpm > 0) this.onBpm(bpm);
    }));
    this.log('Heart rate connected');
  }

  private cleanup() {
    this.subs.forEach((s) => s.remove());
    this.subs = [];
    this.device = undefined;
  }

  async disconnect() {
    const d = this.device;
    this.cleanup();
    if (d) await d.cancelConnection().catch(() => {});
  }
}
