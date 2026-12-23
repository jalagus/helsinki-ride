// Bluetooth SIG Fitness Machine Service (FTMS). Current KICKR CORE firmware
// exposes this, and it's what Zwift and most other apps use to control the trainer.
import { Reader } from './bytes';

export const FTMS_SERVICE = '00001826-0000-1000-8000-00805f9b34fb';
export const FTMS_INDOOR_BIKE_DATA = '00002ad2-0000-1000-8000-00805f9b34fb';
export const FTMS_CONTROL_POINT = '00002ad9-0000-1000-8000-00805f9b34fb';
export const FTMS_STATUS = '00002ada-0000-1000-8000-00805f9b34fb';

export interface BikeData {
  speedKmh?: number;
  cadenceRpm?: number;
  distanceM?: number;
  powerW?: number;
  heartRate?: number;
  /** Road speed computed by the trainer itself (Zwift protocol virtual shifting). */
  virtualSpeedKmh?: number;
}

/** Parse an Indoor Bike Data (0x2AD2) notification. */
export function parseIndoorBikeData(bytes: Uint8Array): BikeData {
  const r = new Reader(bytes);
  const flags = r.u16();
  const out: BikeData = {};
  const has = (bit: number) => (flags & (1 << bit)) !== 0;
  // Bit 0 is "More Data". When it's CLEAR, instantaneous speed is present.
  if (!has(0)) out.speedKmh = r.u16() / 100;
  if (has(1)) r.skip(2); // average speed
  if (has(2)) out.cadenceRpm = r.u16() / 2;
  if (has(3)) r.skip(2); // average cadence
  if (has(4)) out.distanceM = r.u24();
  if (has(5)) r.skip(2); // resistance level
  if (has(6)) out.powerW = r.s16();
  if (has(7)) r.skip(2); // average power
  if (has(8)) r.skip(5); // expended energy
  if (has(9)) out.heartRate = r.u8();
  return out;
}

export const FtmsOp = {
  RequestControl: 0x00,
  Reset: 0x01,
  SetTargetResistance: 0x04,
  SetTargetPower: 0x05,
  StartOrResume: 0x07,
  StopOrPause: 0x08,
  SetSimulation: 0x11,
  ResponseCode: 0x80,
} as const;

export const requestControl = () => Uint8Array.of(FtmsOp.RequestControl);
export const startOrResume = () => Uint8Array.of(FtmsOp.StartOrResume);

export function setTargetPower(watts: number): Uint8Array {
  const w = Math.max(0, Math.min(2000, Math.round(watts)));
  return Uint8Array.of(FtmsOp.SetTargetPower, w & 0xff, (w >> 8) & 0xff);
}

/** Simulation params: grade in percent, crr unitless, cw = 0.5·ρ·CdA in kg/m. */
export function setSimulation(gradePct: number, crr = 0.004, cwKgM = 0.2, windMs = 0): Uint8Array {
  const wind = Math.round(windMs * 1000);
  const grade = Math.round(gradePct * 100);
  return Uint8Array.of(
    FtmsOp.SetSimulation,
    wind & 0xff, (wind >> 8) & 0xff,
    grade & 0xff, (grade >> 8) & 0xff,
    Math.round(crr * 10000) & 0xff,
    Math.round(cwKgM * 100) & 0xff,
  );
}

/** Control point indication: [0x80, requestOp, result]. result 1 = success. */
export function parseControlResponse(bytes: Uint8Array): { op: number; ok: boolean; result: number } | null {
  if (bytes.length < 3 || bytes[0] !== FtmsOp.ResponseCode) return null;
  return { op: bytes[1], ok: bytes[2] === 0x01, result: bytes[2] };
}
