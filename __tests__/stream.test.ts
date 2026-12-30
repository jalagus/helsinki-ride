// Blocks come round the player, the nearest first, and go when they are far behind.
import { describe, expect, it } from 'vitest';
import { BLOCK, type BlockData, type Blocks, type Place } from '../src/world/blocks';
import { REACH, SPARE, Stream } from '../src/world/stream';

/** A world of `n` by `n` blocks whose north-west corner is at 0, 0. A block needs those beside it. */
function world(n: number) {
  const here = new Set<string>(), sheet = { head: { area: 'lauttasaari' } } as unknown as Place['sheet'], place = (i: number, j: number) => ({ sheet, x: i * BLOCK, z: j * BLOCK, key: `${i * BLOCK}_${j * BLOCK}`, mx: (i + 0.5) * BLOCK, mz: (j + 0.5) * BLOCK });
  const all = Array.from({ length: n * n }, (_, k) => place(k % n, Math.floor(k / n))), needs = (p: Place) => all.filter((q) => Math.abs(q.x - p.x) <= BLOCK && Math.abs(q.z - p.z) <= BLOCK).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  return { here, blocks: { all: () => all, needs, isHere: (p: Place) => here.has(p.key), add: (p: Place) => here.add(p.key), remove: (p: Place) => here.delete(p.key), ready: (p: Place) => needs(p).every((q) => here.has(q.key)) } as unknown as Blocks };
}
const rest = () => new Promise((r) => setTimeout(r, 0));
function start(n = 40, bad: (p: Place) => boolean = () => false) {
  const { here, blocks } = world(n), order: Place[] = [], asked: string[] = []; let alive = 0, busiest = 0, open = 0;
  const s = new Stream(blocks, {
    fetch: async (p) => { asked.push(p.key); open++; busiest = Math.max(busiest, open); await rest(); open--; if (bad(p)) throw new Error('lost'); return {} as BlockData; },
    *build(p) { yield; yield; order.push(p); alive++; return { dispose: () => { alive--; } }; },
  }, 10);
  let now = 0; const run = async (x: number, z: number, frames = 400) => { for (let k = 0; k < frames && (!k || !s.settled()); k++) { s.update(x, z, (now += 0.05), 1); await rest(); } };
  return { s, here, order, asked, run, stats: () => ({ alive, busiest }), tick: (x: number, z: number, t: number) => s.update(x, z, (now += t), 1) };
}
const away = (p: Place, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(p.x + BLOCK / 2 - x) - BLOCK / 2), Math.max(0, Math.abs(p.z + BLOCK / 2 - z) - BLOCK / 2));

describe('the world round the player', () => {
  it('comes nearest first, all of it within reach and nothing beyond', async () => {
    const g = start(); await g.run(4050, 4050); expect(g.s.settled()).toBe(true); expect(away(g.order[0], 4050, 4050)).toBe(0);
    const d = g.order.map((p) => away(p, 4050, 4050)); expect(Math.max(...d)).toBeLessThan(REACH); expect(Math.max(...d.slice(0, 9))).toBeLessThan(BLOCK * 1.5); expect(g.stats().busiest).toBeLessThanOrEqual(6);
    expect(new Set(g.asked).size).toBe(g.asked.length); // nothing twice
  });
  it('goes along on a ride and lets go of what is far behind', async () => {
    const g = start(); for (let x = 1500; x <= 6500; x += 100) await g.run(x, 4050); expect(g.s.settled()).toBe(true); for (let k = 0; k < 300; k++) g.tick(6500, 4050, 0.05); // a few seconds, as they go one by one
    const behind = [...g.s.built.values()].filter(({ p }) => away(p, 6500, 4050) > SPARE); expect(behind.length).toBeLessThanOrEqual(10); expect(g.stats().alive).toBe(g.s.built.size); expect(g.here.size).toBeLessThan(g.s.built.size + 60);
  });
  it('jumps like it rides: the place one lands on comes first', async () => {
    const g = start(); await g.run(1500, 1500, 12); const n = g.order.length; await g.run(6500, 6500); expect(g.s.settled()).toBe(true);
    expect(g.order.slice(n + 1, n + 6).every((p) => away(p, 6500, 6500) < 2 * BLOCK)).toBe(true);
  });
  it('tries again what did not come, a while later, and says so', async () => {
    let broken = true; const g = start(40, (p) => broken && p.key === '4000_4000'); await g.run(4050, 4050, 60); expect(g.s.settled()).toBe(false); expect(g.asked.filter((k) => k === '4000_4000').length).toBeLessThanOrEqual(2);
    expect(g.s.built.size).toBeGreaterThan(20); // the rest does not wait for it
    for (let k = 0; k < 6; k++) { g.tick(4050, 4050, 3); await rest(); await rest(); } expect(g.s.stuck).toBe(true);
    broken = false; for (let k = 0; k < 60 && !g.s.settled(); k++) { g.tick(4050, 4050, 3); await rest(); await rest(); } expect(g.s.settled()).toBe(true); expect(g.s.stuck).toBe(false);
  });
});
