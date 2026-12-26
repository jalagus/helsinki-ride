// What is modelled by hand in Munkkiniemi stands where the map puts it, has sound shapes, and can be reached.
import { readFileSync } from 'node:fs';
import { MUNKKINIEMI } from '../src/areas/munkkiniemi';
import { Mesher } from '../src/world/buildings';
import { MUNKKI } from '../src/world/munkki/landmarks';
import { munkkiThings, STANDING } from '../src/world/munkki/things';
import { byHand, landmark } from '../src/world/landmarks';
import { inRing, Terrain } from '../src/world/terrain';
import { WATER } from '../src/world/surfaces';
import { mapOf } from './maps';

const SIGHTS = MUNKKINIEMI.sights, map = mapOf('munkkiniemi'), terrain = new Terrain(map);

describe('Munkkiniemi', () => {
  it('has a model for each of its landmarks', () => {
    for (const n of ['Munkkiniemen kartano', 'Alvar Aallon kotitalo', 'Alvar Aallon Ateljee', 'Tamminiemi', 'Hilton Kalastajatorppa kokous & tapahtumakeskus', 'Munkkiniemen kirkko', 'Munkkivuoren kirkko', 'Munkkiniemen pensionaatti']) { const b = map.world.buildings.find((q) => q.n === n); expect(b, n).toBeDefined(); expect(byHand(b!), n).toBe(true); }
    expect(map.world.stacks.some(([x, z]) => Math.hypot(x + 4.2, z + 851) < 6)).toBe(false);
  });

  it('has sculptures without bad numbers, on land unless they belong in the water', () => {
    for (const t of munkkiThings()) { const p = t.geometry.attributes.position.array; expect(p.length).toBeGreaterThan(300); expect(p.every(Number.isFinite)).toBe(true); t.geometry.computeBoundingBox(); expect(t.geometry.boundingBox!.min.y).toBeLessThan(t.solid.length ? 0.05 : 5); }
    for (const { at, r } of STANDING) for (const [x, z] of at) if (r < 3 && r > 0) expect(terrain.surface(x, z), `${x}, ${z}`).not.toBe(WATER);
  });

  it('keeps trees and houses off everything that is set by hand', () => {
    const spots = STANDING.flatMap(({ at, r }) => at.map(([x, z]) => ({ x, z, r }))), { buildings, trees } = map.world;
    for (const { x, z, r } of spots) {
      expect(trees.filter((t) => Math.hypot(t[0] - x, t[1] - z) < r + (t[2] === 'bush' ? 0 : 0.5)).length, `trees at ${x}, ${z}`).toBe(0);
      if (r) expect(buildings.filter((b) => inRing(x, z, b.p)).map((b) => b.n ?? b.u), `houses at ${x}, ${z}`).toEqual([]);
    }
  });

  it('has room in the map tools for each of them', () => {
    const source = readFileSync(new URL('../tools/map/munkkiniemi.py', import.meta.url), 'utf8'), from = source.indexOf('CLEAR = ['), clear = [...source.slice(from, source.indexOf(']', from)).matchAll(/\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)/g)].map((q) => q.slice(1).map(Number));
    for (const { at, r } of STANDING) for (const [x, z] of at) if (terrain.surface(x, z) !== WATER) expect(clear.some(([a, b, c]) => Math.hypot(a - x, b - z) + r <= c + 0.01), `${x}, ${z}`).toBe(true);
  });

  it('can show each of its sculptures from where its sight is noticed', () => {
    const things = STANDING.flatMap(({ at }) => at); for (const s of SIGHTS.filter((q) => q.from.includes('hamhelsinki.fi'))) expect(Math.min(...things.map(([x, z]) => Math.hypot(x - s.x, z - s.z))), s.name).toBeLessThan(25);
  });

  it('has no bridge that is gone lying across Huopalahdentie as a bank', () => { for (let x = 376; x < 400; x += 2) for (let z = -334; z < -316; z += 2) expect(terrain.ground(x, z), `${x}, ${z}`).toBeLessThan(4.2); });

  it('draws its buildings without broken triangles, near their own outlines', () => {
    for (const n of Object.keys(MUNKKI)) for (const b of map.world.buildings.filter((q) => q.n === n)) {
      const m = new Mesher(); m.fine = new Mesher(); expect(landmark(m, b, terrain), n).toBe(true); const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]); let bad = 0, out = 0;
      for (const { pos, nor } of [m, m.fine]) for (let i = 0; i < pos.length; i += 3) { if (!Number.isFinite(pos[i] + pos[i + 1] + pos[i + 2]) || !(Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01)) bad++; if (pos[i] < Math.min(...xs) - 30 || pos[i] > Math.max(...xs) + 30 || pos[i + 2] < Math.min(...zs) - 30 || pos[i + 2] > Math.max(...zs) + 30) out++; }
      expect(bad, n).toBe(0); expect(out, `${n} outside its outline`).toBe(0);
    }
  });
});
