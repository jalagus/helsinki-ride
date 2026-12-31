// Artificial turf laid as thin mats over the ground, and the white lines of tracks and football fields. Outlines and lines come from tools/map/sports.py; the running tracks themselves are the ground's own red rubber.
import { LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { Scene } from '../areas/area';
import type { World } from './data';
import { courtsOf } from './padel';
import { finish, type Parts } from './parts';
import { NOISE_GLSL } from './propKit';
import type { P2 } from './shapes';
import type { Terrain } from './terrain';

export const LAID = 0.022, DRAWN = 0.012;
/** Masts that light a field: places, height above the ground, and strength where they are not those of a football field. */
export interface Floods { at: P2[]; h: number; power?: number }

/** What of a ring lies within a triangle that turns the same way as `cross` below. */
export function within(ring: P2[], tri: P2[]): P2[] {
  let out = ring;
  for (let i = 0; i < 3 && out.length; i++) {
    const [ax, az] = tri[i], [bx, bz] = tri[(i + 1) % 3], side = ([x, z]: P2) => (bx - ax) * (z - az) - (bz - az) * (x - ax), from = out; out = [];
    from.forEach((p, k) => {
      const q = from[(k + 1) % from.length], s = side(p), t = side(q);
      if (s >= 0) out.push(p);
      if (s >= 0 !== t >= 0) { const f = s / (s - t); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
    });
  }
  return out;
}

/** A mat cut along the same triangles as the ground, so that nothing beneath can come through it. */
export const matOver = (line: P2[], y: (x: number, z: number) => number, up = LAID): number[] => finish(matParts(line, y, up));
/** The same with pauses: a whole field takes a tenth of a second. */
export function* matParts(line: P2[], y: (x: number, z: number) => number, up = LAID): Parts<number[]> {
  // What is cut out keeps the turn of the outline, which must be that of the triangles, or it faces down.
  const ring = line.reduce((s, p, i) => { const q = line[(i + 1) % line.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? [...line].reverse() : line;
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs)), z0 = Math.floor(Math.min(...zs)), z1 = Math.ceil(Math.max(...zs)), pos: number[] = [];
  for (let z = z0; z < z1; z++) {
    if (!((z - z0) & 3)) yield;
    // Only edges that reach this row can cut its squares.
    const rows = ring.filter((_, i) => { const a = ring[i][1], b = ring[(i + 1) % ring.length][1]; return Math.max(a, b) >= z && Math.min(a, b) <= z + 1; }).map((p) => { const q = ring[(ring.indexOf(p) + 1) % ring.length]; return [p, q]; });
    for (let x = x0; x < x1; x++) {
      const cut = rows.some(([p, q]) => Math.max(p[0], q[0]) >= x && Math.min(p[0], q[0]) <= x + 1);
      let inside = false; if (!cut) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if (az > z + 0.5 !== bz > z + 0.5 && x + 0.5 < ((bx - ax) * (z + 0.5 - az)) / (bz - az) + ax) inside = !inside; }
      if (!cut && !inside) continue;
      for (const tri of [[[x, z], [x + 1, z], [x + 1, z + 1]], [[x, z], [x + 1, z + 1], [x, z + 1]]] as P2[][]) {
        const p = cut ? within(ring, tri) : tri;
        for (let k = 2; k < p.length; k++) for (const q of [p[0], p[k], p[k - 1]]) pos.push(q[0], y(...q) + up, q[1]);
      }
    }
  }
  return pos;
}

/** A painted line of even width that follows the ground, with its corners mitred. */
export function ribbon(line: P2[], wide: number, y: (x: number, z: number) => number): number[] {
  const p: P2[] = [], shut = Math.hypot(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < 0.02;
  line.forEach((a, i) => { const b = line[i + 1]; if (!b) { p.push(a); return; } const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let k = 0; k < n; k++) p.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
  const dir = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, n = p.length, sides = p.map((q, i) => {
    const before = i ? dir(p[i - 1], q) : shut ? dir(p[n - 2], q) : null, after = i < n - 1 ? dir(q, p[i + 1]) : shut ? dir(q, p[1]) : null, a = before ?? after!, b = after ?? before!;
    const nx = -(a[1] + b[1]), nz = a[0] + b[0], l = Math.hypot(nx, nz) || 1, k = Math.min(2, 1 / Math.max(0.3, (nx * -a[1] + nz * a[0]) / l)) * (wide / 2);
    return [-1, 1].map((s) => { const x = q[0] + (s * k * nx) / l, z = q[1] + (s * k * nz) / l; return [x, y(x, z), z]; });
  });
  const out: number[] = []; for (let i = 1; i < n; i++) { const [a, b] = sides[i - 1], [c, d] = sides[i]; out.push(...a, ...b, ...c, ...b, ...d, ...c); }
  return out;
}

export const geometry = (pos: number[], y: (x: number, z: number) => number) => finish(shaped(pos, y));
function* shaped(pos: number[], y: (x: number, z: number) => number): Parts<THREE.BufferGeometry> {
  const g = new THREE.BufferGeometry(), n: number[] = []; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  for (let i = 0; i < pos.length; i += 3) { if (i % 6000 === 0) yield; const x = pos[i], z = pos[i + 2], a = y(x - 1, z) - y(x + 1, z), b = y(x, z - 1) - y(x, z + 1), l = Math.hypot(a, 2, b); n.push(a / l, 2 / l, b / l); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g;
}

/** Light of the masts on what lies on the field: through the lamp map alone, light this strong would draw a bank of fog. */
const flooded = ({ at, h, power = 150 }: Floods) => (at.length ? `{ float e = 0.0; ${at.map(([x, z]) => `{ vec3 l = vec3(vec2(${x.toFixed(1)}, ${z.toFixed(1)}) - vMat, ${h.toFixed(1)}); float d = length(l); e += ${h.toFixed(1)} / (d * d * d); }`).join(' ')}
  vec3 lampC = material.diffuseColor * vec3(1.0, 0.93, 0.82) * e * ${power.toFixed(1)} * uLampOn; reflectedLight.directDiffuse += lampC; notSun += lampC; }\n#include <lights_fragment_end>` : '#include <lights_fragment_end>');

const material = (colour: string, name: 'line' | 'turf' | 'dyed', paint: string, relief: string, floods: Floods) => pooled(`mat ${colour} ${name} ${floods.at.flat()} ${floods.h} ${floods.power}`, () => {
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMat;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>\n{ vec2 p = vMat; float px = length(fwidth(p)), close = smoothstep(0.02, 0.003, px), mid = smoothstep(0.10, 0.02, px); vec3 c = diffuseColor.rgb; ${paint} diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${relief}`).replace('#include <lights_fragment_end>', flooded(floods));
  };
  m.customProgramCacheKey = () => `mats ${name} ${floods.at.flat().join(' ')}`; return named(m, 'mat', { layer: LAYER.mat[name], own: [floods.h, floods.power ?? 150, ...floods.at.flat()] });
});

// Pile brushed one way and the other by the machine that tends it, black grains between the blades, and wear in broad patches.
const TURF = `float wide = cloud(vec3(p * 0.30, 1.0)), big = cloud(vec3(p * 0.045, 4.0)), tuft = mix(0.5, cloud(vec3(p.x * 95.0, p.y * 210.0, 3.0)), close), clump = mix(0.5, cloud(vec3(p.x * 26.0, p.y * 38.0, 6.0)), mid), streak = cloud(vec3(p.x * 0.9, p.y * 6.5, 11.0));
  vec2 q = vec2(p.x * 0.788 + p.y * 0.616, p.y * 0.788 - p.x * 0.616); float lane = smoothstep(-0.03, 0.03, sin(q.y * 1.571));
  c *= 0.66 + 0.26 * wide + 0.20 * big + 1.1 * (tuft - 0.5) + 0.7 * (clump - 0.5) + 0.18 * streak + 0.07 * lane; c = mix(c, c.g * vec3(1.05, 1.02, 0.62), 0.28 * smoothstep(0.45, 0.8, streak * 0.6 + big * 0.5)); c = mix(c, vec3(0.05, 0.055, 0.045), 0.30 * close * smoothstep(0.62, 0.8, cloud(vec3(p * 160.0, 7.0))));`;
const PILE = `{ vec2 q = vMat; float e = 0.004, w = smoothstep(3.0 * e, 0.6 * e, length(fwidth(vMat))); if (w > 0.0) {
  #define PILE_(q) (0.005 * cloud(vec3((q).x * 26.0, (q).y * 38.0, 6.0)) + 0.0022 * cloud(vec3((q).x * 95.0, (q).y * 210.0, 3.0)))
  float h0 = PILE_(q); normal = normalize(normal + mat3(viewMatrix) * vec3(h0 - PILE_(q + vec2(e, 0.0)), 0.0, h0 - PILE_(q + vec2(0.0, e))) / e * w); } }`;
/** The same pile dyed in a colour of its own and sanded with quartz, as on small courts: no yellowed blades, and paler where the sand lies. */
const DYED = `float wide = cloud(vec3(p * 0.30, 1.0)), tuft = mix(0.5, cloud(vec3(p.x * 95.0, p.y * 210.0, 3.0)), close), clump = mix(0.5, cloud(vec3(p.x * 26.0, p.y * 38.0, 6.0)), mid), streak = cloud(vec3(p.x * 0.9, p.y * 5.5, 11.0));
  c *= 0.80 + 0.22 * wide + 0.7 * (tuft - 0.5) + 0.35 * (clump - 0.5) + 0.12 * streak; c = mix(c, vec3(0.62, 0.60, 0.54), 0.10 * smoothstep(0.35, 0.8, streak * 0.5 + wide * 0.5) + 0.20 * close * smoothstep(0.70, 0.85, cloud(vec3(p * 170.0, 7.0))));`;
// Paint trodden thin, with what is beneath showing through.
const WORN = 'float worn = cloud(vec3(p * 9.0, 2.0)) * 0.6 + mix(0.5, cloud(vec3(p * 60.0, 5.0)), mid) * 0.4; c *= 0.72 + 0.32 * (1.0 - smoothstep(0.45, 0.85, worn)) + 0.06 * cloud(vec3(p * 0.8, 3.0));';

export const turfMaterial = (colour: string, floods: Floods, dyed = false) => material(colour, dyed ? 'dyed' : 'turf', dyed ? DYED : TURF, PILE, floods);
/** Stone dust laid on something else, with the grain of worn paint. */
export const looseMaterial = (colour: string) => material(colour, 'line', WORN, '', { at: [], h: 1 });
export const whiteLines = (floods: Floods) => material('#d9dad3', 'line', WORN, '', floods);

/** Everything of the kind in a block, or nothing. Padel courts have their own (`padelDraw.ts`). */
export function* sportsMats(world: Pick<World, 'turf' | 'lines' | 'yards' | 'area'>, t: Terrain, floods: Floods = { at: [], h: 1 }): Parts<Scene | null> {
  const { courts } = courtsOf(world), padel = (r: P2[]) => { const x = r.reduce((s, p) => s + p[0], 0) / r.length, z = r.reduce((s, p) => s + p[1], 0) / r.length; return r.length === 4 && courts.some((c) => Math.hypot(c.x - x, c.z - z) < 5); }, turf = (world.turf ?? []).filter((r) => !padel(r)), { lines = [] } = world; if (!turf.length && !lines.length) return null;
  const y = (x: number, z: number) => t.street(x, z), group = new THREE.Group(), boxes = turf.map((r) => ({ r, x0: Math.min(...r.map((p) => p[0])), x1: Math.max(...r.map((p) => p[0])), z0: Math.min(...r.map((p) => p[1])), z1: Math.max(...r.map((p) => p[1])) }));
  const green = turfMaterial('#4f7a45', floods), white = whiteLines(floods);
  for (const ring of turf) group.add(new THREE.Mesh(yield* shaped(yield* matParts(ring, y), y), green));
  const on = ([x, z]: P2) => boxes.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inside(b.r, x, z));
  const drawn: number[] = []; for (const l of lines) { yield; const up = DRAWN + (on(l[l.length >> 1]) || on(l[0]) ? LAID : 0); for (const v of ribbon(l, up > DRAWN ? 0.11 : 0.06, (x, z) => y(x, z) + up)) drawn.push(v); }
  if (drawn.length) group.add(new THREE.Mesh(yield* shaped(drawn, y), white));
  for (const o of group.children) o.receiveShadow = true;
  return { group };
}
const inside = (r: P2[], x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
