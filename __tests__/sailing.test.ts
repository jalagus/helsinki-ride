// Boats under way must keep to deep water, clear of land, piers, bridges and each other, on the real map.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseMap } from '../src/world/data';
import { FarGround } from '../src/world/farShore';
import { Course, LOOPS, Sailing, SIZES } from '../src/world/sailing';
import { WATER } from '../src/world/surfaces';
import { shelter, WIND } from '../src/world/waves';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), { half } = map.world, sea = shelter(map.surface, half, WATER), courses = LOOPS.map((l) => new Course(l));
const far = new FarGround(map.world.far!), beyond = (x: number, z: number) => Math.abs(x) >= half || Math.abs(z) >= half;
const wet = (x: number, z: number) => beyond(x, z) ? !(far.at(x, z) > 0) : map.surface[Math.floor(z + half) * 2 * half + Math.floor(x + half)] === WATER;
/** Distance from a point to the nearest side of an outline. */
const off = (x: number, z: number, ring: [number, number][]) => Math.min(...ring.map(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); }));
const land = (x: number, z: number) => { for (let r = 2; r < 80; r += 2) for (let a = 0; a < 6.28; a += 1.5 / r) if (!wet(x + Math.cos(a) * r, z + Math.sin(a) * r)) return r; return 80; };

describe('boats under way', () => {
  it.each(LOOPS.map((_, i) => [i] as const))('stay on open water on loop %i', (i) => {
    const course = courses[i], room = 20 + 2 * Math.max(...LOOPS[i].boats.map((b) => SIZES[b.kind].long));
    for (let k = 0; k < course.p.length; k += 3) {
      const [x, z] = course.p[k]; expect(wet(x, z)).toBe(true); expect(land(x, z), `land near ${x.toFixed()}, ${z.toFixed()}`).toBeGreaterThan(room);
      if (Math.abs(x) < half + 50 && Math.abs(z) < half + 50) for (const ring of [...map.world.piers, ...map.world.bridges.map((b) => b.o)]) expect(off(x, z, ring), `pier or bridge near ${x.toFixed()}, ${z.toFixed()}`).toBeGreaterThan(room);
    }
  });

  it('never come close to each other', () => {
    for (let t = 0; t < 4 * 3600; t += 6) { const f = Sailing.fleet(t, courses); f.forEach((a, i) => f.slice(0, i).forEach((b) => { if (Math.abs(a.x - b.x) < 25 && Math.hypot(a.x - b.x, a.z - b.z) < 25) throw new Error(`${a.kind} and ${b.kind} meet at ${a.x.toFixed()}, ${a.z.toFixed()} after ${t} s`); })); }
  });

  it('sail into the wind only while they turn through it', () => {
    LOOPS.forEach((l, i) => { if (!/yacht|dinghy/.test(l.boats[0].kind)) return; const n = courses[i].p.length; let pinched = 0; for (let k = 0; k < n; k++) if (courses[i].offWind(k) < 0.66) pinched++; expect(pinched / n, `loop ${i}`).toBeLessThan(i ? 0.08 : 0.2); }); // the dinghies' bay is small, so much of their loop is turning
  });

  it('move smoothly', () => {
    for (const c of courses) for (let t = 0; t < c.turn; t += 0.5) { const a = c.fix(t), b = c.fix(t + 0.5), turn = b.heading - a.heading; expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(5.5); expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan(0.3); }
  });

  it('meet higher seas in the open than in a harbour or behind the island', () => {
    const at = (x: number, z: number) => { const k = (Math.floor((z + half) / sea.step) * sea.n + Math.floor((x + half) / sea.step)) * 2; return [sea.data[k], sea.data[k + 1]]; };
    expect(WIND[0] ** 2 + WIND[1] ** 2).toBeCloseTo(1, 2); expect(at(0, 1550)[1]).toBeGreaterThan(3000); expect(at(-430, 300)[1]).toBeGreaterThan(500); expect(at(470, -60)[1]).toBeLessThan(500); expect(at(100, -1100)[1]).toBeLessThan(at(0, 1550)[1] / 4);
    expect(at(-430, 300)[0]).toBeGreaterThan(5); expect(at(0, 0)[0]).toBeLessThan(0);
  });
});
