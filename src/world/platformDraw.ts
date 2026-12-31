// Draws the platforms of `platforms.ts` after photographs of the stops of line 15: granite kerb, a dark strip to feel with the feet, slabs in mixed greys, and long shelters of dark steel and glass with lit posters. The prints are made up.
import { FLAG, LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { Scene } from '../areas/area';
import type { World } from './data';
import { BACK, bays, BIN, FRONT, island, onPlatform, type Platform, shelterLine } from './platforms';
import { dress, freshProp, join, NOISE_GLSL, painted, plastic, propMaterial, soft, type Stuff, turned, wire, ZINC } from './propKit';
import type { Placed } from './skate';
import type { Terrain } from './terrain';
import { thinMeshes } from './thin';

/** Powder-coated and new: nothing chips yet. */
const coat = (c: string, rough: number): Stuff => [c, rough, 0.12, 0];
const STEEL = coat('#25292b', 0.4), ROOF = coat('#34393b', 0.45), UNDER = coat('#575d5f', 0.5), RAIL = painted('#5f6669', 0.4), BENCH = coat('#1f2224', 0.5), GREEN = coat('#2d6a4a', 0.4), GLOSS = plastic('#101213', 0.2);
/** Height of the roof's underside, and how far it reaches past the posts. */
const TALL = 2.62, OVER = 0.28, NEAR = 140, FAR = 800;
const PLAIN = { w: 1024, rows: 768 }, PRINT = { poster: (k: number) => [(k % 4) * 256, 0, 256, 384], times: [0, 384, 256, 384], board: [256, 384, 512, 288], sign: [768, 384, 256, 256] };

/** The top and the upright sides of one platform, round its own middle. `aAt` is metres along, metres from the nearest edge that has a track (or -1 on the sides) and metres from the back. */
export function slabShape(p: Platform, q: Placed, low: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], n = Math.ceil(p.l), half = p.w / 2, s = Math.sin(p.a), c = Math.cos(p.a), y = (v: number, u: number) => q.park.deck(...onPlatform(p, v, u));
  const put = (v: number, u: number, h: number, k: number[], d: number) => { const [x, z] = onPlatform(p, v, u); pos.push(x - p.x, h, z - p.z); nor.push(...k); at.push(v, d, h); };
  const edge = (u: number) => (island(p) ? half - Math.abs(u) : half - u * p.t[0]);
  const quad = (a: [number, number, number, number], b: typeof a, e: typeof a, f: typeof a, k: number[]) => { for (const i of [a, b, e, a, e, f]) put(i[0], i[1], i[2], k, i[3]); };
  for (let i = 0; i < n; i++) {
    const v0 = -p.l / 2 + (p.l * i) / n, v1 = -p.l / 2 + (p.l * (i + 1)) / n, slope = (y(v1, 0) - y(v0, 0)) / (v1 - v0), up = [-s * slope, 1, -c * slope];
    // Cut in the middle, as the distance to the track turns there on an island.
    for (const [a, b] of [[-half, 0], [0, half]]) quad([v0, a, y(v0, a), edge(a)], [v1, a, y(v1, a), edge(a)], [v1, b, y(v1, b), edge(b)], [v0, b, y(v0, b), edge(b)], up);
    for (const e of [-1, 1]) { const y0 = y(v0, e * half), y1 = y(v1, e * half), f = [v0, v1].map((v) => Math.min(y(v, e * half), low(...onPlatform(p, v, e * (half + 0.2)))) - 0.35), k = [c * e, 0, -s * e]; if (e > 0) quad([v0, half, f[0], -1], [v0, half, y0, -1], [v1, half, y1, -1], [v1, half, f[1], -1], k); else quad([v0, -half, f[0], -1], [v1, -half, f[1], -1], [v1, -half, y1, -1], [v0, -half, y0, -1], k); }
  }
  for (const e of [-1, 1]) { const v = (e * p.l) / 2, l = y(v, -e * half), h = y(v, e * half); quad([v, -e * half, l - 0.4, -1], [v, e * half, h - 0.4, -1], [v, e * half, h, -1], [v, -e * half, l, -1], [s * e, 0, c * e]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 3)); return g;
}
function paving() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aAt; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = aAt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt;\n${NOISE_GLSL}
      // How much of a point lies in joints this wide that come round every so many metres.
      float joint(float x, float every, float wide) { float w = max(fwidth(x), 1e-4), d = abs(fract(x / every + 0.5) - 0.5) * every; return clamp((wide * 0.5 - d) / w + 0.5, 0.0, 1.0) * min(1.0, wide / w); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q = vAt.xy; vec3 p = vec3(vAt.x, vAt.z, vAt.y), c; float px = max(length(fwidth(q)), 1e-4), close = smoothstep(0.012, 0.002, px), far = smoothstep(0.08, 0.35, px);
        float wide = cloud(p * 0.6), speck = mix(0.5, grit(floor(p * 260.0)), close), mottle = cloud(p * 5.0);
        if (vAt.y < -0.5) { c = vec3(0.40, 0.385, 0.36) * (0.80 + 0.25 * mottle + 0.2 * (speck - 0.5)); c *= 1.0 - 0.6 * joint(vAt.x, 1.0, 0.010); }
        else {
          float row = floor(q.y / 0.30), run = q.x + 0.30 * mod(row, 2.0), tone = grit(vec3(floor(run / 0.60), row, 7.0)); vec3 slab = tone < 0.38 ? vec3(0.255, 0.255, 0.258) : tone < 0.74 ? vec3(0.33, 0.325, 0.315) : vec3(0.42, 0.405, 0.375);
          slab = mix(slab, vec3(0.325, 0.32, 0.31), 0.35 + 0.5 * far); slab *= 1.0 - 0.62 * max(joint(q.y, 0.30, 0.008), joint(run, 0.60, 0.008));
          vec3 kerb = vec3(0.46, 0.445, 0.42) * (1.0 - 0.55 * joint(q.x, 1.0, 0.008)), strip = vec3(0.085, 0.088, 0.09) * (1.0 + 0.9 * joint(q.x, 0.05, 0.02) * close) * (1.0 - 0.4 * joint(q.x, 0.30, 0.006));
          float w = max(fwidth(q.y), 1e-4), k = smoothstep(0.40 - w, 0.40 + w, q.y), b = smoothstep(0.95 - w, 0.95 + w, q.y) * (1.0 - smoothstep(1.25 - w, 1.25 + w, q.y));
          c = mix(kerb, slab, k); c = mix(c, strip, b); c *= 1.0 - 0.5 * (joint(q.y - 0.40, 40.0, 0.010));
          c *= 0.84 + 0.18 * wide + 0.14 * mottle + 0.16 * (speck - 0.5);
        }
        diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'platform'; return named(m, 'platform', { layer: LAYER.platform.paving });
}

type Box = readonly [w: number, h: number, d: number, x: number, y: number, z: number];
const block = ([w, h, d, x, y, z]: Box, s: Stuff) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), s);
/** Which bays hold a lit poster in place of glass, the timetable, and benches. */
const plan = (n: number) => ({ posters: n > 4 ? [0, n - 2] : n > 3 ? [0, n - 1] : [0], times: 1, benches: Array.from({ length: n }, (_, k) => k).filter((k) => k !== 0 && (n < 4 || k !== n - 2)) });
/** A shelter from its middle on the floor: x along, open towards +z. Between two tracks (`both`) it is open on both sides, with the glass in the middle. */
export function shelterShape(l: number, both: boolean) {
  const at = bays(l), n = at.length - 1, b = l / n, { posters, times, benches } = plan(n), back = both ? 0 : BACK, z0 = both ? -1.0 : BACK - 0.22, z1 = both ? 1.0 : FRONT + 0.42, deep = z1 - z0, mid = (z0 + z1) / 2, long = l + 2 * OVER, near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [];
  near.push(soft(long, 0.10, deep, 0, TALL + 0.07, mid, ROOF, 0.02), soft(long - 0.1, 0.03, deep - 0.1, 0, TALL + 0.005, mid, UNDER, 0.004)); far.push(block([long, 0.12, deep, 0, TALL + 0.06, mid], ROOF));
  const rows = both ? [0] : [BACK, FRONT];
  for (const z of rows) { near.push(soft(l + 0.08, 0.09, 0.06, 0, TALL - 0.05, z, STEEL, 0.006)); for (const x of at) { near.push(soft(0.075, TALL + 0.12, 0.075, x, TALL / 2 - 0.06, z, STEEL, 0.008), soft(0.16, 0.012, 0.16, x, 0.008, z, STEEL, 0.004)); far.push(block([0.08, TALL + 0.1, 0.08, x, TALL / 2 - 0.05, z], STEEL)); } }
  for (const x of at) near.push(soft(0.05, 0.07, deep - 0.12, x, TALL - 0.03, mid, STEEL, 0.006));
  for (let k = 0; k < n; k++) {
    const x = at[k] + b / 2, w = b - 0.075;
    if (posters.includes(k)) { near.push(soft(Math.min(1.36, w), 2.02, 0.16, x, 1.24, back, GLOSS, 0.02), ...[-0.5, 0.5].map((e) => soft(0.07, 0.3, 0.1, x + e, 0.12, back, STEEL, 0.006))); far.push(block([Math.min(1.36, w), 2.02, 0.14, x, 1.24, back], GLOSS)); }
    else { glass.push(block([w - 0.02, 2.0, 0.010, x, 1.2, back], plastic('#ffffff'))); near.push(soft(w, 0.035, 0.035, x, 0.18, back, STEEL, 0.004), soft(w, 0.035, 0.035, x, 2.22, back, STEEL, 0.004)); far.push(block([w, 0.035, 0.035, x, 0.18, back], STEEL), block([w, 0.035, 0.035, x, 2.22, back], STEEL)); }
    if (k === times) { near.push(soft(0.74, 1.06, 0.05, x, 1.52, back + 0.045, GREEN, 0.01)); far.push(block([0.74, 1.06, 0.05, x, 1.52, back + 0.045], GREEN)); if (both) { near.push(soft(0.74, 1.06, 0.05, x, 1.52, -0.045, GREEN, 0.01)); } }
    if (benches.includes(k)) for (const e of both ? [1, -1] : [1]) { near.push(soft(b * 0.82, 0.045, 0.36, x, 0.49, back + e * 0.27, BENCH, 0.01), ...[-1, 1].map((i) => soft(0.04, 0.05, 0.42, x + i * b * 0.34, 0.45, back + e * 0.22, STEEL, 0.006))); far.push(block([b * 0.82, 0.05, 0.36, x, 0.49, back + e * 0.27], BENCH)); }
    light.push(soft(Math.min(1.25, b * 0.62), 0.03, 0.1, x, TALL - 0.02, both ? 0.55 : -0.05, plastic('#f1f0ea', 0.3), 0.004)); if (both) light.push(soft(Math.min(1.25, b * 0.62), 0.03, 0.1, x, TALL - 0.02, -0.55, plastic('#f1f0ea', 0.3), 0.004));
  }
  // At one end a short pane against the wind; the stop's sign stands on the roof there, and a screen hangs from it.
  if (!both) { const x = -l / 2, z = BACK + 0.36; glass.push(block([0.010, 2.0, 0.62, x, 1.2, z], plastic('#ffffff'))); near.push(soft(0.03, 2.1, 0.03, x, 1.2, z + 0.32, STEEL, 0.004)); }
  const x = -l / 2 + 0.25; near.push(soft(0.09, 0.74, 1.0, x, TALL + 0.62, mid, STEEL, 0.02), ...[-0.35, 0.35].map((e) => soft(0.05, 0.2, 0.05, x, TALL + 0.2, mid + e, STEEL, 0.004)), soft(0.1, 0.46, 0.84, x + 0.75, TALL - 0.29, mid, GLOSS, 0.015)); far.push(block([0.09, 0.74, 1.0, x, TALL + 0.62, mid], STEEL), block([0.1, 0.46, 0.84, x + 0.75, TALL - 0.29, mid], GLOSS));
  near.push(soft(1.7, 0.22, 0.03, at[n - 1], 2.38, back + 0.04, GREEN, 0.004)); if (both) near.push(soft(1.7, 0.22, 0.03, at[n - 1], 2.38, -0.04, GREEN, 0.004));
  return { near: join(near), far: join(far), glass: join(glass), light: join(light), mid, x, back, at, b, posters, times };
}
/** A tall round bin of dark steel with a slanted lid. */
function binShape() {
  const lid = turned([[0.001, 0], [0.235, 0], [0.245, 0.03], [0.235, 0.05], [0.001, 0.06]], coat('#3a4043', 0.35), 0, 0, 24).rotateX(0.34).translate(0, 1.0, 0);
  return join([turned([[0.001, 0.02], [0.215, 0.02], [0.215, 0.07], [0.23, 0.08], [0.23, 0.88], [0.21, 0.9], [0.2, 0.78], [0.001, 0.76]], coat('#3a4043', 0.38), 0, 0, 24), turned([[0.218, 0.0], [0.222, 0.06]], ZINC, 0, 0, 24), lid, ...[-0.2, 0.2].map((x) => soft(0.03, 0.2, 0.05, x, 0.95, -0.02, coat('#3a4043', 0.35), 0.004))]);
}
/** Posts, a round handrail and four bars between, along the back. */
function railing(p: Platform, y: (x: number, z: number) => number): THREE.BufferGeometry | null {
  const u = -p.t[0] * (p.w / 2 - 0.12), out: THREE.BufferGeometry[] = [];
  for (const [a, b] of p.r ?? []) {
    const n = Math.max(1, Math.round((b - a) / 2)), at = Array.from({ length: n + 1 }, (_, k) => { const [x, z] = onPlatform(p, a + ((b - a) * k) / n, u); return [x - p.x, y(x, z), z - p.z]; });
    for (const [x, h, z] of at) out.push(wire([[x, h - 0.15, z], [x, h + 1.05, z]], 0.026, RAIL));
    for (const [up, r] of [[1.08, 0.024], [0.86, 0.008], [0.66, 0.008], [0.46, 0.008], [0.26, 0.008]]) for (let k = 1; k <= n; k++) out.push(wire([at[k - 1], at[k]].map(([x, h, z]) => [x, h + up, z]), r, RAIL));
  }
  return out.length ? join(out) : null;
}

/** Everything printed, on one sheet: four posters, a timetable, a screen, the sign of a tram stop, and the names below. */
function sheet(names: [string, string][]) {
  const c = document.createElement('canvas'); c.width = PLAIN.w; c.height = PLAIN.rows + 128 * Math.ceil(names.length / 2); const g = c.getContext('2d')!, FONT = '"Helvetica Neue", Arial, sans-serif';
  const box = (x: number, y: number, w: number, h: number, f: string, r = 0) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }, dot = (x: number, y: number, r: number, f: string) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, poly = (p: number[][], f: string) => { g.fillStyle = f; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  g.fillStyle = '#111314'; g.fillRect(0, 0, c.width, c.height); g.save();
  const clip = (k: number, f: () => void) => { g.save(); g.beginPath(); g.rect(k * 256, 0, 256, 384); g.clip(); g.translate(k * 256, 0); f(); g.restore(); };
  // A lake at evening, circles, leaves, and hills: pictures without words.
  clip(0, () => { box(0, 0, 256, 384, '#f0b878'); box(0, 120, 256, 100, '#e58a5c'); dot(170, 150, 38, '#f9e3b0'); poly([[0, 215], [60, 175], [120, 205], [190, 170], [256, 210], [256, 235], [0, 235]], '#2f4a55'); box(0, 232, 256, 152, '#3f7184'); for (let k = 0; k < 7; k++) box(150 - k * 4, 246 + k * 18, 40 + k * 8, 5, '#f4d7a4', 2); });
  clip(1, () => { box(0, 0, 256, 384, '#eeece4'); dot(96, 130, 74, '#d4503e'); g.globalAlpha = 0.85; dot(160, 190, 74, '#2c6aa8'); dot(104, 238, 60, '#e8b93c'); g.globalAlpha = 1; box(28, 330, 120, 10, '#24282a'); box(28, 350, 84, 6, '#6b7072'); });
  clip(2, () => { box(0, 0, 256, 384, '#1f5a4c'); for (let k = 0; k < 9; k++) { g.save(); g.translate(128, 330 - k * 32); for (const e of [-1, 1]) { g.save(); g.rotate(e * 0.9); g.fillStyle = k % 2 ? '#8fc08a' : '#c9dc9a'; g.beginPath(); g.ellipse(0, -50 + k * 2, 13, 44 - k * 2, 0, 0, 7); g.fill(); g.restore(); } g.restore(); } box(126, 40, 4, 310, '#dfe8c6'); });
  clip(3, () => { box(0, 0, 256, 384, '#dfe9ee'); poly([[0, 210], [70, 110], [130, 190], [190, 90], [256, 200], [256, 384], [0, 384]], '#8fa9b8'); poly([[0, 270], [90, 200], [170, 260], [256, 220], [256, 384], [0, 384]], '#4f7387'); poly([[0, 330], [120, 280], [256, 320], [256, 384], [0, 384]], '#23424f'); dot(60, 70, 20, '#f2c84b'); });
  { const [x, y, w, h] = PRINT.times; box(x, y, w, h, '#eee9c8'); box(x, y, w, 40, '#2d6a4a'); for (let k = 0; k < 3; k++) { box(x + 14, y + 52 + k * 110, 150, 9, '#3b4247'); for (let i = 0; i < 13; i++) for (let j = 0; j < 6; j++) if ((i * 7 + j * 5 + k) % 9) box(x + 14 + j * 39, y + 68 + k * 110 + i * 6.6, 22, 2.6, '#8a8c7e'); } }
  { const [x, y, w, h] = PRINT.board; box(x, y, w, h, '#15242e'); box(x, y, w, 62, '#19a7c4'); g.fillStyle = '#ffffff'; g.font = `600 27px ${FONT}`; g.textBaseline = 'middle'; g.fillText('Laituri  ·  Plattform', x + 22, y + 32); box(x + w - 58, y + 12, 30, 34, '#ffffff', 6); box(x + w - 53, y + 17, 20, 13, '#19a7c4', 2); for (let k = 0; k < 4; k++) { const v = y + 88 + k * 48, big = k ? 0.75 : 1; box(x + 22, v, 34, 22 * big, '#e9eef0', 3); box(x + 78, v, 190 - k * 22, 22 * big, '#d5dde0', 3); box(x + w - 66, v, 38, 22 * big, k ? '#d5dde0' : '#f3c84a', 3); } }
  { const [x, y] = PRINT.sign; box(x, y, 256, 256, '#1b1e20'); box(x + 22, y + 36, 212, 142, '#f2a81d', 22); g.strokeStyle = '#141617'; g.lineWidth = 6; g.beginPath(); g.roundRect(x + 32, y + 46, 192, 122, 15); g.stroke(); const k = '#141617'; box(x + 50, y + 88, 156, 50, k, 9); for (let i = 0; i < 5; i++) box(x + 60 + i * 28.5, y + 96, 22, 19, '#f2a81d', 2); for (const i of [82, 172]) dot(x + i, y + 142, 9, k); g.lineWidth = 4; g.beginPath(); g.moveTo(x + 112, y + 88); g.lineTo(x + 128, y + 70); g.lineTo(x + 144, y + 88); g.moveTo(x + 104, y + 68); g.lineTo(x + 152, y + 68); g.stroke(); box(x + 24, y + 200, 120, 12, '#d9dcdc', 2); box(x + 24, y + 222, 86, 9, '#a5abac', 2); }
  names.forEach(([one, two], i) => { const x = (i % 2) * 512, y = PLAIN.rows + Math.floor(i / 2) * 128; box(x, y, 512, 128, '#235c40'); g.fillStyle = '#f3f5f1'; g.textBaseline = 'middle'; g.font = `600 ${two ? 46 : 58}px ${FONT}`; g.fillText(one, x + 22, y + (two ? 38 : 66), 470); if (two) { g.font = `400 40px ${FONT}`; g.fillText(two, x + 22, y + 90, 470); } });
  g.restore(); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return { map, tall: c.height };
}
/** Printed faces of one platform: `aGlow` is how brightly each shines by night. */
class Prints {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; glow: number[] = [];
  constructor(private tall: number) {}
  /** A face round a point, looking along the heading `a`; `m` takes it to its place. */
  add(m: THREE.Matrix4, x: number, y: number, z: number, a: number, w: number, h: number, [u, v, du, dv]: number[], glow: number) {
    const s = Math.sin(a), c = Math.cos(a), n = new THREE.Vector3(s, 0, c).transformDirection(m), p = new THREE.Vector3();
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.set(x + (c * i * w) / 2, y + (j * h) / 2, z - (s * i * w) / 2).applyMatrix4(m); this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push((u + (du * (i + 1)) / 2) / PLAIN.w, 1 - (v + (dv * (1 - j)) / 2) / this.tall); this.glow.push(glow); }
  }
  shape() { const g = new THREE.BufferGeometry(), set = (k: string, l: number[], n: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(l, n)); set('position', this.pos, 3); set('normal', this.nor, 3); set('uv', this.uv, 2); set('aGlow', this.glow, 1); return g; }
}

export function tramStops(world: World, t: Terrain): Scene | null {
  const list = world.platforms ?? []; if (!list.length) return null;
  const group = new THREE.Group(), slab = pooled('platform', paving), steel = propMaterial(true), thin = thinMeshes(() => freshProp(true), 'props'), glass = pooled('stop glass', () => named(new THREE.MeshPhysicalMaterial({ color: '#a3bcb8', roughness: 0.04, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide }), 'glass')), bin = binShape();
  const names = [...new Map(list.map((p) => [p.n, [p.n, p.o ?? ''] as [string, string]])).values()], { map, tall } = sheet(names);
  // Both shine as the street lamps do.
  const lamp = new THREE.MeshStandardMaterial({ color: '#e9e8e2', roughness: 0.35 }); lamp.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.90, 0.72) * 7.0 * uLampOn;'); }; lamp.customProgramCacheKey = () => 'shelter lamp'; named(lamp, 'plain', { flags: FLAG.plain.night, own: [7, 0.90 * 7, 0.72 * 7] });
  const print = new THREE.MeshStandardMaterial({ map, roughness: 0.3 }); print.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * uLampOn;'); }; print.customProgramCacheKey = () => 'shelter print'; named(print, 'sign', { flags: FLAG.sign.lit });
  const seen: { x: number; z: number; o: THREE.Object3D; from: number; to: number }[] = [], y = (x: number, z: number) => t.ground(x, z), shapes = new Map<string, ReturnType<typeof shelterShape>>();
  for (const p of list) {
    const q = t.parks.find((o) => o.park.own && o.covers(p.x, p.z)); if (!q) continue;
    const show = (o: THREE.Object3D, from: number, to: number, casts = true) => { o.position.set(p.x, 0, p.z); if (o instanceof THREE.Mesh) { o.castShadow = casts; o.receiveShadow = true; } group.add(o); seen.push({ x: p.x, z: p.z, o, from, to }); };
    show(new THREE.Mesh(slabShape(p, q, (x, z) => Math.min(t.side(x, z, 0), t.street(x, z))), slab), 0, 1e9);
    const near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [], panes: THREE.BufferGeometry[] = [], lights: THREE.BufferGeometry[] = [], prints = new Prints(tall), both = island(p), side = both ? 1 : p.t[0], turn = Math.atan2(Math.cos(p.a) * side, -Math.sin(p.a) * side), name = names.findIndex(([n]) => n === p.n), plate = [(name % 2) * 512, PLAIN.rows + Math.floor(name / 2) * 128, 512, 128];
    p.s.forEach(([v, l], i) => {
      const [x, z] = onPlatform(p, v, shelterLine(p)), k = `${l} ${both}`, s = shapes.get(k) ?? shelterShape(l, both); shapes.set(k, s);
      const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x - p.x, y(x, z), z - p.z); for (const [to, g] of [[near, s.near], [far, s.far], [panes, s.glass], [lights, s.light]] as const) to.push(g.clone().applyMatrix4(m));
      s.posters.forEach((b, j) => { const c = s.at[b] + s.b / 2; for (const e of [1, -1]) prints.add(m, c, 1.27, s.back + e * 0.084, e > 0 ? 0 : Math.PI, 1.18, 1.77, PRINT.poster(i * 2 + j + (e > 0 ? 0 : 1) + name), 0.9); });
      for (const e of both ? [1, -1] : [1]) { prints.add(m, s.at[s.times] + s.b / 2, 1.52, s.back + e * 0.0725, e > 0 ? 0 : Math.PI, 0.64, 0.96, PRINT.times, 0.5); prints.add(m, s.at[s.at.length - 2], 2.38, s.back + e * 0.0565, e > 0 ? 0 : Math.PI, 0.84, 0.21, plate, 0.35); }
      for (const e of [1, -1]) { prints.add(m, s.x + e * 0.047, TALL + 0.62, s.mid, (e * Math.PI) / 2, 0.72, 0.72, PRINT.sign, 0.35); prints.add(m, s.x + 0.75 + e * 0.052, TALL - 0.29, s.mid, (e * Math.PI) / 2, 0.78, 0.40, PRINT.board, 0.8); }
      const [bx, bz] = onPlatform(p, v + l / 2 + BIN, both ? 0 : shelterLine(p) - side * 0.35); near.push(bin.clone().rotateY(turn).translate(bx - p.x, y(bx, bz), bz - p.z));
    });
    if (near.length) { show(new THREE.Mesh(join(near), steel), 0, NEAR); show(new THREE.Mesh(join(far), steel), NEAR, FAR); show(new THREE.Mesh(join(lights), lamp), 0, FAR, false); show(new THREE.Mesh(prints.shape(), print), 0, 400, false); show(new THREE.Mesh(join(panes), glass), 0, 300, false); }
    const rail = railing(p, y); if (rail) show(thin(rail), 0, 420);
  }
  return { group, update(x, z) { for (const s of seen) { const d = Math.hypot(s.x - x, s.z - z); s.o.visible = d >= s.from && d < s.to; } } };
}
