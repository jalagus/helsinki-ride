// Openings in the paving round the trunks of street trees: the register knows the tree, no map its bed. In asphalt and slabs a square of setts with crushed stone in the middle, among setts only the stone.
import * as THREE from 'three';
import type { Scene } from '../areas/area';
import type { World } from './data';
import { geometry, matOver } from './mats';
import type { P2 } from './shapes';
import { SURFACES } from './surfaces';
import type { Terrain } from './terrain';

const K = (n: (typeof SURFACES)[number]) => SURFACES.indexOf(n), GRAVEL = K('gravel'), SETTS = K('cobble'), FIRM = new Set([K('path'), SETTS, K('paver'), K('yardAsphalt')]);
/** Half the side of the opening and of the stone in it; the least there is room for; how far the setts and the stone lie above the ground (its own unevenness is some millimetres). */
const HALF = 0.78, INNER = 0.48, LEAST = 0.2, UP = 0.012, STONE = 0.02;
/** Pits are kept in squares of this side, and drawn to this distance, m. */
const SQUARE = 80, SEEN = 170;

/** (x, z) is the trunk, `o` the outline, `inner` that of the stone; `setts` tells whether there is a frame. */
export interface Pit { x: number; z: number; o: P2[]; inner: P2[]; setts: boolean }

/** Does this trunk stand in paving, with no soil in reach? */
export const paved = (t: Terrain, x: number, z: number) => FIRM.has(t.surface(x, z) as number) && t.deck(x, z) == null && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => { const c = t.surface(x + Math.sin((k * Math.PI) / 4) * 0.6, z + Math.cos((k * Math.PI) / 4) * 0.6) as number; return FIRM.has(c) || c === K('road') || c === K('kerb') || c === K('paint') || c >= 128; });

export function pitsOf(world: Pick<World, 'trees' | 'edges'>, t: Terrain): Pit[] {
  // The way each lies along, by the square of 16 m.
  const ways = new Map<string, [number, number, number, number][]>(), key = (x: number, z: number) => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  const trunks = world.trees.filter(([x, z, k]) => k !== 'bush' && k !== 'log' && paved(t, x, z)); if (!trunks.length) return [];
  for (const e of world.edges) if (e.d == null && !e.t) for (let i = 1; i < e.p.length; i++) { const [a, b] = [e.p[i - 1], e.p[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8)); let was = ''; for (let q = 0; q <= n; q++) { const k = key(a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n); if (k === was) continue; was = k; const l = ways.get(k); if (l) l.push([a[0], a[1], b[0], b[1]]); else ways.set(k, [[a[0], a[1], b[0], b[1]]]); } }
  return trunks.map(([x, z]) => {
    let least = Infinity, ux = 1, uz = 0;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [ax, az, bx, bz] of ways.get(key(x + i * 16, z + j * 16)) ?? []) { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l * l))), d = Math.hypot(ax + dx * k - x, az + dz * k - z); if (d < least) { least = d; ux = dx / l; uz = dz / l; } }
    // Each side goes out as far as the paving does, less the width of a kerb.
    const reach = (vx: number, vz: number, most: number) => { let d = LEAST; while (d < most && [-0.4, 0, 0.4].every((o) => FIRM.has(t.surface(x + vx * (d + 0.3) - vz * o, z + vz * (d + 0.3) + vx * o) as number))) d += 0.08; return Math.min(d, most); };
    const setts = (t.surface(x, z) as number) !== SETTS, most = setts ? HALF : INNER, [n, e, s, w] = [reach(ux, uz, most), reach(-uz, ux, most), reach(-ux, -uz, most), reach(uz, -ux, most)];
    const ring = (c: number): P2[] => [[n, e], [-s, e], [-s, -w], [n, -w]].map(([u, v]) => { const p = Math.sign(u) * Math.max(0.16, Math.abs(u) - c), q = Math.sign(v) * Math.max(0.16, Math.abs(v) - c); return [x + ux * p - uz * q, z + uz * p + ux * q]; });
    return { x, z, o: ring(0), inner: ring(setts ? HALF - INNER : 0), setts };
  });
}

/** Tells the ground's material not to look in the ground map for neighbours to blend with: that knows only what lies beneath. */
export const unblended = (n: number) => { const a = new Uint8Array(n * 4); for (let i = 2; i < a.length; i += 4) a[i] = 180; return new THREE.BufferAttribute(a, 4, true); };

export function treePits(world: World, t: Terrain, ground: THREE.Material): Scene | null {
  const pits = pitsOf(world, t); if (!pits.length) return null;
  const group = new THREE.Group(), y = (x: number, z: number) => t.ground(x, z), squares = new Map<string, Pit[]>(), parts: { x: number; z: number; mesh: THREE.Mesh }[] = [];
  for (const p of pits) { const k = `${Math.floor(p.x / SQUARE)},${Math.floor(p.z / SQUARE)}`, l = squares.get(k); if (l) l.push(p); else squares.set(k, [p]); }
  for (const [k, list] of squares) {
    const pos: number[] = [], kinds: number[] = [], lay = (o: P2[], up: number, kind: number) => { const m = matOver(o, y, up); for (const v of m) pos.push(v); for (let i = 0; i < m.length; i += 3) kinds.push(kind); };
    for (const p of list) { if (p.setts) lay(p.o, UP, SETTS); lay(p.inner, STONE, GRAVEL); }
    const g = geometry(pos, y); g.setAttribute('aClass', new THREE.BufferAttribute(Uint8Array.from(kinds), 1)); g.setAttribute('aBed', unblended(kinds.length));
    const [i, j] = k.split(',').map(Number), mesh = new THREE.Mesh(g, ground); mesh.receiveShadow = true; group.add(mesh); parts.push({ x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, mesh });
  }
  return { group, small: true, update: (x, z) => { for (const p of parts) p.mesh.visible = Math.hypot(p.x - x, p.z - z) < SEEN; } };
}
