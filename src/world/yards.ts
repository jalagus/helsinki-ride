// Furnishes every playground, court and gym in the map by its kind (`world.yards`, from tools/map/yards.py), so that none stands empty.
// Where the things really stand is not surveyed: a place worth more is modelled by hand from the aerial photo, and left out of `yards` (`OWN_YARDS` in sights.py).
import type * as THREE from 'three';
import type { World } from './data';
import { goal, MACHINES, rig, type Thing, volleyball } from './kasinonranta';
import { KINDS as PLAY } from './playground';
import { CHROME, disc, join, painted, plastic, rod, RUBBER, soft, type Stuff, wood, ZINC } from './propKit';
import { inRing, type Terrain } from './terrain';

/** A shape, half its length along x and along z with the room it needs, what stops people ([x, z, radius] and [x, z, x, z]) and from how far it is seen. */
interface Kind { make: () => THREE.BufferGeometry; l: number; w: number; solid?: number[][]; lines?: number[][]; range?: number }
const POST = painted('#4a5054', 0.45), WHITE = plastic('#ecebe4', 0.4), LINE: Stuff = ['#dcdcd4', 0.9, 0, 0], ROAD = 1, ROCK = 9, FIRM = new Set([2, 4, 13, 17]); // lines are painted on asphalt, slabs and rubber only

/** A low frame of timber with sand in it. */
const sandpit = () => join([...[-1, 1].flatMap((s) => [soft(2.7, 0.26, 0.13, 0, 0.10, s * 1.28, wood('#8f7450', 1)), soft(0.13, 0.26, 2.7, s * 1.28, 0.10, 0, wood('#8f7450', 3)), soft(0.5, 0.04, 0.5, s * 1.1, 0.25, s * 1.1, wood('#a58a60', 1))]), soft(2.5, 0.1, 2.5, 0, 0.09, 0, ['#c8b48c', 0.98, 0, 0], 0.02)]);
/** A basketball hoop on a post behind the line; the ring hangs `h` metres up. */
const hoop = (h = 3.05) => join([rod([[0, -0.2, -0.9], [0, h - 0.5, -0.9], [0, h + 0.1, -0.35]], 0.075, POST, 12), soft(1.8, 1.05, 0.04, 0, h + 0.37, 0, WHITE, 0.01), ...[[0, 0.80, 1.7], [0, -0.05, 1.7]].map(([, y, l]) => soft(l, 0.05, 0.045, 0, h + 0.0 + y, 0.002, painted('#b5382c'))), ...[-1, 1].map((s) => soft(0.04, 0.42, 0.045, s * 0.29, h + 0.30, 0.003, painted('#b5382c'))), soft(0.62, 0.04, 0.045, 0, h + 0.50, 0.003, painted('#b5382c')),
  rod([[0, h, 0.02], [0, h, 0.16]], 0.03, painted('#c4502c'), 8), rod(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return [Math.sin(a) * 0.225, h, 0.375 - Math.cos(a) * 0.225]; }), 0.010, painted('#c4502c'), 6), ...Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, b = a + 0.5; return rod([[Math.sin(a) * 0.22, h, 0.375 + Math.cos(a) * 0.22], [Math.sin(b) * 0.13, h - 0.42, 0.375 + Math.cos(b) * 0.13]], 0.005, WHITE, 3); })]);
/** A tennis net along x. */
const net = (l: number) => { const h = l / 2, parts = [soft(l, 0.06, 0.02, 0, 0.94, 0, WHITE, 0.005), ...[-1, 1].map((s) => rod([[s * h, -0.2, 0], [s * h, 1.07, 0]], 0.045, painted('#2f5a45'), 12)), rod([[-h, 1.05, 0], [0, 0.93, 0], [h, 1.05, 0]], 0.006, ZINC, 4)]; for (let x = -h; x <= h; x += 0.14) parts.push(rod([[x, 0.03, 0], [x, 0.92, 0]], 0.0025, RUBBER, 3)); for (let y = 0.08; y < 0.92; y += 0.12) parts.push(rod([[-h, y, 0], [h, y, 0]], 0.0025, RUBBER, 3)); return join(parts); };
/** A ramp for skateboards, up towards -z, and a low box with a steel edge. */
const ramp = () => { const parts: THREE.BufferGeometry[] = [], n = 8; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, y = 0.95 * t ** 1.8; parts.push(soft(2.4, Math.max(0.05, y), 2.0 / n + 0.004, 0, y / 2, 1.0 - 2.0 * t, ['#a5a39c', 0.8, 0, 0], 0.002)); } return join([...parts, rod([[-1.2, 0.97, -1.0], [1.2, 0.97, -1.0]], 0.03, CHROME, 8)]); };
const box = () => join([soft(0.7, 0.42, 2.4, 0, 0.21, 0, ['#9a988f', 0.85, 0, 0], 0.01), ...[-1, 1].map((s) => soft(0.05, 0.05, 2.4, s * 0.34, 0.41, 0, ZINC, 0.005))]);
/** Walls and bars to jump between. */
const blocks = () => join([soft(2.2, 1.1, 0.3, 0, 0.55, 0, ['#a5a39c', 0.85, 0, 0], 0.01), soft(0.3, 0.75, 1.8, 1.5, 0.37, 1.2, ['#a5a39c', 0.85, 0, 0], 0.01), ...[-1.4, 0].map((x) => rod([[x, 0, 1.6], [x, 1.5, 1.6]], 0.045, POST)), rod([[-1.4, 1.45, 1.6], [0, 1.45, 1.6]], 0.022, CHROME, 8), disc(0.05, 0.02, 0, 1.5, 1.6, 'y', ZINC)]);
const strip = () => soft(0.05, 0.012, 1.02, 0, 0.008, 0, LINE, 0.002);

const legs = (h: number) => [[-h, 0, 0.08], [h, 0, 0.08]], around = (w: number, d: number) => [[-w, 0, w, 0], [-w, 0, -w, -d], [w, 0, w, -d], [-w, -d, w, -d]];
const KINDS: Record<string, Kind> = {
  ...Object.fromEntries(PLAY.map((k, i) => [`play${i}`, k])),
  sandpit: { make: sandpit, l: 1.4, w: 1.4 }, hoop: { make: () => hoop(), l: 0.9, w: 0.9, solid: [[0, -0.9, 0.12]], range: 320 }, low: { make: () => hoop(2.6), l: 0.9, w: 0.9, solid: [[0, -0.9, 0.12]] },
  small: { make: () => goal(), l: 1.6, w: 1.1, lines: around(1.5, 1.1) }, middle: { make: () => goal(5 / 3, 1), l: 2.6, w: 1.4, lines: around(2.5, 1.4), range: 320 }, full: { make: () => goal(2.44, 1.22), l: 3.7, w: 1.4, lines: around(3.66, 1.4), range: 420 },
  tennis: { make: () => net(12.8), l: 6.5, w: 0.2, lines: [[-6.4, 0, 6.4, 0]], range: 320 }, padel: { make: () => net(10), l: 5.0, w: 0.2, lines: [[-5, 0, 5, 0]] }, volley: { make: volleyball, l: 4.8, w: 0.2, solid: legs(4.75), range: 320 },
  ...Object.fromEntries(MACHINES.map((make, i) => [`gym${i}`, { make, l: 0.7, w: 1.0, solid: [[0, 0, 0.45]] }])), rig: { make: rig, l: 1.3, w: 2.4, solid: [-2.3, -0.75, 0.75, 2.3].flatMap((z) => [[-1.12, z, 0.07], [1.12, z, 0.07]]), range: 260 },
  ramp: { make: ramp, l: 1.3, w: 1.1, solid: [[-0.7, -0.4, 0.5], [0.7, -0.4, 0.5], [0, -0.4, 0.5]] }, box: { make: box, l: 0.5, w: 1.3, lines: [[0, -1.1, 0, 1.1]] }, blocks: { make: blocks, l: 1.7, w: 2.1, lines: [[-1.1, 0, 1.1, 0], [1.5, 0.3, 1.5, 2.1]] },
};
/** What stands on playgrounds of growing size, taken in turn so that neighbours differ: small ones get the start of a list. */
const SETS = [['play1', 'sandpit', 'play2', 'play0', 'play3', 'play4', 'play5'], ['play0', 'sandpit', 'play3', 'play6', 'play2', 'play5', 'play4'], ['sandpit', 'play6', 'play2', 'play3', 'play0', 'play4', 'play5']];

/** What `yards` asks for, less what stands there already (`before`: places as [x, z]). */
export function furnish(world: World, t: Terrain, before: number[][]): Thing[] {
  const spots: Record<string, number[][]> = {}, painted_: number[][] = [], taken: number[][] = [];
  const put = (k: string, x: number, z: number, a: number) => { (spots[k] ??= []).push([x, z, a]); taken.push([x, z, Math.hypot(KINDS[k].l, KINDS[k].w)]); };
  const turn = (x: number, z: number, a: number, u: number, v: number): [number, number] => { const s = Math.sin(a), c = Math.cos(a); return [x + c * u + s * v, z - s * u + c * v]; };
  for (const y of world.yards ?? []) {
    const trees = world.trees.filter((q) => Math.hypot(q[0] - y.x, q[1] - y.z) < y.l), free = (x: number, z: number) => { const s = t.surface(x, z); return s < 128 && s !== ROAD && s !== ROCK && !trees.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.8); };
    /** Whether a thing fits: free ground under all of it, near enough level, and nothing else there. */
    const fits = (k: string, x: number, z: number, a: number, inside = true) => {
      const { l, w } = KINDS[k], big = Math.hypot(l, w), h = t.ground(x, z); if (inside && taken.some(([u, v, q]) => Math.hypot(u - x, v - z) < (big + q) * 0.8 + 0.4)) return false;
      return [-1, 0, 1].every((u) => [-1, 0, 1].every((v) => { const [p, q] = turn(x, z, a, u * l, v * w); return free(p, q) && Math.abs(t.ground(p, q) - h) < 0.45 && (!inside || inRing(p, q, y.o)); }));
    };
    /** The best place on the ground that is left, tried outwards from the middle. */
    const find = (k: string, turns: number[]) => { for (let r = 0; r < y.l / 2; r += 0.8) for (let n = 0; n < Math.max(1, Math.round(r * 5)); n++) { const b = (n / Math.max(1, Math.round(r * 5))) * Math.PI * 2 + y.x, x = y.x + Math.cos(b) * r, z = y.z + Math.sin(b) * r; if (!inRing(x, z, y.o)) continue; for (const a of turns) if (fits(k, x, z, a)) { put(k, x, z, a); return true; } } return false; };
    /** At `v` along the yard from its middle, moved in until it fits. */
    const end = (k: string, side: number, back: number) => { for (let v = y.l / 2 - back; v > y.l / 2 - back - 9 && v > y.l * 0.25; v -= 0.5) { const [x, z] = turn(y.x, y.z, y.a, 0, side * v), a = side > 0 ? y.a + Math.PI : y.a; if (fits(k, x, z, a, false)) { put(k, x, z, a); return v; } } return 0; };
    /** A line on the ground between two points of the yard, u across and v along. */
    const line = (u0: number, v0: number, u1: number, v1: number) => { const l = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(l)), h = Math.atan2(u1 - u0, v1 - v0); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, [x, z] = turn(y.x, y.z, y.a, u0 + (u1 - u0) * f, v0 + (v1 - v0) * f); if (free(x, z) && FIRM.has(t.surface(x, z))) painted_.push([x, z, y.a + h]); } };
    const frame = (u: number, v: number) => { line(-u, -v, u, -v); line(-u, v, u, v); line(-u, -v, -u, v); line(u, -v, u, v); }, seed = Math.abs(Math.round(y.x * 7 + y.z * 13)), area = y.l * y.w;
    if (y.k === 'play') {
      const there = before.filter(([x, z]) => inRing(x, z, y.o)).length, want = Math.max(there ? 0 : 1, Math.min(7, Math.round(Math.sqrt(area) / 3)) - there), turns = [y.a, y.a + Math.PI / 2, y.a + 0.6, y.a - 0.6]; let n = 0;
      for (const p of before) if (inRing(p[0], p[1], y.o)) taken.push([p[0], p[1], 2.2]);
      for (const k of SETS[seed % SETS.length]) if (n < want && find(k, turns)) n++;
    } else if (y.k === 'soccer' || y.k === 'multi' || y.k === 'panna') { const k = y.l > 80 ? 'full' : y.l > 34 ? 'middle' : 'small'; for (const s of [-1, 1]) end(k, s, y.m ? 0 : k === 'full' ? 3 : 1.5); }
    else if (y.k === 'basketball') { const k = area < 150 ? 'low' : 'hoop', far = [1, -1].map((s) => (s < 0 && y.l < 13 ? 0 : end(k, s, 1.9))), u = y.w / 2 - 0.4, v = y.l / 2 - 0.4; if (y.l > 9) { frame(u, v); if (far[1]) line(-u, 0, u, 0); } for (const s of far[1] ? [1, -1] : [1]) { const b = Math.min(2.45, u - 0.3); line(-b, s * v, -b, s * (v - 5.6)); line(b, s * v, b, s * (v - 5.6)); line(-b, s * (v - 5.6), b, s * (v - 5.6)); } }
    else if (y.k === 'tennis' && y.l > 22) { put('tennis', y.x, y.z, y.a); const v = Math.min(11.885, y.l / 2 - 0.3); frame(5.485, v); line(-4.115, -v, -4.115, v); line(4.115, -v, 4.115, v); line(-4.115, 6.4, 4.115, 6.4); line(-4.115, -6.4, 4.115, -6.4); line(0, -6.4, 0, 6.4); }
    else if (y.k === 'padel') { const n = Math.max(1, Math.round(area / 230)); for (let i = 0; i < n; i++) { const [x, z] = turn(y.x, y.z, y.a, 0, ((i + 0.5) / n - 0.5) * y.l); put('padel', x, z, y.a + Math.PI / 2); } }
    else if (y.k.endsWith('volleyball')) { const [x, z] = [y.x, y.z]; if (fits('volley', x, z, y.a, false)) put('volley', x, z, y.a); }
    else if (y.k === 'fitness') { if (area > 45) find('rig', [y.a, y.a + Math.PI / 2]); for (let i = 0; i < Math.min(8, area / 14); i++) find(`gym${(i + seed) % MACHINES.length}`, [y.a, y.a + Math.PI / 2]); }
    else if (y.k === 'skateboard') { for (const s of [-1, 1]) end('ramp', s, 1.4); find('box', [y.a, y.a + 0.4]); if (area > 200) find('box', [y.a + 1.2]); }
    else if (y.k === 'parkour') { find('blocks', [y.a, y.a + Math.PI / 2]); find('rig', [y.a, y.a + Math.PI / 2]); find('blocks', [y.a + Math.PI, y.a - Math.PI / 2]); }
  }
  const out: Thing[] = Object.entries(spots).map(([k, list]) => { const { make, solid = [], lines = [], range = 220 } = KINDS[k]; return { geometry: make(), spots: list, range, solid: list.flatMap(([x, z, a]) => solid.map(([u, v, r]) => [...turn(x, z, a, u, v), r])), lines: list.flatMap(([x, z, a]) => lines.map(([u0, v0, u1, v1]) => [...turn(x, z, a, u0, v0), ...turn(x, z, a, u1, v1)])) }; });
  return painted_.length ? [...out, { geometry: strip(), spots: painted_, range: 160, solid: [], lines: [] }] : out;
}
