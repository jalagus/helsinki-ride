// One Bluetooth connection over Web Bluetooth. Every operation goes through a
// queue, because browsers reject GATT operations that overlap on a device.
import { sameUuid } from './bytes';

const CONNECT_TIMEOUT_MS = 10000;
/** An answer takes well under a second; without a limit one that never comes would hold up the queue for good. */
const ANSWER_TIMEOUT_MS = 10000;

/** The link was up, but the device left an operation without an answer. */
export class NoAnswerError extends Error {
  constructor() { super('the device stopped answering'); }
}

export class GattLink {
  private services: BluetoothRemoteGATTService[] = [];
  private charCache = new Map<string, BluetoothRemoteGATTCharacteristic[]>();
  private queue: Promise<unknown> = Promise.resolve();
  private subs = new Set<() => void>();
  private open = false;
  /** Ends the operation that is under way, if any. */
  private halt?: (e: Error) => void;
  /** Why the link is gone. */
  why?: Error;

  private constructor(private device: BluetoothDevice, private onDrop: () => void) {}

  /** Connect and discover services. `onDrop` fires only when the link is lost, not after `close()`. `stop` gives up at once. */
  static async connect(device: BluetoothDevice, onDrop: () => void, stop?: AbortSignal): Promise<GattLink> {
    const gatt = device.gatt;
    if (!gatt) throw new Error('Device has no GATT server');
    if (stop?.aborted) throw new Error('cancelled');
    const link = new GattLink(device, onDrop);
    let cancel = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timed out; is it awake and free?')), CONNECT_TIMEOUT_MS);
      cancel = () => reject(new Error('cancelled'));
    });
    stop?.addEventListener('abort', cancel);
    try {
      const connecting = gatt.connect().then(() => gatt.getPrimaryServices());
      connecting.catch(() => {}); // rejects after a timeout, when nobody is listening
      link.services = await Promise.race([connecting, timeout]);
    } catch (e) {
      gatt.disconnect(); // also cancels a pending connect
      throw e;
    } finally {
      clearTimeout(timer);
      stop?.removeEventListener('abort', cancel);
    }
    link.open = true;
    device.addEventListener('gattserverdisconnected', link.handleDrop);
    return link;
  }

  get connected() {
    return this.open && this.device.gatt?.connected === true;
  }

  get serviceUuids() {
    return this.services.map((s) => s.uuid);
  }

  hasService(uuid: string) {
    return this.services.some((s) => sameUuid(s.uuid, uuid));
  }

  async characteristic(service: string, uuid: string): Promise<BluetoothRemoteGATTCharacteristic | undefined> {
    const svc = this.services.find((s) => sameUuid(s.uuid, service));
    if (!svc) return undefined;
    let chars = this.charCache.get(svc.uuid);
    if (!chars) {
      chars = await this.run(() => svc.getCharacteristics());
      this.charCache.set(svc.uuid, chars);
    }
    return chars.find((c) => sameUuid(c.uuid, uuid));
  }

  /** Listen to notifications or indications. Resolves, once they are on, to an unsubscribe function. */
  async subscribe(service: string, uuid: string, fn: (bytes: Uint8Array) => void): Promise<() => void> {
    const c = await this.need(service, uuid);
    const listener = () => {
      const v = c.value;
      if (v) fn(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    };
    c.addEventListener('characteristicvaluechanged', listener);
    const off = () => {
      c.removeEventListener('characteristicvaluechanged', listener);
      this.subs.delete(off);
    };
    this.subs.add(off);
    try {
      await this.run(() => c.startNotifications());
    } catch (e) { off(); throw e; }
    return off;
  }

  async write(service: string, uuid: string, bytes: Uint8Array, withResponse = true): Promise<void> {
    const c = await this.need(service, uuid);
    const data = Uint8Array.from(bytes);
    await this.run(() => (withResponse ? c.writeValueWithResponse(data) : c.writeValueWithoutResponse(data)));
  }

  close() {
    if (!this.open) return;
    this.cleanup(new Error('closed'));
    this.device.gatt?.disconnect();
  }

  private async need(service: string, uuid: string) {
    const c = await this.characteristic(service, uuid);
    if (!c) throw new Error(`Characteristic ${uuid.slice(4, 8)} not found`);
    return c;
  }

  private run<T>(op: () => Promise<T>): Promise<T> {
    const p = this.queue.then(() => {
      if (!this.open) throw this.why ?? new Error('Not connected');
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => this.giveUp(), ANSWER_TIMEOUT_MS);
        const end = () => { clearTimeout(timer); this.halt = undefined; };
        this.halt = (e) => { end(); reject(e); };
        op().then((v) => { end(); resolve(v); }, (e) => { end(); reject(e); });
      });
    });
    this.queue = p.catch(() => {});
    return p;
  }

  private handleDrop = () => {
    this.cleanup(new Error('link lost'));
    this.onDrop();
  };

  /** The browser takes no further operation while one is waiting, so only a new link helps. */
  private giveUp() {
    this.cleanup(new NoAnswerError());
    this.device.gatt?.disconnect();
    this.onDrop();
  }

  private cleanup(why: Error) {
    this.open = false;
    this.why = why;
    this.halt?.(why);
    this.device.removeEventListener('gattserverdisconnected', this.handleDrop);
    this.subs.forEach((off) => off());
  }
}
