// Swings, slides and the like, put where the city's drawing has patches of rubber ground.
import type * as THREE from 'three';
import { BOLT, CHROME, disc, join, painted, rod, RUBBER, soft, turned, wood, ZINC } from './propKit';
import type { Terrain } from './terrain';

const RUBBER_GROUND = 17;
/** A point on each patch large enough for something to play on. */
const PATCHES = [[-260, -53], [-163, -351], [-176, -251], [-170, -274], [395, 492], [1470, -603], [-532, -102], [425, 543], [1405, -597], [1387, -8], [557, 558], [419, 487], [278, -113], [512, -149], [-1240, -1219], [269, -84], [-1251, -1220], [-173, 225], [-140, 231], [-162, -297], [314, 1299], [-728, -87], [-729, -76], [413, 523]];
const POST = wood('#97805f', 2), BLUE = painted('#2a5f97'), RED = painted('#b23a2c'), YELLOW = painted('#d9a52b'), GREEN = painted('#3f7d4a');

function swing() {
  const parts: THREE.BufferGeometry[] = [rod([[-1.75, 2.25, 0], [1.75, 2.25, 0]], 0.05, ZINC, 12)];
  for (const x of [-1.6, 1.6]) { for (const z of [-0.95, 0.95]) parts.push(rod([[x * 1.07, 0, z], [x, 2.27, z * 0.05]], 0.055, POST, 12), disc(0.02, 0.02, x * 1.05, 0.55, z * 0.83, 'x', BOLT)); parts.push(rod([[x * 1.045, 0.85, -0.6], [x * 1.045, 0.85, 0.6]], 0.03, ZINC)); }
  for (const x of [-0.72, 0.72]) { for (const o of [-0.23, 0.23]) parts.push(rod([[x + o, 2.22, 0], [x + o, 0.50, 0.03]], 0.0065, ZINC, 5), disc(0.022, 0.05, x + o, 2.2, 0, 'x', BOLT)); parts.push(soft(0.47, 0.035, 0.18, x, 0.47, 0.03, RUBBER, 0.015)); }
  return join(parts);
}
/** A small tower with a roof, a ladder at the back and a steel slide in front (+z). */
function tower(roof = RED, side = BLUE) {
  const parts: THREE.BufferGeometry[] = [], top = 1.25;
  for (const x of [-0.55, 0.55]) for (const z of [-0.55, 0.55]) parts.push(soft(0.095, 2.45, 0.095, x, 1.225, z, POST));
  for (let k = 0; k < 8; k++) parts.push(soft(1.16, 0.035, 0.135, 0, top, -0.51 + k * 0.146, wood('#9c7c55')));
  for (const x of [-0.6, 0.6]) for (let k = 0; k < 6; k++) parts.push(soft(0.022, 0.62, 0.15, x, top + 0.36, -0.42 + k * 0.168, k % 2 ? side : painted('#d8d5cb')));
  for (const e of [-1, 1]) { const r = soft(1.5, 0.03, 0.95, 0, 0, 0, roof).rotateX(e * 0.62).translate(0, 2.68, e * 0.36); parts.push(r); }
  for (const x of [-0.25, 0.25]) parts.push(rod([[x, 0, -1.25], [x, top + 0.02, -0.62], [x, top + 0.75, -0.58]], 0.022, ZINC, 8)); for (let k = 1; k < 5; k++) parts.push(rod([[-0.25, k * 0.27, -1.25 + k * 0.13], [0.25, k * 0.27, -1.25 + k * 0.13]], 0.018, ZINC));
  // The bed of the slide runs out level near the ground.
  const way = [[top + 0.02, 0.6], [top - 0.08, 0.8], [0.88, 1.3], [0.52, 1.8], [0.27, 2.2], [0.22, 2.6]];
  for (let i = 1; i < way.length; i++) { const [y0, z0] = way[i - 1], [y1, z1] = way[i], l = Math.hypot(y1 - y0, z1 - z0) + 0.02, a = Math.atan2(y0 - y1, z1 - z0), y = (y0 + y1) / 2, z = (z0 + z1) / 2; parts.push(soft(0.46, 0.012, l, 0, 0, 0, CHROME, 0.003).rotateX(a).translate(0, y, z)); for (const x of [-0.25, 0.25]) parts.push(soft(0.035, 0.17, l, 0, 0, 0, BLUE).rotateX(a).translate(x, y + 0.055, z)); }
  parts.push(rod([[-0.2, 0, 2.35], [-0.2, 0.26, 2.35]], 0.022, ZINC), rod([[0.2, 0, 2.35], [0.2, 0.26, 2.35]], 0.022, ZINC));
  return join(parts);
}
function spring() {
  const coil = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 9; return [Math.cos(a) * 0.09, 0.05 + (i / 32) * 0.34, Math.sin(a) * 0.09]; });
  return join([turned([[0.001, 0.03], [0.17, 0.03], [0.17, 0]], ZINC), rod(coil, 0.014, painted('#c79a22'), 6), soft(0.2, 0.03, 0.3, 0, 0.4, 0, ZINC), ...[-0.12, 0.12].map((x) => soft(0.022, 0.42, 0.86, x, 0.60, 0, painted('#3b8a57'), 0.01)), soft(0.022, 0.3, 0.24, 0, 0.9, 0.34, painted('#3b8a57'), 0.01), soft(0.26, 0.035, 0.3, 0, 0.66, -0.12, RUBBER), rod([[-0.2, 0.86, 0.2], [0.2, 0.86, 0.2]], 0.014, ZINC), rod([[-0.24, 0.45, 0.12], [0.24, 0.45, 0.12]], 0.014, ZINC)]);
}
/** A board on a post, with handles and half-buried tyres to land on. */
function seesaw() {
  const parts: THREE.BufferGeometry[] = [soft(0.16, 0.5, 0.22, 0, 0.25, 0, POST), rod([[0, 0.52, -0.16], [0, 0.52, 0.16]], 0.03, ZINC, 10)], tilt = 0.13;
  parts.push(soft(3.1, 0.06, 0.24, 0, 0, 0, YELLOW).rotateZ(tilt).translate(0, 0.60, 0));
  for (const e of [-1, 1]) { const x = e * 1.2, y = 0.63 + x * tilt; parts.push(rod([[x, y, -0.16], [x, y + 0.24, -0.16], [x, y + 0.24, 0.16], [x, y, 0.16]], 0.014, ZINC, 8), soft(0.30, 0.05, 0.27, e * 1.42, 0.63 + e * 1.42 * tilt, 0, RUBBER)); parts.push(rod(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [e * 1.42 + Math.cos(a) * 0.24, Math.sin(a) * 0.20, 0]; }), 0.065, RUBBER, 10)); }
  return join(parts);
}
/** Ropes from a mast down to the ground, to climb in. */
function net() {
  const parts: THREE.BufferGeometry[] = [rod([[0, 0, 0], [0, 3.1, 0]], 0.06, ZINC, 14), turned([[0.001, 3.2], [0.09, 3.16], [0.09, 3.06], [0.001, 3.04]], YELLOW)], n = 6, at = (k: number, t: number) => { const a = (k / n) * Math.PI * 2, r = 1.9 * (1 - t) + 0.05, sag = Math.sin(Math.PI * t) * 0.12; return [Math.cos(a) * (r - sag), 3.0 * t + 0.08 * (1 - t), Math.sin(a) * (r - sag)]; }, rope = painted('#b8322a');
  for (let k = 0; k < n; k++) {
    parts.push(rod([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => at(k, t)), 0.012, rope, 6), rod([[...at(k, 0)].map((v, i) => (i === 1 ? 0 : v * 1.03)), at(k, 0)], 0.03, ZINC, 8));
    for (let j = 1; j < 8; j++) parts.push(rod([at(k, j / 9), at(k + 1, j / 9)], 0.009, rope, 5));
  }
  return join(parts);
}
/** Three bars at different heights. */
function bars() {
  const parts: THREE.BufferGeometry[] = [], tall = [1.75, 1.35, 1.0]; for (let k = 0; k < 4; k++) { const y = Math.max(tall[k] ?? 0, tall[k - 1] ?? 0) + 0.12; parts.push(soft(0.11, y, 0.11, -1.95 + k * 1.3, y / 2, 0, POST)); }
  tall.forEach((y, k) => parts.push(rod([[-1.95 + k * 1.3, y, 0], [-0.65 + k * 1.3, y, 0]], 0.019, CHROME, 12))); return join(parts);
}
/** Kinds: shape, half length and width of the ground it needs, and posts that people run into, as [x, z, radius] from its middle. */
export const KINDS = [
  { make: swing, l: 2.1, w: 1.7, solid: [[-1.7, -0.9, 0.08], [-1.7, 0.9, 0.08], [1.7, -0.9, 0.08], [1.7, 0.9, 0.08]] }, { make: tower, l: 1.2, w: 2.7, solid: [[0, 0, 0.75], [0, 1.6, 0.3], [0, 2.3, 0.3]] }, { make: spring, l: 0.9, w: 0.9, solid: [[0, 0, 0.3]] },
  { make: seesaw, l: 1.7, w: 0.4, solid: [[0, 0, 0.2], [-1.2, 0, 0.2], [1.2, 0, 0.2]] }, { make: net, l: 2.0, w: 2.0, solid: [[0, 0, 1.75]] }, { make: bars, l: 2.0, w: 0.5, solid: [[-1.95, 0, 0.09], [-0.65, 0, 0.09], [0.65, 0, 0.09], [1.95, 0, 0.09]] },
  { make: () => tower(GREEN, YELLOW), l: 1.2, w: 2.7, solid: [[0, 0, 0.75], [0, 1.6, 0.3], [0, 2.3, 0.3]] },
];

const SETS = [[0, 1, 2], [4, 3, 2], [6, 0, 5], [1, 5, 3], [4, 6, 2], [0, 6, 3]];

export function playthings(t: Terrain): { geometry: THREE.BufferGeometry; spots: number[][]; solid: number[][] }[] {
  const out = KINDS.map((k) => ({ geometry: k.make(), spots: [] as number[][], solid: [] as number[][] })), on = (x: number, z: number) => t.surface(x, z) === RUBBER_GROUND;
  const taken: number[][] = [];
  for (const [cx, cz] of PATCHES) {
    // Not the same things everywhere: each place has a set of its own, the largest first.
    SETS[PATCHES.findIndex(([x, z]) => x === cx && z === cz) % SETS.length].forEach((i) => {
      const k = KINDS[i];
      for (let r = 0; r < 11; r += 1) for (let n = 0; n < Math.max(1, r * 4); n++) {
        const b = (n / Math.max(1, r * 4)) * Math.PI * 2, x = cx + Math.cos(b) * r, z = cz + Math.sin(b) * r, big = Math.hypot(k.l, k.w); if (taken.some(([u, v, q]) => Math.hypot(u - x, v - z) < (big + q) * 0.85 + 0.5)) continue;
        for (let q = 0; q < 6; q++) {
          const a = (q / 6) * Math.PI + 0.2, s = Math.sin(a), c = Math.cos(a), at = (u: number, v: number) => [x + c * u + s * v, z - s * u + c * v] as const;
          if (![-1, 0, 1].every((u) => [-1, 0, 1].every((v) => on(...at(u * k.l, v * k.w))))) continue;
          out[i].spots.push([x, z, a]); for (const [u, v, w] of k.solid) out[i].solid.push([...at(u, v), w]); taken.push([x, z, big]); return;
        }
      }
    });
  }
  return out;
}
