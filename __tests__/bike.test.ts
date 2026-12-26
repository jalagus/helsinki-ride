// The bike as the screens see it: devices that are removed, called back or left without an answer. Everything here is a fake device.
import { act, createElement, useLayoutEffect } from 'react';
import { afterEach, beforeEach, vi } from 'vitest';
import { type Bike, BikeProvider, useBike } from '../src/bike/BikeContext';
import { lostText } from '../src/bike/problems';
import { type FakeDevice, fakeRide, fakeTrainer, ridePacket, uuids } from './fakeBluetooth';
import { stage } from './stage';

const shared: { bike?: Bike } = {}; let chosen: FakeDevice, page: ReturnType<typeof stage>;
function Probe() { const b = useBike(); useLayoutEffect(() => { shared.bike = b; }); return null; }
const bike = new Proxy({} as Bike, { get: (_, k) => shared.bike![k as keyof Bike] });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const add = async (d: FakeDevice, role: 'trainer' | 'controller' = 'trainer') => { chosen = d; await act(async () => bike.add(role)); };
const press = (f: () => void) => act(async () => f());

beforeEach(async () => {
  vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => chosen } });
  page = stage(); await page.show(createElement(BikeProvider, null, createElement(Probe)));
});
afterEach(async () => { await page.end(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('connects a trainer and tells it gradient and gear', async () => {
  const d = fakeTrainer(); await add(d); expect(bike.trainer.status).toBe('connecting'); await wait(1000);
  expect(bike.trainer).toMatchObject({ status: 'connected', mode: 'zwift', name: 'KICKR CORE 1234' });
  expect(d.writes.at(-1)?.hex).toBe('00 08 88 04');
});

describe('a device removed while it connects and added again', () => {
  it.each([0, 3, 10, 500])('comes up after %i ms, and stays', async (ms) => {
    const d = fakeTrainer({ zwift: ms < 500 }); await add(d); await wait(ms);
    await press(() => bike.remove(d.id)); expect(bike.trainer).toEqual({ status: 'disconnected' });
    await add(d); await wait(5000); expect(bike.trainer.status).toBe('connected');
    await wait(60_000); expect(bike.trainer.status).toBe('connected'); expect(d.gatt.connected).toBe(true); expect(d.connects).toBe(2);
  });

  it('also when the first attempt hangs', async () => {
    const d = fakeTrainer(); d.mute = 1; await add(d); await wait(100); await press(() => bike.remove(d.id)); await add(d); await wait(1000);
    expect(bike.trainer.status).toBe('connected');
  });

  it('also the controller', async () => {
    const d = fakeRide(), pad: string[] = []; bike.onPad((b, down) => pad.push(`${b} ${down}`));
    await add(d, 'controller'); await wait(2); await press(() => bike.remove(d.id)); expect(bike.controllers).toEqual([]);
    await add(d, 'controller'); await wait(1000); expect(bike.controllers).toMatchObject([{ status: 'connected' }]);
    d.notify(uuids.ASYNC, ridePacket(0x2)); expect(pad).toEqual(['up true']); // once, not from two links
  });

  it('is left alone when it is not added again', async () => {
    const d = fakeTrainer(); await add(d); await wait(3); await press(() => bike.remove(d.id)); await wait(60_000);
    expect(bike.trainer).toEqual({ status: 'disconnected' }); expect(d.gatt.connected).toBe(false); expect(d.connects).toBe(1);
  });
});

describe('a trainer lost during a ride', () => {
  const lost = async (fails: number) => { const d = fakeTrainer(); await add(d); await wait(1000); d.failConnects = fails; await press(() => d.drop()); return d; };

  it('is called back five times, then given up with a reason', async () => {
    const d = await lost(99); expect(lostText(bike.trainer, [])).toMatch(/connecting again/);
    await wait(20_000); expect(d.connects).toBe(5); expect(bike.trainer.lost).toBe('retrying');
    await wait(60_000); expect(d.connects).toBe(6); expect(bike.trainer).toMatchObject({ status: 'disconnected', lost: 'gone' }); expect(bike.trainer.problem).toMatch(/Wake it up/);
  });

  it.each([100, 1499, 2500, 5000])('goes on trying after Reconnect fails at %i ms', async (ms) => {
    const d = await lost(4); await wait(ms); await press(() => bike.reconnect(d.id)); await wait(100);
    expect(bike.trainer.lost).toBe('retrying'); expect(lostText(bike.trainer, [])).toMatch(/connecting again/);
    await wait(30_000); expect(bike.trainer).toMatchObject({ status: 'connected', lost: undefined });
  });

  it('keeps its line when Reconnect fails after giving up, and comes back when it works', async () => {
    const d = await lost(6); await wait(60_000); await press(() => bike.reconnect(d.id)); await wait(1000); expect(bike.trainer.lost).toBe('gone');
    await press(() => bike.reconnect(d.id)); await wait(1000); expect(bike.trainer.status).toBe('connected');
  });

  it('is not called back once removed', async () => { const d = await lost(0); await press(() => bike.remove(d.id)); await wait(60_000); expect(d.connects).toBe(1); });
});

describe('a device that leaves the link without an answer', () => {
  it('is tried once more by itself', async () => { const d = fakeTrainer(); d.mute = 1; await add(d); await wait(14_000); expect(bike.trainer.status).toBe('connected'); expect(d.connects).toBe(2); });

  it('then says so, and Reconnect works', async () => {
    const d = fakeTrainer(); d.mute = 2; await add(d); await wait(30_000);
    expect(bike.trainer.status).toBe('disconnected'); expect(bike.trainer.problem).toBe('Connected, but the trainer did not answer. Turn it off and on, then try again.'); expect(d.connects).toBe(2);
    await press(() => bike.reconnect(d.id)); await wait(1000); expect(bike.trainer.status).toBe('connected');
  });
});
