import { afterEach, beforeEach, vi } from 'vitest';
import { ControllerConnection, TrainerConnection } from '../src/ble/connections';
import type { BikeData } from '../src/ble/ftms';
import { parseControllerMessage } from '../src/ble/zwiftController';
import { FakeDevice, fakeRide, fakeTrainer, ridePacket, uuids } from './fakeBluetooth';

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

/** Makes the next writes fail the way Chrome reports it. */
const failWrites = (dev: FakeDevice, n: number) => {
  const d = dev as unknown as { op: (f: () => unknown) => Promise<unknown> }, op = d.op.bind(dev); let left = n, tried = 0;
  d.op = (f) => { tried++; return left-- > 0 ? Promise.reject(new Error('GATT operation failed for unknown reason.')) : op(f); };
  return () => tried;
};
const GRADE4 = '04 22 0b 08 00 10 a0 06 18 ec 27 20 90 03', GEAR12 = '04 2a 04 10 c0 bb 01', ASK = '00 08 88 04';

describe('a state that does not arrive', () => {
  const again = async (t: TrainerConnection, n: number) => { for (let i = 0; i < n; i++) { t.setZwiftState({ gradePct: 4 }, { gearRatio: 2.4 }); await vi.advanceTimersByTimeAsync(250); } };

  it('is sent again, the gradient still before the gear', async () => {
    const dev = fakeTrainer(), { t } = setup(); await finish(t.connect(dev.as())); dev.writes = [];
    failWrites(dev, 3); await again(t, 6);
    expect(dev.writes.map((w) => w.hex)).toEqual([GRADE4, GEAR12, ASK]);
  });

  it('takes the gear along when only the gradient was lost', async () => {
    const dev = fakeTrainer(), { t } = setup(); await finish(t.connect(dev.as())); dev.writes = [];
    failWrites(dev, 1); await again(t, 4);
    expect(dev.writes.map((w) => w.hex)).toEqual([GEAR12, ASK, GRADE4, GEAR12, ASK]);
  });

  it('is given up after a few tries, until something changes', async () => {
    const dev = fakeTrainer(), { t } = setup(); await finish(t.connect(dev.as())); dev.writes = [];
    const tried = failWrites(dev, 1e9); await again(t, 40); const n = tried();
    expect(n).toBeLessThanOrEqual(20); await again(t, 40); expect(tried()).toBe(n);
    t.setZwiftState({ gradePct: 5 }, { gearRatio: 2.4 }); await vi.advanceTimersByTimeAsync(10); expect(tried()).toBeGreaterThan(n);
  });

  it('is sent again over FTMS too, and only once when it arrives', async () => {
    const dev = fakeTrainer({ zwift: false }), { t } = setup(); await finish(t.connect(dev.as())); dev.writes = [];
    failWrites(dev, 1);
    for (let i = 0; i < 5; i++) { t.setSimulation(2, 0.004, 0.2); await vi.advanceTimersByTimeAsync(250); }
    expect(dev.writes.map((w) => w.hex)).toEqual(['11 00 00 c8 00 28 14']);
  });
});

it('reports a cadence of 0 once the cranks have stood still on a trainer with only cycling power', async () => {
  const dev = new FakeDevice('old', 'KICKR', { 1818: { '2a63': {}, 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b': { write: true } } }), { t, data } = setup(); await finish(t.connect(dev.as()));
  const packet = (revs: number, at: number, watts: number) => dev.notify('2a63', [0x20, 0, watts, 0, revs, 0, at & 255, at >> 8]);
  packet(1, 1024, 100); packet(2, 1792, 100); expect(data.at(-1)?.cadenceRpm).toBe(80);
  await vi.advanceTimersByTimeAsync(1000); packet(2, 1792, 100); expect(data.at(-1)?.cadenceRpm).toBeUndefined(); // between two turns of a slow crank
  await vi.advanceTimersByTimeAsync(2000); packet(2, 1792, 0); expect(data.at(-1)?.cadenceRpm).toBe(0);
});

it('buzzes for shifts only, and takes a split packet for nothing', async () => {
  const dev = fakeRide(), log: string[] = [], shifts: string[] = [], pad: string[] = [], c = new ControllerConnection((b) => shifts.push(b), () => {}, (m) => log.push(m));
  c.onPad = (b, down) => pad.push(`${b}:${down}`); await finish(c.connect(dev.as())); dev.writes = []; log.length = 0;
  dev.notify(uuids.ASYNC, ridePacket(0x2)); await vi.advanceTimersByTimeAsync(10);
  expect({ log, shifts, writes: dev.writes.length, pad }).toEqual({ log: [], shifts: [], writes: 0, pad: ['up:true'] });
  expect(parseControllerMessage(Uint8Array.from(ridePacket(0x1000).slice(0, 3)))).toEqual({ type: 'other', opcode: 0x23 });
});

describe('a device that stops answering', () => {
  it('ends the attempt with a reason instead of waiting for ever', async () => {
    const dev = fakeTrainer(), { t, drops } = setup(); dev.mute = 1;
    const failed = expect(t.connect(dev.as())).rejects.toThrow('stopped answering');
    await vi.advanceTimersByTimeAsync(11_000); await failed;
    expect(dev.gatt.connected).toBe(false); expect(drops).toHaveBeenCalledTimes(1);
    const next = setup(); await finish(next.t.connect(dev.as())); expect(next.t.mode).toBe('zwift');
  });

  it('is let go during a ride, so that it can be called back', async () => {
    const dev = fakeTrainer(), { t, drops } = setup(); await finish(t.connect(dev.as()));
    (dev as unknown as { op: () => Promise<unknown> }).op = () => new Promise(() => {});
    t.setZwiftState({ gradePct: 4 }, { gearRatio: 2.4 }); await vi.advanceTimersByTimeAsync(9_000); expect(drops).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000); expect(drops).toHaveBeenCalledTimes(1); expect(t.connected).toBe(false);
  });

  it('is given up at once when it is removed while connecting', async () => {
    for (const wait of [0, 2, 50]) {
      const dev = fakeTrainer(), { t } = setup(); dev.mute = wait === 50 ? 1 : 0;
      const failed = expect(t.connect(dev.as())).rejects.toThrow(); await vi.advanceTimersByTimeAsync(wait);
      t.disconnect(); await vi.advanceTimersByTimeAsync(1); await failed; expect(dev.gatt.connected).toBe(false);
    }
  });
});
