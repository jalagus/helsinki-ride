// Zwift Click / Click v2 / Play / Ride controller protocol.
//
// Constants and decoding are based on the open-source BikeControl project
// (github.com/OpenBikeControl/bikecontrol, lib/bluetooth/devices/zwift/*):
// bare "RideOn" handshake, unencrypted protobuf notifications.
import { base64ToBytes } from './bytes';
import { decodeProtobuf, firstInt, zigzag } from './protobuf';

export const ZWIFT_SERVICE = '00000001-19ca-4651-86e5-fa29dcdd09d1';
export const ZWIFT_RIDE_SERVICE = '0000fc82-0000-1000-8000-00805f9b34fb';
export const ZWIFT_ASYNC = '00000002-19ca-4651-86e5-fa29dcdd09d1'; // notify
export const ZWIFT_SYNC_RX = '00000003-19ca-4651-86e5-fa29dcdd09d1'; // write
export const ZWIFT_SYNC_TX = '00000004-19ca-4651-86e5-fa29dcdd09d1'; // indicate

export const ZWIFT_COMPANY_ID = 0x094a;
export const RIDE_ON = Uint8Array.from('RideOn', (c) => c.charCodeAt(0));

/**
 * Haptic buzz command written to SYNC_RX (opcode 0x12 = PlayCommand).
 * From BikeControl, which sends it on every shift. Only Play and Ride have a
 * vibration motor; the Clicks don't.
 */
export const VIBRATE = Uint8Array.of(0x12, 0x12, 0x08, 0x0a, 0x06, 0x08, 0x02, 0x10, 0x00, 0x18, 0x20);

export const canVibrate = (kind: ZwiftDeviceKind) =>
  kind === 'playLeft' || kind === 'playRight' || kind === 'rideLeft' || kind === 'rideRight';

export type ZwiftDeviceKind =
  | 'click' | 'clickV2' | 'playLeft' | 'playRight' | 'rideLeft' | 'rideRight' | 'unknown';

const KIND_BY_BYTE: Record<number, ZwiftDeviceKind> = {
  0x09: 'click',
  0x0a: 'clickV2', // marked "unconfirmed" upstream
  0x0b: 'clickV2',
  0x02: 'playRight',
  0x03: 'playLeft',
  0x0e: 'playRight', // Play firmware 2
  0x07: 'rideRight',
  0x08: 'rideLeft',
};

/**
 * Identify a Zwift controller from base64 manufacturer data as returned by
 * ble-plx. The layout is [companyId LE (2 bytes), deviceType, ...].
 */
export function zwiftKindFromManufacturerData(b64?: string | null): ZwiftDeviceKind | null {
  if (!b64) return null;
  const d = base64ToBytes(b64);
  if (d.length < 3) return null;
  const company = d[0] | (d[1] << 8);
  if (company !== ZWIFT_COMPANY_ID) return null;
  return KIND_BY_BYTE[d[2]] ?? 'unknown';
}

export const Opcode = {
  PlayNotification: 0x07,
  Idle: 0x15,
  Battery: 0x19,
  RideNotification: 0x23, // Ride + Click v2
  ClickNotification: 0x37, // Click v1
  RideOnReply: 0x52, // 'R'
} as const;

/** Controller actions: virtual shifting, plus grade up/down on the Ride's arrow pad. */
export type ShiftButton = 'shiftUp' | 'shiftDown' | 'gradeUp' | 'gradeDown';

/**
 * Every button on the Zwift Ride, for game input. `up`, `down` and the four
 * shift levers are confirmed on real hardware; the rest follow BikeControl's
 * table and have NOT been checked on a device yet (see docs/zwift-hardware.md).
 */
export type PadButton =
  | 'left' | 'up' | 'right' | 'down' | 'a' | 'b' | 'y' | 'z'
  | 'shiftUpL' | 'shiftDownL' | 'powerUpL' | 'onOffL'
  | 'shiftUpR' | 'shiftDownR' | 'powerUpR' | 'onOffR'
  | 'paddleL' | 'paddleR';

export const RIDE_BUTTON_BITS: Record<Exclude<PadButton, 'paddleL' | 'paddleR'>, number> = {
  left: 0x1, up: 0x2, right: 0x4, down: 0x8,
  a: 0x10, b: 0x20, y: 0x40, z: 0x80,
  shiftUpL: 0x100, shiftDownL: 0x200, powerUpL: 0x400, onOffL: 0x800,
  shiftUpR: 0x1000, shiftDownR: 0x2000, powerUpR: 0x4000, onOffR: 0x8000,
};

export type ControllerEvent =
  | { type: 'buttons'; pressed: Set<ShiftButton>; pad?: Set<PadButton> }
  | { type: 'battery'; percent: number }
  | { type: 'handshake' }
  | { type: 'other'; opcode: number };

// Runtime bitmask used by BikeControl's zwift_ride.dart. A bit is CLEAR when
// the button is pressed.
const RIDE_BITS = {
  // Arrow pad on the left controller.
  NAV_UP: 0x02,
  NAV_DOWN: 0x08,
  SHIFT_UP_L: 0x100,
  SHIFT_DN_L: 0x200,
  SHIFT_UP_R: 0x1000,
  SHIFT_DN_R: 0x2000,
} as const;

const PADDLE_FULL = 100;
const RIDE_PADDLE_THRESHOLD = 25;

// Click v1/Play button status enum: ON (pressed) = 0, OFF = 1.
// A missing field decodes as 0 under proto3 defaults, i.e. pressed.
const isOn = (v: number | undefined) => (v ?? 0) === 0;

/** Decode one notification from the ASYNC or SYNC_TX characteristic. */
export function parseControllerMessage(bytes: Uint8Array): ControllerEvent {
  if (bytes.length === 0) return { type: 'other', opcode: -1 };
  const opcode = bytes[0];
  const body = bytes.subarray(1);

  switch (opcode) {
    case Opcode.ClickNotification: {
      const f = decodeProtobuf(body);
      const pressed = new Set<ShiftButton>();
      if (isOn(firstInt(f, 1))) pressed.add('shiftUp'); // "+" button
      if (isOn(firstInt(f, 2))) pressed.add('shiftDown'); // "-" button
      return { type: 'buttons', pressed };
    }
    case Opcode.PlayNotification: {
      const f = decodeProtobuf(body);
      const pressed = new Set<ShiftButton>();
      const rightPod = isOn(firstInt(f, 1));
      // Y (up) and B (down) on either pod.
      if (isOn(firstInt(f, 2))) pressed.add('shiftUp');
      if (isOn(firstInt(f, 5))) pressed.add('shiftDown');
      // The paddle (analog LR, sint32) at full deflection counts as a shift:
      // right paddle = harder, left paddle = easier, same as Zwift's default.
      const analog = firstInt(f, 8);
      if (analog != null && Math.abs(zigzag(analog)) >= PADDLE_FULL) {
        pressed.add(rightPod ? 'shiftUp' : 'shiftDown');
      }
      return { type: 'buttons', pressed };
    }
    case Opcode.RideNotification: {
      const f = decodeProtobuf(body);
      const pressed = new Set<ShiftButton>();
      const pad = new Set<PadButton>();
      const map = firstInt(f, 1);
      if (map != null) {
        const down = (mask: number) => (map & mask) === 0;
        for (const [name, bit] of Object.entries(RIDE_BUTTON_BITS)) if (down(bit)) pad.add(name as PadButton);
        if (down(RIDE_BITS.SHIFT_UP_R) || down(RIDE_BITS.SHIFT_UP_L)) pressed.add('shiftUp');
        if (down(RIDE_BITS.SHIFT_DN_R) || down(RIDE_BITS.SHIFT_DN_L)) pressed.add('shiftDown');
        if (down(RIDE_BITS.NAV_UP)) pressed.add('gradeUp');
        if (down(RIDE_BITS.NAV_DOWN)) pressed.add('gradeDown');
      }
      // Analog paddles: field 3, repeated { 1: location (0=L, 1=R), 2: sint32 value }.
      for (const raw of f.get(3) ?? []) {
        if (!(raw instanceof Uint8Array)) continue;
        const p = decodeProtobuf(raw);
        const loc = firstInt(p, 1) ?? 0;
        const val = zigzag(firstInt(p, 2) ?? 0);
        if (Math.abs(val) >= RIDE_PADDLE_THRESHOLD) {
          if (loc === 1) { pressed.add('shiftUp'); pad.add('paddleR'); }
          else if (loc === 0) { pressed.add('shiftDown'); pad.add('paddleL'); }
        }
      }
      return { type: 'buttons', pressed, pad };
    }
    case Opcode.Battery: {
      const f = decodeProtobuf(body);
      // Zwift Ride sends battery % in field 2 (captured: 19 10 4a = 74%).
      const pct = firstInt(f, 2) ?? firstInt(f, 1);
      return pct != null ? { type: 'battery', percent: pct } : { type: 'other', opcode };
    }
    case Opcode.RideOnReply:
      return { type: 'handshake' };
    default:
      return { type: 'other', opcode };
  }
}

/**
 * Turn continuous button state into discrete shift events. Shifts fire on the
 * press edge, so a held button doesn't repeat on every notification.
 */
export class ShiftEdgeDetector {
  private prev = new Set<ShiftButton>();
  update(pressed: Set<ShiftButton>): ShiftButton[] {
    const fired: ShiftButton[] = [];
    for (const b of pressed) if (!this.prev.has(b)) fired.push(b);
    this.prev = pressed;
    return fired;
  }
}

/** Press and release edges for the full button set (game input). */
export class PadEdgeDetector {
  private prev = new Set<PadButton>();
  update(now: Set<PadButton>): { pressed: PadButton[]; released: PadButton[] } {
    const pressed = [...now].filter((b) => !this.prev.has(b));
    const released = [...this.prev].filter((b) => !now.has(b));
    this.prev = now;
    return { pressed, released };
  }
}
