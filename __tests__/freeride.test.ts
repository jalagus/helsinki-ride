import { describe, expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { ball, clearStock, record, sculpt, stock } from '../src/game/sculpt';
import { AREAS } from '../src/areas';
import type { Edge } from '../src/world/data';
import type { Terrain } from '../src/world/terrain';
import { HOURS, sunAt, weatherAt } from '../src/world/daylight';

const edge = (p: [number, number][]): Edge => ({ a: 0, b: 1, p, k: 'residential', w: 6 });
const graph = new RoadGraph({ nodes: [[0, -500], [0, 500]], edges: [edge([[0, -500], [0, 500]])] });
const flat = { surface: () => 1, bore: () => undefined, ground: () => 5, street: () => 5, ride: () => 5, deck: () => null, onDeck: () => false, wet: () => false } as unknown as Terrain;
const open = { push: () => false };
/** A wall along x = 6 that nothing gets through. */
const wall = { push: (x: number, _z: number, r: number, out: { x: number; z: number }) => { out.x = out.z = 0; if (Math.abs(x - 6) >= r) return false; out.x = x < 6 ? 6 - r - x : 6 + r - x; return true; } };
const free = (walls = open as ConstructorParameters<typeof Rider>[2]) => { const r = new Rider(flat, graph, walls); r.place(0, 0, 0); r.setFollow(false); return r; };
const run = (r: Rider, s: number, c: Partial<Parameters<Rider['update']>[1]>) => { for (let t = 0; t < s; t += 0.03) r.update(0.03, { powerW: 0, steer: 0, brake: 0, ...c }); };

describe('riding freely', () => {
  it('goes where it is steered, off the road and all', () => {
    const r = free(); run(r, 4, { powerW: 200 }); run(r, 1.2, { powerW: 200, steer: 1 }); run(r, 8, { powerW: 200 });
    expect(r.x).toBeLessThan(-15); // right of heading 0 is towards -x
  });
  it('knows where a bend will take it', () => {
    const r = free(); run(r, 5, { powerW: 220 }); run(r, 0.8, { powerW: 220, steer: 1 });
    const guess = r.foresee(1); run(r, 1, { powerW: 220, steer: 1 }); expect(Math.hypot(guess.x - r.x, guess.z - r.z)).toBeLessThan(0.8);
  });
  it('turns wider at speed', () => {
    const turn = (s: number) => { const r = free(); r.speed = s; const h = r.heading; for (let i = 0; i < 20; i++) { r.speed = s; r.update(0.03, { powerW: 0, steer: 1, brake: 0 }); } return Math.abs(r.heading - h); };
    expect(turn(12)).toBeLessThan(turn(3) * 0.6);
  });
  it('backs out of a corner when the brake is held at a standstill, but not at once and not on the road', () => {
    const r = free(); const z = r.z; run(r, 0.3, { brake: 1 }); expect(r.z).toBeCloseTo(z); run(r, 2, { brake: 1 }); expect(r.z).toBeLessThan(z - 1); expect(r.distance).toBe(0);
    const led = new Rider(flat, graph, open); led.place(0, 0, 0); const was = led.z; run(led, 2, { brake: 1 }); expect(led.z).toBeCloseTo(was);
  });
  it('glides back onto a road close by, and is set down on one that is far or behind a wall', () => {
    const near = free(); near.x = 3; expect(near.setFollow(true)).toBe(false); run(near, 0.03, {}); expect(Math.abs(near.x - 3)).toBeLessThan(0.5);
    const far = free(); far.x = 60; expect(far.setFollow(true)).toBe(true); expect(Math.abs(far.x)).toBeLessThan(4);
    const behind = free(wall); behind.x = 8; expect(behind.setFollow(true)).toBe(true); expect(Math.abs(behind.x)).toBeLessThan(4);
  });
});

describe('weather', () => {
  it('changes little by little, round midnight too', () => {
    for (let h = 0; h < 24; h += 0.05) { const a = weatherAt(h), b = weatherAt(h + 0.05); for (const k of ['cover', 'ice', 'mist'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.04); expect(Math.hypot(a.drift[0] - b.drift[0], a.drift[1] - b.drift[1])).toBeLessThan(0.3); }
  });
  it('gives every choice of time its own clouds and a sun to match', () => {
    const w = (['morning', 'day', 'evening', 'night'] as const).map((k) => weatherAt(HOURS[k]));
    w.forEach((a, i) => w.slice(i + 1).forEach((b) => expect(Math.hypot(a.drift[0] - b.drift[0], a.drift[1] - b.drift[1])).toBeGreaterThan(5)));
    expect(w[0].mist).toBeGreaterThan(0.8); expect(w[1].mist).toBe(0);
    for (const k of ['morning', 'evening'] as const) { const up = sunAt(HOURS[k]).height; expect(up).toBeGreaterThan(1); expect(up).toBeLessThan(8); }
  });
});

describe('shapes made ahead', () => {
  it('go to whoever asks for the same shape, whatever the order, and are handed over', () => {
    const make = (r: number) => sculpt((x, y, z) => ball(x, y, z, [0, 0, 0], [r, r, r]), [-0.12, -0.12, -0.12], [0.12, 0.12, 0.12], 0.01), size = (g: ReturnType<typeof make>) => g.attributes.position.count;
    const big = size(make(0.1)), small = size(make(0.05)), ahead = record(() => { make(0.1); make(0.05); }); expect(big).toBeGreaterThan(small);
    // Another shape in the same box is not mistaken for it.
    stock(ahead); expect(make(0.05).attributes.position.array).toBe(ahead[1][1].pos); expect(size(make(0.07))).toBeLessThan(big); expect(make(0.1).attributes.position.array).toBe(ahead[0][1].pos);
    // What was handed over is gone from the stock, and so is what nobody took: the next game has its own made.
    expect(make(0.1).attributes.position.array).not.toBe(ahead[0][1].pos); stock(ahead); clearStock(); expect(make(0.05).attributes.position.array).not.toBe(ahead[1][1].pos);
  });
});

it('describes every starting place', () => { for (const s of AREAS.flatMap((a) => a.starts)) expect(s.about.length).toBeGreaterThan(3); });
