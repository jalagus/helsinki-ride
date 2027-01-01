// Shop fronts in the foot of ordinary houses: what is sold follows from the name, every face lies as its normal says and none in the plane of another, and no front stands in a door, underground or in the way of another.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { addBuilding, Mesher, Town } from '../src/world/buildings';
import { C, side } from '../src/world/shapes';
import { type Front, shopCovers, shopFront, shopGlow, sortOf, SORTS } from '../src/world/shopFront';
import { STYLE } from '../src/world/styles';
import { Terrain } from '../src/world/terrain';
import { mapOf } from './maps';
import { overlaps } from './overlaps';

it('tells from a name what is sold', () => {
  expect(['Kukkakauppa Lilium', 'K-Market', 'Hair Spot', 'Femeia Fashion', 'Pianokeskus'].map((n) => sortOf('shop', n))).toEqual(['flowers', 'grocery', 'care', 'clothes', 'goods']); expect(sortOf('food', 'K-Market')).toBe('food');
});
it('turns every face outwards and lays none in the plane of another', () => {
  const s = side([3, 1], [11, 7], [3, 9]), names = ['Pianokeskus', 'K-Market', 'Femeia Fashion', 'Kukkakauppa', 'Hair Spot', ''];
  SORTS.forEach((sort, i) => { for (const seed of [0.02, 0.21, 0.47, 0.66, 0.93]) {
    const m = new Mesher(); m.fine = new Mesher(); shopFront(m, s, 1, 7.4, 0.2, 3.6, 0.055, { room: sort === 'food' ? 'food' : 'shop', name: names[i] }, C('#884433'), seed); const at = `${sort} ${seed}`;
    for (const q of [m, m.fine]) for (let k = 0; k < q.pos.length; k += 9) { const v = [0, 3, 6].map((j) => new THREE.Vector3().fromArray(q.pos, k + j)), w = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); if (w.length() > 1e-7) expect(w.normalize().dot(new THREE.Vector3().fromArray(q.nor, k)), at).toBeGreaterThan(0.99); }
    const pos = [...m.pos.slice(), ...m.fine.pos.slice()], col = [...m.col.slice(), ...m.fine.col.slice()]; expect(overlaps(pos as never, col as never).filter((q) => !q.opposite && q.by > 0.05).map((q) => q.at.map((x) => x.toFixed(2)).join()), at).toEqual([]);
  } });
});
it('puts most shops of Lauttasaari behind a front, each clear of doors and of the next', () => {
  const map = mapOf('lauttasaari'), t = new Terrain(map), town = new Town(map.world.buildings, t), fronts: { b: unknown; a: number[]; c: number[] }[] = [], shops: Front[] = []; let doors = 0;
  for (const b of map.world.buildings) {
    if (b.n === 'Lauttis' || !t.venues.some((v) => Math.hypot(v[0] - b.p[0][0], v[1] - b.p[0][1]) < 120)) continue;
    const m = new Mesher(), quad = m.quad.bind(m); m.quad = (p, n, c, w, s) => { if (s[0] === STYLE.glazed && (s[1] === 4 || s[1] === 5)) fronts.push({ b, a: p[0], c: p[2] }); quad(p, n, c, w, s); }; addBuilding(m, b, t, true, town); shops.push(...m.shops);
  }
  for (const { a, c } of fronts) { const g = Math.max(t.ground(a[0], a[2]), t.ground(c[0], c[2])); if (a[1] - g < 0.2) doors++; expect(c[1] - g, `height at ${a}`).toBeGreaterThan(1.8); expect(a[1] - g, `foot at ${a}`).toBeGreaterThan(-0.6); }
  expect(fronts.length / 2).toBeGreaterThan(55); expect(doors).toBeGreaterThan(40);
  const mid = fronts.filter((_, i) => i % 2 === 0).map(({ a, c }) => [(a[0] + c[0]) / 2, (a[2] + c[2]) / 2]); mid.forEach((p, i) => { for (const q of mid.slice(0, i)) expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${p}`).toBeGreaterThan(2.5); });
  // Light falls out of each, and those on a lawn get slabs, most of them a way to the nearest paving.
  expect(shops.length).toBeGreaterThanOrEqual(fronts.length / 2); // gyms and the like as well
  expect(shopGlow(shops).length).toBeGreaterThanOrEqual(shops.length); for (const f of shops) expect(t.ground(f.x + f.nx, f.z + f.nz)).toBeLessThan(f.y + 0.7);
  const ways = shops.map((f) => shopCovers([f], map.world, t).length); expect(ways.every((n) => n < 3)).toBe(true); const lawn = ways.filter((n) => n > 0).length; expect(lawn).toBeLessThan(shops.length * 0.7);
  if (process.env.LIST) shops.forEach((f, i) => { if (ways[i]) console.log(ways[i], f.x.toFixed(0), f.z.toFixed(0), f.nx.toFixed(2), f.nz.toFixed(2), f.wide.toFixed(1)); });
}, 120000);
