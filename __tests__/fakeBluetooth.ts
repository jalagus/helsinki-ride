// A stand-in for Web Bluetooth devices. Like a real browser, it rejects
// operations that overlap on one device.
import { fullUuid } from '../src/ble/bytes';

type Props = { write?: boolean };

export class FakeDevice extends EventTarget {
  writes: { char: string; hex: string }[] = [];
  /** Called on each write; use it to answer with `notify`. */
  onWrite?: (char: string, hex: string) => void;
  connects = 0;
  failConnects = 0;
  /** How many of the next links leave their first subscription without an answer. */
  mute = 0;
  private busy = false;
  private chars = new Map<string, EventTarget & { value?: DataView; on?: boolean }>();
  gatt: { connected: boolean; connect: () => Promise<unknown>; disconnect: () => void; getPrimaryServices: () => Promise<unknown> };

  constructor(public id: string, public name: string, services: Record<string, Record<string, Props>>) {
    super();
    const svcList = Object.entries(services).map(([svc, chars]) => {
      const list = Object.entries(chars).map(([uuid, properties]) => this.makeChar(fullUuid(uuid), properties));
      return { uuid: fullUuid(svc), getCharacteristics: () => this.op(() => list) };
    });
    this.gatt = {
      connected: false,
      connect: async () => {
        this.connects++;
        if (this.failConnects-- > 0) throw new Error('out of range');
        this.gatt.connected = true;
        return this.gatt;
      },
      disconnect: () => this.drop(),
      getPrimaryServices: () => this.op(() => svcList),
    };
  }

  drop() {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.chars.forEach((c) => { c.on = false; });
    this.busy = false;
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }

  notify(uuid: string, bytes: number[]) {
    const c = this.chars.get(fullUuid(uuid));
    if (!c?.on) return;
    c.value = new DataView(Uint8Array.from(bytes).buffer);
    c.dispatchEvent(new Event('characteristicvaluechanged'));
  }

  as() {
    return this as unknown as BluetoothDevice;
  }

  private async op<T>(fn: () => T): Promise<T> {
    if (!this.gatt.connected) throw new Error('GATT Server is disconnected');
    if (this.busy) throw new Error('GATT operation already in progress.');
    this.busy = true;
    await new Promise((r) => setTimeout(r, 1));
    this.busy = false;
    return fn();
  }

  private makeChar(uuid: string, properties: Props) {
    const write = (data: Uint8Array) => this.op(() => {
      const hex = Array.from(data, (b) => b.toString(16).padStart(2, '0')).join(' ');
      this.writes.push({ char: uuid, hex });
      this.onWrite?.(uuid, hex);
    });
    const c = Object.assign(new EventTarget(), {
      uuid,
      properties: { write: false, ...properties },
      value: undefined as DataView | undefined,
      on: false,
      startNotifications: () => {
        if (this.mute > 0) { this.mute--; this.busy = true; return new Promise(() => {}); }
        return this.op(() => { c.on = true; return c; });
      },
      writeValueWithResponse: write,
      writeValueWithoutResponse: write,
    });
    this.chars.set(uuid, c);
    return c;
  }
}

const ASYNC = '00000002-19ca-4651-86e5-fa29dcdd09d1';
const RX = '00000003-19ca-4651-86e5-fa29dcdd09d1';
const TX = '00000004-19ca-4651-86e5-fa29dcdd09d1';
export const uuids = { ASYNC, RX, TX, IBD: '2ad2', CP: '2ad9' };
const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];

export function fakeTrainer({ zwift = true } = {}) {
  const d = new FakeDevice('trainer-1', 'KICKR CORE 1234', {
    1826: { '2ad2': {}, '2ad9': { write: true } },
    fc82: { [ASYNC]: {}, [RX]: { write: true }, [TX]: {} },
  });
  d.onWrite = (_, hex) => { if (zwift && hex.startsWith('52 69 64 65')) d.notify(TX, RIDE_ON); };
  return d;
}

export function fakeRide() {
  const d = new FakeDevice('ride-1', 'Zwift Ride', { fc82: { [ASYNC]: {}, [RX]: {}, [TX]: {} } });
  d.onWrite = (_, hex) => { if (hex.startsWith('52 69 64 65')) d.notify(TX, [...RIDE_ON, 1, 0]); };
  return d;
}

/** A Ride notification with the given button bits held (a clear bit means pressed). */
export function ridePacket(heldBits: number) {
  const n = 0xffff & ~heldBits;
  return [0x23, 0x08, (n & 0x7f) | 0x80, ((n >> 7) & 0x7f) | 0x80, n >> 14];
}
