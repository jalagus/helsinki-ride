// The sports ground in the middle of Lehtisaari and what lies round it: artificial turf with its lines, nets, goals and lights, the gym and the playground on rubber, and the
// playground at Hiidenkiuas. Places are read from the city's aerial photo of 2026; ground and hedges are in tools/map/lehtisaari.py.
import { LAYER, named } from '../../draw/kinds';
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { goal, type Thing } from '../kasinonranta';
import { Plan } from '../kit';
import { KINDS } from '../playground';
import { CHROME, disc, dress, join, NOISE_GLSL, painted, plastic, rod, RUBBER, soft, type Stuff, turned, wood, ZINC } from '../propKit';
import { grow, type P2 } from '../shapes';
import type { Terrain } from '../terrain';

/** The ground: u along its north side from the west, v to the south. */
export const FIELD = new Plan([-164.5, -38.8], [-108.2, -47]);
export const LONG = 57.2, WIDE = 34.5;
const EAST = Math.atan2(FIELD.ux, FIELD.uz);
/** Lines as [u, v, u, v], after the photo: the whole ground, and across it the halfway line and one before each goal. */
const LINES = [[3.8, 2.2, 53.8, 2.2], [3.8, 32.2, 53.8, 32.2], [3.8, 2.2, 3.8, 32.2], [53.8, 2.2, 53.8, 32.2], [28.8, 2.2, 28.8, 32.2], [14.8, 2.2, 14.8, 32.2], [42.8, 2.2, 42.8, 32.2]];
/** Ways in through the nets, as [side, metres from its start, width]: 0 north, 1 east, 2 south, 3 west. */
const GATES = [[0, 47, 3], [2, 9.5, 3]];
const MASTS: [number, number][] = [[18, 36.2], [39, 36.2]];

/** What stops people round the ground, with the gates left open. */
export function nets(): { a: P2; b: P2; h: number }[] {
  const e = 0.35, c: P2[] = [[-e, -e], [LONG + e, -e], [LONG + e, WIDE + e], [-e, WIDE + e]], out: { a: P2; b: P2; h: number }[] = [];
  c.forEach(([u0, v0], i) => {
    const [u1, v1] = c[(i + 1) % 4], l = Math.hypot(u1 - u0, v1 - v0), at = (d: number): P2 => FIELD.p(u0 + ((u1 - u0) * d) / l, v0 + ((v1 - v0) * d) / l);
    // High behind the goals and round the corners, low along the sides.
    const cuts = i % 2 ? [[0, l, 5]] : [[0, 9, 5], [9, l - 9, 1.2], [l - 9, l, 5]], gate = GATES.find((g) => g[0] === i);
    for (const [d0, d1, h] of cuts) {
      const parts = gate && gate[1] < d1 && gate[1] + gate[2] > d0 ? [[d0, Math.max(d0, gate[1])], [Math.min(d1, gate[1] + gate[2]), d1]] : [[d0, d1]];
      for (const [p, q] of parts) if (q - p > 0.1) out.push({ a: at(p), b: at(q), h });
    }
  });
  return out;
}

/** Rubber in colours of its own: the gym green, the playground blue-green, and red under the ropes. The map has it all as one kind. */
const MATS: [P2[], string][] = [[[[-105.2, -47.9], [-91.6, -50], [-89.6, -38.4], [-103.8, -36.2]], '#5c8a5c'], [[[-104.2, -33.6], [-85.2, -36.2], [-86.8, -31.5], [-88.6, -29.2], [-90.6, -27.2], [-91.8, -24.6], [-92.4, -21.4], [-101.9, -20.3]], '#74938a']];
/** Bumps for a mat that lies level, from its height at a point: `h` is an expression in `q`. Goes in after the normal has been read. */
const bumps = (at: string, h: string, step: string) => `#include <normal_fragment_maps>
  { vec2 q = ${at}; float e = ${step}, h0 = ${h}; q = ${at} + vec2(e, 0.0); float h1 = ${h}; q = ${at} + vec2(0.0, e); float h2 = ${h}; normal = normalize(normal + mat3(viewMatrix) * vec3(h0 - h1, 0.0, h0 - h2) / e * smoothstep(3.0 * e, 0.6 * e, length(fwidth(${at})))); }`;
function rubber(outline: P2[], colour: string, t: Terrain): THREE.Mesh {
  // A little wider than the ground beneath, which has the red of any other rubber.
  const ring = grow(outline, 0.16);
  const pos: number[] = [], put = (a: P2, b: P2, c: P2): void => {
    const l = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1])), k = l.indexOf(Math.max(...l));
    if (l[k] > 1.6) { const v = [a, b, c], p = v[k], q = v[(k + 1) % 3], o = v[(k + 2) % 3], m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; put(p, m, o); put(m, q, o); return; }
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0; for (const [x, z] of up ? [a, b, c] : [a, c, b]) pos.push(x, t.ground(x, z) + 0.035, z);
  };
  const v = ring.map(([x, z]) => new THREE.Vector2(x, z)); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) put(ring[a], ring[b], ring[c]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vMat;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
      { // Grains of rubber in three shades, pressed darker where people tread, with sand blown over it and joints between the lengths it was laid in.
        float px = length(fwidth(vMat)), close = smoothstep(0.014, 0.003, px), mid = smoothstep(0.09, 0.02, px), grain = cloud(vec3(vMat * 150.0, 2.0)), fleck = cloud(vec3(vMat * 95.0, 8.0)), patchy = cloud(vec3(vMat * 0.55, 5.0)), stain = cloud(vec3(vMat * 3.1, 9.0)), blot = mix(0.5, cloud(vec3(vMat * 17.0, 4.0)), mid);
        vec3 c = diffuseColor.rgb; c *= mix(1.0, 0.62 + 0.76 * grain, close); c = mix(c, vec3(0.055, 0.06, 0.055), close * 0.6 * smoothstep(0.66, 0.74, fleck)); c = mix(c, vec3(0.50, 0.49, 0.44), close * 0.45 * smoothstep(0.30, 0.24, fleck));
        c *= 0.80 + 0.26 * patchy + 0.20 * blot; c = mix(c, vec3(0.33, 0.30, 0.24), 0.42 * smoothstep(0.55, 0.85, stain) * smoothstep(0.35, 0.7, patchy));
        float joint = abs(fract(vMat.x / 3.7 + vMat.y * 0.036) - 0.5) * 3.7; c *= 1.0 - 0.35 * smoothstep(1.838 - px, 1.846, joint) * smoothstep(0.03, 0.006, px); diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', bumps('vMat', '0.0016 * cloud(vec3(q * 150.0, 2.0))', '0.003'));
  };
  m.customProgramCacheKey = () => 'mat'; named(m, 'mat', { layer: LAYER.mat.rubber });
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o;
}

export function sportsGround({ terrain: t }: Site): Scene {
  const group = new THREE.Group(), pos: number[] = [], own: number[] = [];
  const v = (out: number[], u: number, w: number, up: number) => { const [x, z] = FIELD.p(u, w); out.push(x, t.ground(x, z) + up, z); };
  // The mat follows the ground; it ends in a straight cut edge.
  const N = 29, M = 18, U = (i: number) => -0.4 + ((LONG + 0.8) * i) / N, V = (j: number) => -0.4 + ((WIDE + 0.8) * j) / M, quad = (out: number[], c: [number, number][], up: number) => { for (const k of [0, 2, 1, 0, 3, 2]) { v(out, ...c[k], up); if (out === pos) own.push(...c[k]); } };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) quad(pos, [[U(i), V(j)], [U(i + 1), V(j)], [U(i + 1), V(j + 1)], [U(i), V(j + 1)]], 0.045);
  const turf = new THREE.BufferGeometry(); turf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); turf.setAttribute('uv', new THREE.Float32BufferAttribute(own, 2)); turf.computeVertexNormals();
  const marks = LINES.flatMap((l) => `vec4(${l.map((q) => q.toFixed(2)).join(', ')})`);
  const green = new THREE.MeshStandardMaterial({ color: '#5e8058', roughness: 0.93, envMapIntensity: 0.6 });
  green.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlay = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vPlay;\n${NOISE_GLSL}
      float band(vec4 l, vec2 p) { vec2 d = l.zw - l.xy; float k = clamp(dot(p - l.xy, d) / dot(d, d), 0.0, 1.0), e = length(p - l.xy - d * k), w = max(length(fwidth(p)) * 0.7, 0.004); return 1.0 - smoothstep(0.05 - w, 0.05 + w, e); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { // Pile brushed one way and the other, black grains between the blades, and lines woven in.
          vec2 p = vPlay; float px = length(fwidth(p)), close = smoothstep(0.02, 0.003, px), mid = smoothstep(0.10, 0.02, px), wide = cloud(vec3(p * 0.35, 1.0)), tuft = mix(0.5, cloud(vec3(p.x * 95.0, p.y * 210.0, 3.0)), close), grain = mix(0.5, cloud(vec3(p * 160.0, 7.0)), close);
          float clump = mix(0.5, cloud(vec3(p.x * 26.0, p.y * 38.0, 6.0)), mid), streak = cloud(vec3(p.x * 0.9, p.y * 6.5, 11.0)), foot = max(exp(-dot(p - vec2(7.0, 17.2), p - vec2(7.0, 17.2)) / 14.0), exp(-dot(p - vec2(50.6, 17.2), p - vec2(50.6, 17.2)) / 14.0));
          float lane = smoothstep(-0.02, 0.02, sin(p.x * 1.571)); vec3 c = diffuseColor.rgb * (0.70 + 0.30 * wide + 1.1 * (tuft - 0.5) + 0.75 * (clump - 0.5) + 0.26 * streak + 0.09 * lane); c = mix(c, c.g * vec3(1.05, 1.02, 0.62), 0.35 * smoothstep(0.45, 0.8, streak)); c = mix(c, vec3(0.05, 0.055, 0.045), (0.30 + 0.35 * foot) * smoothstep(0.42, 0.85, 0.6 * grain + 0.4 * clump)); c *= 1.0 - 0.22 * foot;
          float seam = smoothstep(0.012 + px, 0.0, abs(fract(p.x / 4.0) - 0.5) * 4.0 - 1.985); float ink = 0.0;
          ${marks.map((l) => `ink = max(ink, band(${l}, p));`).join(' ')}
          { float e = abs(length(p - vec2(28.8, 17.2)) - 5.5), w = max(px * 0.7, 0.004); ink = max(ink, 1.0 - smoothstep(0.05 - w, 0.05 + w, e)); }
          diffuseColor.rgb = mix(c, vec3(0.74, 0.76, 0.70) * (0.86 + 0.2 * tuft), ink * (0.86 - 0.25 * smoothstep(0.6, 0.9, wide)));
        }`)
      .replace('#include <normal_fragment_maps>', bumps('vPlay', '0.005 * cloud(vec3(q.x * 26.0, q.y * 38.0, 6.0)) + 0.0022 * cloud(vec3(q.x * 95.0, q.y * 210.0, 3.0))', '0.004'))
      // Both masts light the pitch itself: through the lamp map alone, light this strong would draw a bank of fog.
      .replace('#include <lights_fragment_end>', `{ float e = 0.0; ${MASTS.map(([u, v]) => `{ vec3 l = vec3(vec2(${u.toFixed(1)}, ${v.toFixed(1)}) - vPlay, ${MAST.toFixed(1)}); float d = length(l); e += ${MAST.toFixed(1)} / (d * d * d) * smoothstep(-2.0, 6.0, l.y); }`).join(' ')}
        vec3 lampC = material.diffuseColor * vec3(1.0, 0.90, 0.74) * e * 95.0 * uLampOn; reflectedLight.directDiffuse += lampC; notSun += lampC; }\n#include <lights_fragment_end>`);
  };
  green.customProgramCacheKey = () => 'turf'; named(green, 'mat', { layer: LAYER.mat.pitch, own: [MAST, 95, ...MASTS.flat(), ...LINES.flat()] });
  const mat = new THREE.Mesh(turf, green); mat.receiveShadow = true; group.add(mat);
  for (const [ring, colour] of MATS) group.add(rubber(ring, colour, t));
  // Nets of welded wire: a picture of the wires, which thins out with distance instead of flickering.
  const wire: number[] = [], along: number[] = [];
  for (const { a, b, h } of nets()) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.5));
    for (let k = 0; k < n; k++) { const p = [k / n, (k + 1) / n].map((d) => { const x = a[0] + (b[0] - a[0]) * d, z = a[1] + (b[1] - a[1]) * d; return [x, t.ground(x, z) + 0.05, z]; }), c = [[p[0], 0, 0], [p[1], 1, 0], [p[1], 1, 1], [p[0], 0, 1]] as [number[], number, number][]; for (const q of [0, 1, 2, 0, 2, 3]) { const [w, e, up] = c[q]; wire.push(w[0], w[1] + up * (h - 0.05), w[2]); along.push(((k + e) * l) / n, up * h); } }
  }
  const mesh = new THREE.BufferGeometry(); mesh.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); mesh.setAttribute('uv', new THREE.Float32BufferAttribute(along, 2)); mesh.computeVertexNormals();
  const thin = new THREE.MeshStandardMaterial({ color: '#23372c', roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  thin.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWire;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWire = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWire;').replace('#include <alphatest_fragment>', `{ vec2 cell = vWire / vec2(0.05, 0.20), px = fwidth(cell), d = abs(fract(cell) - 0.5), w = vec2(0.05, 0.016); vec2 on = (vec2(0.5) - d); vec2 cover = clamp((w + px * 0.5 - on) / px, 0.0, 1.0); cover = mix(cover, w * 2.0, smoothstep(0.35, 0.9, px)); diffuseColor.a = 1.0 - (1.0 - cover.x) * (1.0 - cover.y); if (diffuseColor.a < 0.015) discard; }`);
  };
  thin.customProgramCacheKey = () => 'net'; named(thin, 'wire', { layer: LAYER.wire.net, own: [0.05, 0.20, 0.05, 0.016] });
  group.add(new THREE.Mesh(mesh, thin));
  return { group, small: false };
}

const GREEN = painted('#2c4636', 0.45), GREY = painted('#8d9396', 0.4), RED = plastic('#b4685a', 0.85), ROPE: Stuff = ['#a5332b', 0.9, 0, 7], SEAT = wood('#9c7a52', 1), YELLOWISH = painted('#a8752c', 0.6), LIGHT: Stuff = ['#e9ecea', 0.25, 0.1, 0];
/** Posts and rails of the nets, one length of 2.5 m; the last post is drawn on its own. */
const frame = (h: number) => join([rod([[0, -0.4, 0], [0, h + 0.05, 0]], h > 3 ? 0.042 : 0.03, GREEN, 10), ...[0.08, ...(h > 3 ? [2.5] : []), h].map((y) => rod([[0, y, 0], [0, y, 2.5]], 0.02, GREEN, 6))]);
const postOnly = (h: number) => rod([[0, -0.4, 0], [0, h + 0.05, 0]], h > 3 ? 0.042 : 0.03, GREEN, 10);
/** A mast with two floodlights that look down the ground (+z). */
const MAST = 13.5;
const mast = () => join([turned([[0.17, -0.4], [0.17, 0], [0.13, 0.3], [0.07, MAST], [0.001, MAST + 0.02]], ZINC, 0, 0, 16), soft(0.42, 0.12, 0.42, 0, 0.02, 0, ['#8f8c85', 0.9, 0, 0]), soft(0.11, 0.5, 0.05, 0, 1.0, 0.15, GREY), rod([[-0.8, MAST - 0.1, 0.05], [0.8, MAST - 0.1, 0.05]], 0.035, ZINC, 8),
  ...[-0.55, 0.55].flatMap((x) => [soft(0.62, 0.16, 0.42, 0, 0, 0, painted('#3b4043', 0.4)).rotateX(0.42).translate(x, MAST + 0.05, 0.2), soft(0.56, 0.02, 0.36, 0, -0.085, 0, LIGHT, 0.004).rotateX(0.42).translate(x, MAST + 0.05, 0.2)])]);
/** A thick ring of rubber to sit in or roll over, standing half sunk (`up`) or lying. */
const ring = (r: number, thick: number, up: boolean, c = RED) => { const g = new THREE.TorusGeometry(r, thick, 14, 30); if (!up) g.rotateX(Math.PI / 2); return dress(g.translate(0, up ? r * 0.72 : thick * 0.8, 0), c); };
/** Ropes round a mast of steel, 4.6 m high, stretched to anchors: a net in every side and level rings. */
function pyramid(): THREE.BufferGeometry {
  const H = 4.6, R = 3.1, n = 6, parts = [rod([[0, 0, 0], [0, H, 0]], 0.075, GREY, 14), turned([[0.001, H + 0.18], [0.11, H + 0.10], [0.13, H - 0.05], [0.001, H - 0.12]], RED)], at = (k: number, h: number): number[] => { const a = (k / n) * Math.PI * 2, r = R * (1 - h) + 0.05; return [Math.cos(a) * r, H * h, Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) {
    parts.push(rod([at(k, 0), at(k, 0.5), at(k, 0.985)], 0.013, ROPE, 6), disc(0.16, 0.12, at(k, 0)[0], 0.03, at(k, 0)[2], 'y', GREY, 14));
    for (let j = 1; j < 10; j++) { const h = j / 11, p = at(k, h), q = at(k + 1, h); parts.push(rod([p, [(p[0] + q[0]) / 2, p[1] - 0.03, (p[2] + q[2]) / 2], q], 0.009, ROPE, 5)); if (j < 8) for (const e of [0.33, 0.67]) { const a = p.map((c, i) => c + (q[i] - c) * e), up = at(k, h + 1 / 11), vq = at(k + 1, h + 1 / 11), b = up.map((c, i) => c + (vq[i] - c) * e); parts.push(rod([a, b], 0.008, ROPE, 5)); } }
    for (const h of [0.3, 0.55]) parts.push(rod([[0, H * h + 0.25, 0], at(k, h)], 0.009, ROPE, 5));
  }
  return join(parts);
}
/** A dish that turns, with a ring to hold. */
const carousel = () => join([disc(1.05, 0.05, 0, 0.32, 0, 'y', ['#55585a', 0.6, 0.4, 0], 32), rod(circle(1.0, 0.95), 0.022, CHROME, 8), dress(new THREE.TorusGeometry(1.03, 0.045, 10, 36).rotateX(Math.PI / 2).translate(0, 0.33, 0), GREY), turned([[0.13, 0.3], [0.13, 0]], GREY), ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return rod([[Math.cos(a) * 1.0, 0.33, Math.sin(a) * 1.0], [Math.cos(a) * 1.0, 0.95, Math.sin(a) * 1.0]], 0.018, CHROME, 8); })]);
const circle = (r: number, y: number) => Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
/** Round posts of robinia to step on, of different heights. */
const stumps = () => join([0.35, 0.5, 0.28, 0.6, 0.42].map((h, k) => dress(new THREE.CylinderGeometry(0.15, 0.16, h + 0.4, 14).translate(Math.sin(k * 2.1) * 0.22, h / 2 - 0.2, -1.6 + k * 0.8), wood('#a3835c', 2))));
/** Wall bars and pull-up bars after the photo: three bays of steel in a row. */
function gym(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], P = painted('#3d4448', 0.45), xs = [-3.0, -1.2, 0.6, 3.0];
  for (const x of xs) for (const z of [-0.9, 0.9]) parts.push(soft(0.10, 2.75, 0.10, x, 1.22, z, P, 0.015));
  for (const z of [-0.9, 0.9]) parts.push(rod([[-3, 2.5, z], [3, 2.5, z]], 0.024, CHROME, 10));
  for (let k = 0; k <= 7; k++) parts.push(rod([[0.8 + k * 0.29, 2.5, -0.9], [0.8 + k * 0.29, 2.5, 0.9]], 0.017, CHROME, 8)); for (let y = 0.35; y < 2.4; y += 0.24) parts.push(rod([[-3, y, -0.9], [-3, y, 0.9]], 0.017, CHROME, 8));
  for (const z of [-0.28, 0.28]) parts.push(rod([[-1.2, 1.3, z], [0.6, 1.3, z]], 0.022, CHROME, 10)); for (const x of [-1.2, 0.6]) parts.push(rod([[x, 1.3, -0.9], [x, 1.3, 0.9]], 0.022, P, 8)); parts.push(rod([[-1.2, 2.05, 0.9], [0.6, 2.05, 0.9]], 0.02, CHROME, 8));
  return join(parts);
}
const dips = () => join([...[-0.3, 0.3].flatMap((x) => [rod([[x, 0, -0.9], [x, 1.25, -0.85], [x, 1.25, 0.85], [x, 0, 0.9]], 0.024, CHROME, 10)]), ...[-1.4, 1.4].map((z) => rod([[-0.7, 0, z], [-0.7, 0.55 + z * 0.12, z], [0.7, 0.55 + z * 0.12, z], [0.7, 0, z]], 0.024, CHROME, 10))]);
const bench = () => join([...[-0.13, 0.02, 0.17].map((z) => soft(1.8, 0.04, 0.13, 0, 0.46, z, SEAT)), ...[-0.65, 0.65].map((x) => soft(0.07, 0.46, 0.38, x, 0.22, 0.02, GREY)), ...[0.66, 0.82].map((y) => soft(1.8, 0.12, 0.035, 0, y, -0.24, SEAT)), ...[-0.65, 0.65].map((x) => soft(0.05, 0.5, 0.05, x, 0.68, -0.21, GREY))]);
/** A swing for one big basket. */
const basket = () => join([rod([[-1.9, 2.4, 0], [1.9, 2.4, 0]], 0.055, GREY, 12), ...[-1.8, 1.8].flatMap((x) => [-1, 1].map((z) => rod([[x * 1.06, 0, z], [x, 2.42, 0]], 0.05, wood('#97805f', 2), 12))), dress(new THREE.TorusGeometry(0.6, 0.055, 12, 30).rotateX(Math.PI / 2).translate(0, 0.55, 0), RUBBER), ...Array.from({ length: 7 }, (_, k) => { const x = -0.45 + k * 0.15, l = Math.sqrt(0.36 - x * x); return rod([[x, 0.53, -l], [x, 0.46, 0], [x, 0.53, l]], 0.01, ROPE, 5); }), ...Array.from({ length: 7 }, (_, k) => { const z = -0.45 + k * 0.15, l = Math.sqrt(0.36 - z * z); return rod([[-l, 0.53, z], [0, 0.46, z], [l, 0.53, z]], 0.01, ROPE, 5); }), ...[-1, 1].flatMap((s) => [-1, 1].map((e) => rod([[s * 0.42, 0.57, e * 0.42], [s * 0.7, 2.38, 0]], 0.009, CHROME, 5)))]);
/** A square frame of timber with sand in it, 5 m wide, with a deck to bake on. Its boards reach far down: over 5 m the ground falls more than one thinks. */
const sandbox = () => join([...[-1, 1].flatMap((s) => [soft(5, 0.9, 0.16, 0, -0.16, s * 2.42, wood('#8f7450', 1)), soft(0.16, 0.9, 5, s * 2.42, -0.16, 0, wood('#8f7450', 3)), soft(5.1, 0.05, 0.34, 0, 0.31, s * 2.42, wood('#a58a60', 1))]), soft(1.1, 0.05, 1.1, 1.75, 0.31, -1.75, wood('#a58a60', 1)), soft(0.7, 0.5, 0.7, -0.6, 0.35, 0.4, wood('#a07d52', 1)), soft(4.8, 0.1, 4.8, 0, 0.08, 0, ['#c8b48c', 0.98, 0, 0], 0.02)]);
/** A pale sail on three posts, for shade. */
function sail(): THREE.BufferGeometry {
  const c = [[0, 3.0, -2.2], [2.0, 2.4, 1.3], [-2.0, 2.6, 1.3]], g = new THREE.BufferGeometry(), pos: number[] = [], N = 8, at = (i: number, j: number) => { const a = i / N, b = j / N, k = 1 - a - b, dip = 1.6 * a * b * k * 3; return [0, 1, 2].map((d) => (c[0][d] * k + c[1][d] * a + c[2][d] * b) * (d === 1 ? 1 : 1 - 0.55 * Math.min(a * b + b * k + a * k, 0.33)) - (d === 1 ? dip : 0)); };
  for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) { pos.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1)); if (j < N - i - 1) pos.push(...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1)); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return join([dress(g, ['#e4e0d2', 0.85, 0, 7]), ...c.map(([x, y, z]) => rod([[x * 1.12, -0.3, z * 1.12], [x * 1.05, y + 0.12, z * 1.05]], 0.05, GREY, 12))]);
}

/** An open skip for rubble. */
const skip = () => join([...[-1, 1].flatMap((s) => [soft(3.4, 1.15, 0.06, 0, 0.72, s * 0.85, YELLOWISH), soft(0.06, 0.8, 1.7, 0, 0, 0, YELLOWISH).rotateZ(-s * 0.62).translate(s * 1.92, 0.86, 0), ...[-1, 0, 1].map((k) => soft(0.09, 1.1, 0.05, k * 1.25, 0.72, s * 0.90, YELLOWISH)), rod([[-1.9, 1.3, s * 0.86], [1.9, 1.3, s * 0.86]], 0.035, YELLOWISH, 8)]), soft(3.3, 0.06, 1.7, 0, 0.18, 0, YELLOWISH), soft(3.4, 0.5, 1.6, 0, 0.7, 0, ['#8a8378', 0.95, 0, 0], 0.2)]);
const turned_ = (list: number[][], solid: number[][]) => list.flatMap(([x, z, a]) => solid.map(([u, v, r]) => [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v, r]));
const thing = (geometry: THREE.BufferGeometry, spots: number[][], solid: number[][] = [], range = 240, lines: number[][] = []): Thing => ({ geometry, spots, solid: turned_(spots, solid), lines, range });

export function kenttaThings(): Thing[] {
  const f = (u: number, v: number, a = 0) => [...FIELD.p(u, v), a], high: number[][] = [], low: number[][] = [], tall: number[][] = [], short: number[][] = [], lines: number[][] = [];
  for (const { a, b, h } of nets()) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.5)), turn = Math.atan2(b[0] - a[0], b[1] - a[1]); lines.push([...a, ...b]);
    // Lengths that are not quite 2.5 m overlap a little at the posts.
    for (let k = 0; k < n; k++) { const d = Math.min((l * k) / n, l - 2.5); (h > 3 ? high : low).push([a[0] + Math.sin(turn) * Math.max(0, d), a[1] + Math.cos(turn) * Math.max(0, d), turn]); } (h > 3 ? tall : short).push([...b, turn]);
  }
  const mid = (u: number, v: number) => FIELD.p(u, v), box = (u: number, s: number): number[][] => [[...mid(u, 14.8), ...mid(u, 19.8)], [...mid(u, 14.8), ...mid(u - s * 1.2, 14.8)], [...mid(u, 19.8), ...mid(u - s * 1.2, 19.8)]];
  const P = (k: number, spots: number[][]) => thing(KINDS[k].make(), spots, KINDS[k].solid);
  return [
    thing(frame(5), high, [], 420, lines), thing(frame(1.2), low), thing(postOnly(5), tall, [], 420), thing(postOnly(1.2), short),
    thing(mast(), MASTS.map(([u, v]) => f(u, v, EAST + Math.PI / 2)), [[0, 0, 0.2]], 900),
    thing(goal(5 / 3, 1), [f(14.6, 17.3, EAST), f(43, 17.3, EAST + Math.PI)], [], 320, [...box(14.6, 1), ...box(43, -1)]),
    thing(bench(), [f(20, 35.6, EAST + Math.PI / 2), f(36, 35.6, EAST + Math.PI / 2), [-103.6, -45.5, EAST], [-88.2, -14.2, EAST - Math.PI / 2], [-80, -13.4, EAST - Math.PI / 2 + Math.PI], [-476.5, 155.8, -1.2], [-499.2, 170.4, 1.2], [-489, 176.5, -2.2]], [[-0.7, 0, 0.3], [0, 0, 0.3], [0.7, 0, 0.3]]),
    // Rings to sit on by the west end, and on the rubber, the lawn and the sand of the playground.
    thing(ring(0.62, 0.2, true), [[-166.4, -26, EAST], [-166.2, -22, EAST], [-97, -23.5, 0.4], [-87, -20, 1.0], [-90, -16.5, 0.2], [-89.8, -12.8, 1.7]], [[0, 0, 0.6]]),
    thing(pyramid(), [[-99, -31.4, 0.3]], [[0, 0, 2.7]], 320), thing(carousel(), [[-90.8, -31.7, 0]], [[0, 0, 1.05]]), thing(stumps(), [[-94.6, -17.6, 0.1], [-93.2, -26.2, 0.9]], [[0, 0, 0.5]]),
    thing(gym(), [[-97.2, -45.2, EAST - Math.PI / 2]], [-3, -1.2, 0.6, 3].flatMap((x) => [[x, -0.9, 0.09], [x, 0.9, 0.09]]), 300), thing(dips(), [[-97, -40.4, EAST]], [[-0.3, 0, 0.3], [0.3, 0, 0.3]]),
    // Hiidenkiuas: ropes on red rubber, sand with swings at both ends, a sail over the seat by the sandpit.
    thing(pyramid(), [[-494, 168.5, 0.8]], [[0, 0, 2.7]], 320), thing(basket(), [[-496.8, 178.2, 0.55]], [[-1.85, -0.9, 0.09], [-1.85, 0.9, 0.09], [1.85, -0.9, 0.09], [1.85, 0.9, 0.09]]),
    P(0, [[-473.2, 138.6, 2.55]]), P(2, [[-466, 139.4, 0.7], [-468.3, 141.6, 2.0], [-499.6, 180.6, 1.2]]), P(1, [[-478.4, 143.2, 2.4]]), P(5, [[-490, 174.8, 2.5]]), P(3, [[-471.4, 145.6, 0.9]]),
    thing(sandbox(), [[-484.5, 153.5, 0.78]], [[1.75, -1.75, 0.3]]), thing(sail(), [[-487.6, 160.6, 0.5]], [[0, -2.3, 0.1], [2.1, 1.4, 0.1], [-2.1, 1.4, 0.1]]),
    thing(skip(), [[-331, -7, 0.2]], [[-1.2, 0, 0.9], [0, 0, 0.9], [1.2, 0, 0.9]]),
    // The yard of the day nursery beside the chapel, and the one behind the white house.
    P(6, [[-219.6, -9.4, 0.4]]), P(2, [[-223.5, -10.6, 0.6], [-240, -49.4, 0.2], [-241.4, -49.6, 1.2]]), P(0, [[-233.6, -50.2, -0.14]]), P(3, [[-237.2, -51, 1.4]]),
  ].map((k) => ({ ...k, spots: k.spots.map((s) => [...s]) }));
}
/** Light of the masts on what stands on the ground; the turf has its own (`sportsGround`). In the air a stronger lamp would draw a bank of fog as high as itself. */
export const kenttaGlow = (t: Terrain): [number, number, number, number, number][] => MASTS.flatMap(([u, v]) => [0.2, 0.5, 0.8].map((k): [number, number, number, number, number] => { const [x, z] = FIELD.p(u, v * (1 - k)); return [x, z, t.ground(x, z) + 5, 5, 0.06]; }));
