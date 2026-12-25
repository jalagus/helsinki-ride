// The Bronze Age grave on the rock of Papinpöytä: a round heap of boulders about ten metres across, and the sign beside it.
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { stone } from '../boulders';
import type { Thing } from '../kasinonranta';
import { join, painted, soft } from '../propKit';
import { chance } from '../shapes';

export const CAIRN = { x: -304.9, z: 175.1, r: 5.0 };
/** How far out the heap reaches in a direction: round, but a little squared by those who piled it. */
const reach = (a: number) => CAIRN.r * (1 + 0.05 * Math.cos(4 * a + 0.6) + 0.04 * Math.sin(3 * a));

/** Every stone that shows, as x, z, height above the ground, radius and shape. */
export function heap(): { x: number; z: number; up: number; r: number; k: number }[] {
  const out: { x: number; z: number; up: number; r: number; k: number }[] = []; let n = 0;
  const put = (x: number, z: number, up: number, r: number) => out.push({ x, z, up, r, k: n++ });
  // Two layers in rows shifted against each other, the largest stones near the foot.
  for (const [step, sink, size] of [[0.56, -0.16, 0.38], [0.45, 0.10, 0.28]]) for (let i = -12; i <= 12; i++) for (let j = -14; j <= 14; j++) {
    const s = i * 31 + j * 7 + step * 100, u = (i + (j % 2) / 2 + 0.7 * (chance(s, 1) - 0.5)) * step, v = (j * 0.87 + 0.7 * (chance(s, 2) - 0.5)) * step, d = Math.hypot(u, v) / reach(Math.atan2(v, u)); if (d > (size > 0.3 ? 1 : 0.93)) continue;
    put(CAIRN.x + u, CAIRN.z + v, sink + 0.62 * (1 - d * d) ** 0.7, size * (0.72 + 0.62 * chance(s, 3)) * (0.9 + 0.2 * d));
  }
  // Some have rolled away and lie in the grass.
  for (let k = 0; k < 46; k++) { const a = chance(k, 5) * Math.PI * 2, d = reach(a) * (1.02 + 0.34 * chance(k, 6) ** 2); put(CAIRN.x + Math.cos(a) * d, CAIRN.z + Math.sin(a) * d, -0.03, 0.16 + 0.26 * chance(k, 7)); }
  return out;
}

/** A boulder worn round by the sea. */
function worn(shape: number): THREE.BufferGeometry {
  const g = stone(shape, 5), p = g.attributes.position, v = new THREE.Vector3(), k = [1.0, 0.84, 0.92];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const l = v.length(), to = 0.82; v.multiplyScalar((l + (to - l) * 0.62) / l); p.setXYZ(i, v.x * k[0], v.y * k[1], v.z * k[2]); }
  g.computeVertexNormals(); return g;
}

/** The smaller grave further south: low and overgrown, so only its larger stones show in the moss. */
export const MOUND = { x: -67, z: 305, r: 3.8 };
function sunk() {
  const out: ReturnType<typeof heap> = [];
  for (let k = 0; k < 74; k++) { const a = k * 2.4, d = MOUND.r * Math.sqrt((k + 0.5) / 74) * (0.92 + 0.16 * chance(k, 21)); out.push({ x: MOUND.x + Math.cos(a) * d, z: MOUND.z + Math.sin(a) * d, up: 0.24 * (1 - (d / 4.2) ** 2) - 0.16, r: 0.2 + 0.3 * chance(k, 22) ** 1.6, k }); }
  return out;
}

export const cairn = (site: Site): Scene => stones(site, heap(), CAIRN);
export const mound = (site: Site): Scene => stones(site, sunk(), MOUND);

function stones({ terrain: t, ground }: Site, list: ReturnType<typeof heap>, at: { x: number; z: number }): Scene {
  const group = new THREE.Group(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let shape = 0; shape < 6; shape++) {
    const here = list.filter((s) => s.k % 6 === shape), mesh = new THREE.InstancedMesh(worn(shape), ground, here.length);
    here.forEach((s, i) => {
      const w = 0.85 + 0.4 * chance(s.k, 8), warm = chance(s.k, 9), g = 0.84 + 0.34 * chance(s.k, 10);
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, t.ground(s.x, s.z) + s.up + s.r * 0.35, s.z), q.setFromEuler(e.set((chance(s.k, 11) - 0.5) * 0.9, s.k * 2.4, (chance(s.k, 12) - 0.5) * 0.9)), new THREE.Vector3(s.r * w, s.r * (0.82 + 0.3 * chance(s.k, 13)), s.r / w)));
      // Grey granite, every third one red; pale rings of lichen lighten some.
      mesh.setColorAt(i, warm > 0.72 ? c.setRGB(g * 1.10, g * 0.93, g * 0.86) : warm > 0.4 ? c.setRGB(g * 1.02, g, g * 0.94) : c.setRGB(g * 0.96, g * 1.03, g * 1.0));
    });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
  return { group, update: (x, z) => { group.visible = Math.hypot(x - at.x, z - at.z) < 420; } };
}
/** Two small plates of bronze on a gilt post. */
export function cairnSign(): Thing {
  const gilt = painted('#b98a2c', 0.4), plate = painted('#8c6526', 0.45), ink = painted('#2c2114', 0.6), lines = (y: number) => [0.055, 0.02, -0.015, -0.055].map((d, i) => soft([0.24, 0.16, 0.27, 0.2][i], 0.012, 0.004, 0, y + d, 0.052, ink, 0.001));
  return { geometry: join([soft(0.09, 1.95, 0.06, 0, 0.75, 0, gilt), soft(0.36, 0.17, 0.02, 0, 1.62, 0.04, plate, 0.004), soft(0.36, 0.17, 0.02, 0, 1.43, 0.04, plate, 0.004), ...lines(1.62), ...lines(1.43)]), spots: [[-303.4, 181.6, 0.25]], solid: [[-303.4, 181.6, 0.08]], lines: [], range: 160 };
}
/** What people walk into: the steep edge of the heap. */
export const cairnSolid = () => Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2, d = reach(a) - 1.2; return { x: CAIRN.x + Math.cos(a) * d, z: CAIRN.z + Math.sin(a) * d, r: 1.2 }; });
