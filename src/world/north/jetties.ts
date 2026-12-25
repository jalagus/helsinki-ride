// The private jetties of the islands: boards across on two beams, standing on piles with the water showing beneath, each a little different in age and fittings, and small boats beside them.
// Outlines are the map's (`world.piers`); people walk on them at the same height as on every jetty (`walker.ts`). Which has a ladder, a rail or a boat is made up.
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { cruiser, skiff } from '../motorboats';
import { moor } from '../props';
import { propMaterial, type Stuff } from '../propKit';
import { chance } from '../shapes';
import { WATER } from '../surfaces';
import { inRing } from '../terrain';
import { Kit } from './bridges';
import { across, lie } from './spans';

type P = [number, number];
/** Where people stand on a jetty, metres above the sea. */
export const TOP = 0.75;
/** Weathered grey, tarred brown, and still yellow. */
const AGES = [['#8f897c', '#9a9486', '#847e72', '#a19b8d'], ['#7a6a55', '#857560', '#6f604d', '#8c7c66'], ['#a48f6c', '#b09a76', '#978363', '#a99572']];
const PILE: Stuff = ['#54463a', 0.88, 0, 0], ZINC: Stuff = ['#9aa0a2', 0.45, 0.7, 4], ROPE: Stuff = ['#c9c2ae', 0.9, 0, 0];

export class Jetties implements Scene {
  readonly group = new THREE.Group();
  private parts: { x: number; z: number; o: THREE.Object3D; far: number }[] = [];
  constructor({ world, terrain: t, time }: Site) {
    const timber = propMaterial(), sea = (x: number, z: number) => t.surface(x, z) === WATER, boats: number[][][] = [[], [], []], over = (x: number, z: number) => world.piers.some((r) => inRing(x, z, r));
    world.piers.forEach((ring, id) => {
      const { ux, uz, s0, s1, o0, o1 } = lie(ring), sm = (s0 + s1) / 2, om = (o0 + o1) / 2, r = (k: number) => chance(id * 3.7, k), age = AGES[Math.floor(r(1) * 3)], beam: Stuff = [age[2], 0.8, 0, 3], far = new Kit(), near = new Kit();
      // Local: x across, z along, from the middle.
      const at = (s: number, o: number): P => [s * ux + o * uz, s * uz - o * ux], wide = 0.12 + 0.03 * r(2), n = Math.max(2, Math.round((s1 - s0) / wide)), w = (s1 - s0) / n;
      for (let i = 0; i < n; i++) { const s = s0 + w * (i + 0.5), stuff: Stuff = [age[Math.floor(chance(id + i * 1.3, 4) * age.length)], 0.8, 0, 1], out = 0.03 * chance(i, id); for (const [a, b] of across(ring, ux, uz, s)) if (b - a > 0.1) far.bar([a - om - out, TOP - 0.018, s - sm], [b - om + out, TOP - 0.018, s - sm], w - 0.012, 0.036, stuff); }
      // Beams under the edges, and piles where there is water below.
      const local = ([x, z]: P) => [x * uz - z * ux - om, x * ux + z * uz - sm], piles: P[] = [];
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.3) return; const [ax, az] = local(a), [bx, bz] = local(b), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, k = inRing((a[0] + b[0]) / 2 + dz * 0.1, (a[1] + b[1]) / 2 - dx * 0.1, ring) ? 1 : -1;
        const sx = ((bz - az) / len) * k * -0.06, sz = (-(bx - ax) / len) * k * -0.06;
        far.bar([ax - sx, TOP - 0.14, az - sz], [bx - sx, TOP - 0.14, bz - sz], 0.08, 0.2, beam);
        for (let j = 0, m = Math.max(1, Math.round(len / 3)); j <= m; j++) { const f = Math.min(1 - 0.18 / len, Math.max(0.18 / len, j / m)), x = a[0] + dx * len * f + dz * k * 0.2, z = a[1] + dz * len * f - dx * k * 0.2; if (sea(x, z) && piles.every(([u, v]) => Math.hypot(u - x, v - z) > 1.3)) piles.push([x, z]); }
      });
      const above = r(5) < 0.4; piles.forEach((p, k) => { const [x, z] = local(p), h = above && k % 2 === 0 ? TOP + 0.55 : TOP - 0.05; far.tube([x, -2.6, z], [x, h, z], 0.085, PILE, 8); if (h > TOP) far.face(Array.from({ length: 8 }, (_, j) => [x + 0.085 * Math.cos((j * Math.PI) / 4), h, z + 0.085 * Math.sin((j * Math.PI) / 4)] as const), PILE); });
      for (let j = 0, m = Math.max(1, Math.round((s1 - s0) / 3)); j <= m; j++) { const s = s0 + 0.2 + ((s1 - s0 - 0.4) * j) / m; for (const [a, b] of across(ring, ux, uz, s)) near.bar([a - om, TOP - 0.3, s - sm], [b - om, TOP - 0.3, s - sm], 0.1, 0.14, beam); }
      // At the end furthest from land: a ladder for swimmers, rings to tie up to.
      const outer = sea(...at(s1 + 1.5, om)) && !sea(...at(s0 - 1.5, om)) ? 1 : -1, e = outer > 0 ? s1 : s0, end = across(ring, ux, uz, e - outer * 0.3)[0];
      if (end && sea(...at(e + outer * 1.2, (end[0] + end[1]) / 2))) {
        const z = e - sm, c = (end[0] + end[1]) / 2 - om, d = outer;
        if (r(6) < 0.6) { for (const o of [-0.24, 0.24]) { near.tube([c + o, -0.9, z + d * 0.12], [c + o, TOP + 0.75, z + d * 0.12], 0.02, ZINC); near.tube([c + o, TOP + 0.75, z + d * 0.12], [c + o, TOP + 0.75, z - d * 0.35], 0.02, ZINC); near.tube([c + o, TOP + 0.75, z - d * 0.35], [c + o, TOP, z - d * 0.35], 0.02, ZINC); } for (let y = -0.75; y < TOP; y += 0.27) near.bar([c - 0.24, y, z + d * 0.12], [c + 0.24, y, z + d * 0.12], 0.07, 0.025, ZINC); }
        for (const o of [end[0] - om + 0.2, end[1] - om - 0.2]) near.tube([o - 0.09, TOP + 0.05, z - d * 0.3], [o + 0.09, TOP + 0.05, z - d * 0.3], 0.018, ZINC);
        // A handrail along one side of some narrow ones.
        if (r(7) < 0.35 && o1 - o0 < 3) for (let k = 0, m = Math.max(1, Math.round((s1 - s0) / 1.8)); k <= m; k++) { const s = s0 + 0.15 + ((s1 - s0 - 0.3) * k) / m, p = across(ring, ux, uz, s)[0], q = across(ring, ux, uz, s + (s1 - s0 - 0.3) / m)[0]; if (!p) continue; const o = p[0] - om + 0.08; far.bar([o, TOP - 0.2, s - sm], [o, TOP + 0.95, s - sm], 0.07, 0.07, beam); if (k < m && q) for (const h of [0.5, 0.95]) far.bar([o, TOP + h, s - sm], [q[0] - om + 0.08, TOP + h, s - sm + (s1 - s0 - 0.3) / m], 0.05, 0.09, beam); }
      }
      // A boat beside every second one, where the harbour's own do not lie.
      if (s1 - s0 < 24 && s1 - s0 > 5 && r(8) < 0.55) for (const k of r(9) < 0.5 ? [1, -1] : [-1, 1]) {
        const kind = r(10) < 0.45 ? 0 : r(10) < 0.8 ? 1 : 2, half = [2.35, 2.35, 4.4][kind], beamed = [0.9, 0.9, 1.5][kind], s = e - outer * (half + 0.4), side = across(ring, ux, uz, s)[0]; if (!side) continue;
        const o = (k > 0 ? side[1] : side[0]) + k * (beamed + 0.4), free = [-1, -0.5, 0, 0.5, 1].every((a) => [-1, 0, 1].every((b) => { const [x, z] = at(s + a * half, o + b * beamed); return sea(x, z) && !over(x, z) && (t.ground(x, z) < 0.6); })); if (!free) continue;
        const [x, z] = at(s, o); boats[kind].push([x, z, Math.atan2(ux * outer, uz * outer)]); near.tube([side[k > 0 ? 1 : 0] - om, TOP, s - sm + 1], [o - om, 0.6, s - sm + 1.8], 0.012, ROPE, 5); break;
      }
      const [x, z] = at(sm, om); for (const [kit, reach] of [[far, 900], [near, 140]] as const) { if (kit.empty) continue; const m = kit.mesh(timber); m.position.set(x, 0, z); m.rotation.y = Math.atan2(ux, uz); if (kit === near) m.userData.small = true; this.group.add(m); this.parts.push({ x, z, o: m, far: reach }); }
    });
    const afloat = propMaterial(false, time);
    [() => skiff('#e4e3dc', { moored: true }), () => skiff('#8a5a34', { moored: true }), () => cruiser('#eceeec', { moored: true })].forEach((make, k) => { if (!boats[k].length) return; const g = moor(make()); boats[k].forEach(([x, z, a]) => {
      const m = new THREE.InstancedMesh(g, afloat, 1); m.setMatrixAt(0, new THREE.Matrix4().makeRotationY(a).setPosition(x, 0.05, z)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m); this.parts.push({ x, z, o: m, far: 700 });
    }); });
  }
  update(x: number, z: number) { for (const p of this.parts) p.o.visible = Math.hypot(p.x - x, p.z - z) < p.far; }
}
