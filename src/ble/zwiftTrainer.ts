// Zwift's trainer protocol ("Zwift Hub" / ZP): how Zwift does virtual
// shifting on trainers with a built-in implementation (Zwift Hub, KICKR CORE
// Zwift One / Zwift Cog). The app sends the virtual gear ratio and the road
// gradient; the trainer's firmware works out the resistance itself.
//
// Reverse-engineered; sources: qdomyos-zwift (zwift_hub.proto, ftmsbike.cpp
// zwiftPlayInit), incyclist/devices (ble/zwift/play), OpenBikeControl zp.proto,
// csanz91/kickr_esp32, makinolo.com "Zwift trainer protocol".
//
// Framing: [opcode][protobuf]. Characteristics are the same UUIDs as the
// Zwift controllers (…0002 notify, …0003 write, …0004 indicate), under either
// service 00000001-19ca-… or 0000fc82-….
import { decodeProtobuf, firstInt } from './protobuf';

/** "RideOn" + 02 01, the form Zwift sends to trainers. */
export const TRAINER_RIDE_ON = Uint8Array.of(0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e, 0x02, 0x01);
/** LOG_LEVEL_SET 5. Zwift sends it right after the handshake. */
export const LOG_LEVEL = Uint8Array.of(0x41, 0x08, 0x05);
/** GET data object 520 (SIM_VIRT_GEAR_RATIO). Zwift sends it after each gear change to confirm it. */
export const GET_GEAR = Uint8Array.of(0x00, 0x08, 0x88, 0x04);

export const ZOp = {
  RidingData: 0x03,
  ConfigSet: 0x04, // "HubCommand"
  Log: 0x2a,
  GetResponse: 0x3c,
  RideOn: 0x52,
} as const;

// Zwift's sim defaults. The gear has no effect if CWa or Crr is 0.
export const ZWIFT_CWA = 0.51;
export const ZWIFT_CRR = 0.004;

// --- protobuf encoding --------------------------------------------------------
function varint(n: number): number[] {
  const out: number[] = [];
  let v = Math.max(0, Math.round(n));
  while (v > 0x7f) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
}
const zigzag = (n: number) => (n >= 0 ? 2 * n : -2 * n - 1);
const vField = (field: number, value: number) => [field << 3, ...varint(value)];
const mField = (field: number, body: number[]) => [(field << 3) | 2, ...varint(body.length), ...body];

export interface ZwiftSim {
  gradePct: number;
  windMs?: number;
  cwa?: number;
  crr?: number;
}

/** HubCommand { 4: SimulationParam { 1: wind sint32 ×100, 2: incline sint32 ×100, 3: CWa ×10000, 4: Crr ×100000 } } */
export function encodeSimulation(s: ZwiftSim): Uint8Array {
  const body = [
    ...vField(1, zigzag(Math.round((s.windMs ?? 0) * 100))),
    ...vField(2, zigzag(Math.round(s.gradePct * 100))),
    ...vField(3, Math.round((s.cwa ?? ZWIFT_CWA) * 10000)),
    ...vField(4, Math.round((s.crr ?? ZWIFT_CRR) * 100000)),
  ];
  return Uint8Array.from([ZOp.ConfigSet, ...mField(4, body)]);
}

export interface ZwiftPhysical {
  gearRatio: number;
  bikeKg?: number;
  riderKg?: number;
}

/** HubCommand { 5: PhysicalParam { 2: gear ratio ×10000, 4: bike kg ×100, 5: rider kg ×100 } } */
export function encodePhysical(p: ZwiftPhysical): Uint8Array {
  const body = [
    ...vField(2, Math.round(p.gearRatio * 10000)),
    ...(p.bikeKg != null ? vField(4, Math.round(p.bikeKg * 100)) : []),
    ...(p.riderKg != null ? vField(5, Math.round(p.riderKg * 100)) : []),
  ];
  return Uint8Array.from([ZOp.ConfigSet, ...mField(5, body)]);
}

/** HubCommand { 3: target power W }, ERG mode. */
export function encodeErg(watts: number): Uint8Array {
  return Uint8Array.from([ZOp.ConfigSet, ...vField(3, Math.max(0, Math.min(2000, watts)))]);
}

// --- decoding -------------------------------------------------------------------
export interface ZwiftRidingData {
  powerW?: number;
  cadenceRpm?: number;
  /** The trainer's virtual road speed, with the virtual gear applied. */
  speedKmh?: number;
}

/**
 * 0x03 riding data: { 1: power, 2: cadence, 3: speed in cm/s, ... }
 * Verified on a KICKR CORE: 651 at 73 rpm in gear 2.61 ≈ 23.4 km/h.
 */
export function parseRidingData(bytes: Uint8Array): ZwiftRidingData | null {
  if (bytes[0] !== ZOp.RidingData) return null;
  try {
    const f = decodeProtobuf(bytes.subarray(1));
    const speed = firstInt(f, 3);
    return {
      powerW: firstInt(f, 1),
      cadenceRpm: firstInt(f, 2),
      speedKmh: speed != null ? (speed / 100) * 3.6 : undefined,
    };
  } catch {
    return null; // fragment of a split frame
  }
}

export const isRideOnReply = (bytes: Uint8Array) =>
  bytes.length >= 6 && String.fromCharCode(...bytes.subarray(0, 6)) === 'RideOn';

/** Gear ratio from a 0x3c GET_RESPONSE for object 520: { 1: 520, 2: { 1: { 8: ratio ×10000 } } } */
export function parseGearResponse(bytes: Uint8Array): number | null {
  if (bytes[0] !== ZOp.GetResponse) return null;
  try {
    const f = decodeProtobuf(bytes.subarray(1));
    const outer = f.get(2)?.[0];
    if (!(outer instanceof Uint8Array)) return null;
    const page = decodeProtobuf(outer).get(1)?.[0];
    if (!(page instanceof Uint8Array)) return null;
    const ratio = firstInt(decodeProtobuf(page), 8);
    return ratio != null ? ratio / 10000 : null;
  } catch {
    return null;
  }
}
