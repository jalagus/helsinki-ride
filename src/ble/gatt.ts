// One Bluetooth connection over Web Bluetooth. Every operation goes through a
// queue, because browsers reject GATT operations that overlap on a device.
import { sameUuid } from './bytes';

const CONNECT_TIMEOUT_MS = 10000;

export class GattLink {
  private services: BluetoothRemoteGATTService[] = [];
  private charCache = new Map<string, BluetoothRemoteGATTCharacteristic[]>();
  private queue: Promise<unknown> = Promise.resolve();
  private subs = new Set<() => void>();
  private open = false;

  private constructor(private device: BluetoothDevice, private onDrop: () => void) {}

  /** Connect and discover services. `onDrop` fires only when the link is lost, not after `close()`. */
  static async connect(device: BluetoothDevice, onDrop: () => void): Promise<GattLink> {
    const gatt = device.gatt;
    if (!gatt) throw new Error('Device has no GATT server');
    const link = new GattLink(device, onDrop);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timed out; is it awake and free?')), CONNECT_TIMEOUT_MS);
    });
    try {
      const connecting = gatt.connect().then(() => gatt.getPrimaryServices());
      connecting.catch(() => {}); // rejects after a timeout, when nobody is listening
      link.services = await Promise.race([connecting, timeout]);
    } catch (e) {
      gatt.disconnect(); // also cancels a pending connect
      throw e;
    } finally {
      clearTimeout(timer);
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
    this.cleanup();
    this.device.gatt?.disconnect();
  }

  private async need(service: string, uuid: string) {
    const c = await this.characteristic(service, uuid);
    if (!c) throw new Error(`Characteristic ${uuid.slice(4, 8)} not found`);
    return c;
  }

  private run<T>(op: () => Promise<T>): Promise<T> {
    const p = this.queue.then(() => {
      if (!this.open) throw new Error('Not connected');
      return op();
    });
    this.queue = p.catch(() => {});
    return p;
  }

  private handleDrop = () => {
    this.cleanup();
    this.onDrop();
  };

  private cleanup() {
    this.open = false;
    this.device.removeEventListener('gattserverdisconnected', this.handleDrop);
    this.subs.forEach((off) => off());
  }
}
