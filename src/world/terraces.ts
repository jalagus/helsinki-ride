// Roofs that people walk on (`TERRACES` in an area's module, `terraces` in tools/map/tidy.py): slabs laid over the roof as measured, and the flights of steps up to them.
// Their rails are among the map's barriers. Floors without flights of their own (`f`) are drawn by the model they belong to.
import * as THREE from 'three';
import type { Scene } from '../areas/area';
import { box, Mesher } from './buildings';
import type { Floor, World } from './data';
import { C, clockwise, flight, type P2 } from './shapes';
import { STYLE } from './styles';
import { SURFACES } from './surfaces';
import type { Terrain } from './terrain';
import { unblended } from './treePits';

/** How far the edge of the slabs reaches down, m. */
const THICK = 0.16, SLABS = SURFACES.indexOf('paver');

/** Top and edge of a floor, as corners of triangles and what they face. */
export function slab({ o, y }: Pick<Floor, 'o' | 'y'>): { pos: number[]; nor: number[] } {
  const pos: number[] = [], nor: number[] = [], ring = clockwise(o as P2[]), at = ring.map(([x, z]) => new THREE.Vector2(x, z));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(at, [])) {
    const [a, b, c] = [ring[i], ring[j], ring[k]], up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
    for (const p of up ? [a, b, c] : [a, c, b]) { pos.push(p[0], y, p[1]); nor.push(0, 1, 0); }
  }
  const turn = ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [((b[1] - a[1]) / l) * turn, 0, (-(b[0] - a[0]) / l) * turn], low = y - THICK, [p, q] = turn > 0 ? [b, a] : [a, b];
    for (const v of [[p[0], y, p[1]], [p[0], low, p[1]], [q[0], low, q[1]], [p[0], y, p[1]], [q[0], low, q[1]], [q[0], y, q[1]]]) { pos.push(...v); nor.push(...n); }
  });
  return { pos, nor };
}

export function terraces(world: Pick<World, 'floors'>, t: Terrain, ground: THREE.Material, facade: THREE.Material): Scene | null {
  const floors = (world.floors ?? []).filter((f) => f.f); if (!floors.length) return null;
  const group = new THREE.Group();
  for (const floor of floors) {
    const { pos, nor } = slab(floor), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aClass', new THREE.BufferAttribute(new Uint8Array(pos.length / 3).fill(SLABS), 1)); g.setAttribute('aBed', unblended(pos.length / 3)); group.add(new THREE.Mesh(g, ground));
    const m = new Mesher();
    for (const f of floor.f!) {
      const { a, b, w } = f, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      flight(m, f, [w / 2 - 0.08, 0.08 - w / 2], C('#9c9890'));
      // What carries it, down to the ground, a little narrower than the steps.
      const n = Math.max(1, Math.round(l / 0.5)); for (let i = 0; i < n; i++) { const s = ((i + 0.5) * l) / n, x = a[0] + ux * s, z = a[1] + uz * s, top = a[2] + ((b[2] - a[2]) * (s - l / n / 2)) / l - 0.02, foot = Math.min(...[-0.45, 0, 0.45].map((o) => t.side(x - uz * o * w, z + ux * o * w, 0))) - 0.3; if (top > foot + 0.1) box(m, x, z, ux, uz, l / n / 2, w / 2 - 0.05, foot, top, C('#86827a'), 0.2, STYLE.plain); }
    }
    if (m.pos.length) group.add(new THREE.Mesh(m.geometry(), facade));
  }
  for (const o of group.children) o.castShadow = o.receiveShadow = true;
  return { group };
}
