// Fallback for trainer firmware without FTMS: the Cycling Power Service
// (0x1818) for data, plus Wahoo's proprietary trainer control characteristic.
import { Reader } from './bytes';

export const CPS_SERVICE = '00001818-0000-1000-8000-00805f9b34fb';
export const CPS_MEASUREMENT = '00002a63-0000-1000-8000-00805f9b34fb';
export const WAHOO_TRAINER_CONTROL = 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b';

export interface PowerMeasurement {
  powerW: number;
  crankRevs?: number;
  crankEventTime?: number; // 1/1024 s
}

export function parsePowerMeasurement(bytes: Uint8Array): PowerMeasurement {
  const r = new Reader(bytes);
  const flags = r.u16();
  const out: PowerMeasurement = { powerW: r.s16() };
  if (flags & 0x01) r.skip(1); // pedal power balance
  if (flags & 0x04) r.skip(2); // accumulated torque
  if (flags & 0x10) r.skip(6); // wheel revolution data
  if (flags & 0x20 && r.remaining >= 4) {
    out.crankRevs = r.u16();
    out.crankEventTime = r.u16();
  }
  return out;
}

/** Derive cadence from two successive crank measurements (handles uint16 rollover). */
export function cadenceFromCrank(prev: PowerMeasurement, cur: PowerMeasurement): number | undefined {
  if (prev.crankRevs == null || cur.crankRevs == null) return undefined;
  const revs = (cur.crankRevs - prev.crankRevs + 0x10000) & 0xffff;
  const ticks = (cur.crankEventTime! - prev.crankEventTime! + 0x10000) & 0xffff;
  if (ticks === 0) return undefined; // no new crank event since last packet
  return (revs / (ticks / 1024)) * 60;
}

export const wahooUnlock = () => Uint8Array.of(0x20, 0xee, 0xfc);
export function wahooSetErg(watts: number): Uint8Array {
  const w = Math.max(0, Math.min(2000, Math.round(watts)));
  return Uint8Array.of(0x42, w & 0xff, (w >> 8) & 0xff);
}
