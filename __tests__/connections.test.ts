import { afterEach, beforeEach, vi } from 'vitest';
import { ControllerConnection, TrainerConnection } from '../src/ble/connections';
import type { BikeData } from '../src/ble/ftms';
import { fakeRide, fakeTrainer, ridePacket, uuids } from './fakeBluetooth';

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const finish = async <T>(p: Promise<T>) => {
  const [r] = await Promise.all([p, vi.advanceTimersByTimeAsync(5000)]);
  return r;
};
const setup = () => {
  const data: BikeData[] = [];
  const log: string[] = [];
  const drops = vi.fn();
  return { data, log, drops, t: new TrainerConnection((d) => data.push(d), drops, (m) => log.push(m)) };
};

describe('trainer over Web Bluetooth', () => {
  it('uses the Zwift protocol and sends the gradient before the gear', async () => {
    const dev = fakeTrainer();
    const { t, data, log } = setup();
    await finish(t.connect(dev.as()));
    expect(t.mode).toBe('zwift');
    expect(dev.writes.map((w) => w.hex)).toEqual(['52 69 64 65 4f 6e 02 01', '41 08 05']);

    dev.writes = [];
    t.setZwiftState({ gradePct: 1.73 }, { gearRatio: 2.4 });
    t.setZwiftState({ gradePct: 1.73 }, { gearRatio: 2.4 }); // unchanged: nothing sent
    await vi.advanceTimersByTimeAsync(100);
    expect(dev.writes.map((w) => w.hex)).toEqual([
      '04 22 0b 08 00 10 da 02 18 ec 27 20 90 03', '04 2a 04 10 c0 bb 01', '00 08 88 04',
    ]);
    expect(log).toEqual(['Trainer connected (Zwift virtual shifting)']); // no overlapping-operation errors

    dev.notify(uuids.ASYNC, [0x03, 0x08, 0xbe, 0x01, 0x10, 0x50, 0x18, 0xbd, 0x06]);
    expect(data.at(-1)).toMatchObject({ powerW: 190, cadenceRpm: 80 });
  });

  it('falls back to FTMS when the Zwift handshake gets no answer', async () => {
    const dev = fakeTrainer({ zwift: false });
    const { t } = setup();
    await finish(t.connect(dev.as()));
    expect(t.mode).toBe('ftms');
    expect(dev.writes.slice(-2).map((w) => w.hex)).toEqual(['00', '07']);
  });

  it('reports a lost link once, and not after a deliberate disconnect', async () => {
    const dev = fakeTrainer();
    const { t, drops } = setup();
    await finish(t.connect(dev.as()));
    dev.drop();
    expect(drops).toHaveBeenCalledTimes(1);
    expect(t.connected).toBe(false);

    const again = setup();
    await finish(again.t.connect(dev.as()));
    again.t.disconnect();
    expect(dev.gatt.connected).toBe(false);
    expect(again.drops).not.toHaveBeenCalled();
    expect(drops).toHaveBeenCalledTimes(1);
  });

  it('gives up on a device that never answers', async () => {
    const dev = fakeTrainer();
    dev.gatt.connect = () => new Promise(() => {});
    const { t } = setup();
    const failed = expect(t.connect(dev.as())).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(10000);
    await failed;
  });
});

describe('controller over Web Bluetooth', () => {
  it('reports shifts and buttons, buzzes, and releases held buttons on a drop', async () => {
    const dev = fakeRide();
    const shifts: string[] = [];
    const pad: string[] = [];
    const c = new ControllerConnection((b) => shifts.push(b), () => {}, () => {});
    c.onPad = (b, down) => pad.push(`${b}:${down}`);
    await finish(c.connect(dev.as()));
    expect(dev.writes.map((w) => w.hex)).toEqual(['52 69 64 65 4f 6e']);

    dev.notify(uuids.ASYNC, ridePacket(0x1000));
    dev.notify(uuids.ASYNC, ridePacket(0x1000)); // still held: no repeat
    await vi.advanceTimersByTimeAsync(10);
    expect(shifts).toEqual(['shiftUp']);
    expect(dev.writes.at(-1)?.hex).toBe('12 12 08 0a 06 08 02 10 00 18 20');

    dev.drop();
    expect(pad).toEqual(['shiftUpR:true', 'shiftUpR:false']);
  });
});
