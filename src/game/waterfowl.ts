// Birds of the shore: mallards in most sheltered corners, now and then goldeneyes further out, barnacle geese on a few
// lawns, and mute swans at a handful of bays, where they are always the same ones. Only those near the viewer exist.
import { named } from '../draw/kinds';
import { likewise, share } from '../world/shared';
import { slim } from '../world/slim';
import { begin, type Later, type Parts } from '../world/parts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { partsMaterial } from '../world/cars';
import type { World } from '../world/data';
import type { Obstacles } from '../world/obstacles';
import type { Loop } from '../world/sailing';
import { WATER } from '../world/surfaces';
import type { Terrain } from '../world/terrain';
import { sea } from '../world/waves';
import { ball, type Field, melt, rod, sculpt, type Vec } from './sculpt';

type Look = 'drake' | 'duck' | 'swan' | 'goose' | 'goldeneye';
export type Fowl = 'mallard' | 'swan' | 'goose' | 'goldeneye';
/** Where a family or flock lives; `rest` is dry ground close by. */
export interface Home { kind: Fowl; x: number; z: number; count: number; seed: number }
/** A bird on the water, for the ripples it makes: place, velocity, size compared with a mallard, and how much it stirs up. */
export type Swimmer = [number, number, number, number, number, number];
export const SWIMMERS = 14;
const LAWN = 6, MEADOW = 7, SAND = 10, ROCK = 9;
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const chance = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

// ---- what they look like ----------------------------------------------------------
/** How a kind is built. Forward is +z and the water lies at y 0. `neck` and `head` are the joints they bend at. */
interface Build { f: Field; lo: Vec; hi: Vec; cell: [number, number]; neck: Vec; head: Vec; /** Share of the neck's and the head's movement that a point follows. */ bend: (x: number, y: number, z: number) => [number, number]; eye: Vec; span: number; chord: number; leg: number }
const mirror = (d: (x: number) => number, x: number) => d(Math.abs(x));
const DUCK: Build = {
  f: (x, y, z) => {
    let d = melt(ball(x, y, z, [0, 0.040, -0.035], [0.100, 0.086, 0.172]), ball(x, y, z, [0, 0.040, 0.088], [0.082, 0.078, 0.084]), 0.07);
    d = melt(d, ball(x, y, z, [0, 0.090, -0.205], [0.048, 0.017, 0.082]), 0.05);
    d = melt(d, mirror((u) => ball(u, y, z, [0.060, 0.078, -0.065], [0.044, 0.044, 0.142]), x), 0.018); // folded wings
    d = melt(d, mirror((u) => rod(u, y, z, [0.040, 0.098, -0.150], [0.012, 0.106, -0.245], 0.014, 0.005), x), 0.014);
    d = melt(d, rod(x, y, z, [0, 0.070, 0.125], [0, 0.180, 0.158], 0.043, 0.029), 0.05);
    d = melt(d, ball(x, y, z, [0, 0.203, 0.176], [0.0315, 0.0345, 0.046]), 0.022);
    return melt(d, melt(ball(x, y, z, [0, 0.194, 0.232], [0.0165, 0.0085, 0.040]), ball(x, y, z, [0, 0.202, 0.212], [0.013, 0.013, 0.020]), 0.010), 0.010);
  }, lo: [-0.12, -0.05, -0.32], hi: [0.12, 0.26, 0.29], cell: [0.0085, 0.019], neck: [0, 0.085, 0.120], head: [0, 0.178, 0.150], eye: [0.0275, 0.212, 0.190], span: 0.43, chord: 0.12, leg: 0.075,
  bend: (_x, y, z) => { const n = ease(0.095, 0.175, y) * ease(0.055, 0.105, z); return [n, n * ease(0.165, 0.190, y)]; },
};
const GOOSE: Build = {
  f: (x, y, z) => {
    let d = melt(ball(x, y, z, [0, 0.055, -0.04], [0.112, 0.104, 0.235]), ball(x, y, z, [0, 0.055, 0.13], [0.094, 0.098, 0.115]), 0.08);
    d = melt(d, ball(x, y, z, [0, 0.092, -0.275], [0.050, 0.020, 0.085]), 0.06);
    d = melt(d, mirror((u) => ball(u, y, z, [0.068, 0.092, -0.08], [0.048, 0.055, 0.195]), x), 0.02);
    d = melt(d, mirror((u) => rod(u, y, z, [0.045, 0.125, -0.19], [0.012, 0.128, -0.325], 0.018, 0.006), x), 0.018);
    d = melt(d, rod(x, y, z, [0, 0.11, 0.175], [0, 0.235, 0.215], 0.050, 0.033), 0.05); d = melt(d, rod(x, y, z, [0, 0.235, 0.215], [0, 0.33, 0.225], 0.033, 0.030), 0.03);
    d = melt(d, ball(x, y, z, [0, 0.352, 0.243], [0.031, 0.034, 0.046]), 0.02); return melt(d, ball(x, y, z, [0, 0.344, 0.290], [0.0125, 0.0135, 0.024]), 0.014);
  }, lo: [-0.14, -0.08, -0.38], hi: [0.14, 0.41, 0.34], cell: [0.0115, 0.025], neck: [0, 0.12, 0.17], head: [0, 0.325, 0.218], eye: [0.0275, 0.360, 0.262], span: 0.66, chord: 0.17, leg: 0.125,
  bend: (_x, y, z) => { const n = ease(0.12, 0.30, y) * ease(0.08, 0.16, z); return [n, n * ease(0.305, 0.34, y)]; },
};
const SPINE: Vec[] = [[0, 0.13, 0.25], [0, 0.22, 0.375], [0, 0.32, 0.440], [0, 0.43, 0.450], [0, 0.54, 0.415], [0, 0.64, 0.372], [0, 0.73, 0.352], [0, 0.795, 0.370], [0, 0.830, 0.415]], THICK = [0.120, 0.086, 0.066, 0.055, 0.049, 0.045, 0.042, 0.040, 0.039];
/** The neck as one smooth tube: many short pieces along a curve through SPINE, joined without rounding, which would leave a ring at every joint. */
const CURVE: [Vec, number][] = Array.from({ length: (SPINE.length - 1) * 4 + 1 }, (_, n) => {
  const i = Math.min(SPINE.length - 2, n >> 2), t = n / 4 - i, pick = <T,>(l: T[], k: number) => l[Math.max(0, Math.min(l.length - 1, k))], bend = (a: number, b: number, c: number, d: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  return [[0, 1, 2].map((q) => bend(pick(SPINE, i - 1)[q], SPINE[i][q], SPINE[i + 1][q], pick(SPINE, i + 2)[q])) as unknown as Vec, bend(pick(THICK, i - 1), THICK[i], THICK[i + 1], pick(THICK, i + 2))];
});
const SWAN: Build = {
  f: (x, y, z) => {
    let d = melt(ball(x, y, z, [0, 0.085, -0.07], [0.215, 0.185, 0.43]), ball(x, y, z, [0, 0.10, 0.20], [0.172, 0.180, 0.20]), 0.14);
    d = melt(d, ball(x, y, z, [0, 0.185, -0.50], [0.085, 0.030, 0.19]), 0.10);
    d = melt(d, mirror((u) => ball(u, y, z, [0.120, 0.225, -0.13], [0.094, 0.150, 0.335]), x), 0.035); // wings held a little up
    d = melt(d, mirror((u) => rod(u, y, z, [0.085, 0.275, -0.36], [0.022, 0.262, -0.62], 0.048, 0.012), x), 0.04);
    let neck = 9; for (let i = 1; i < CURVE.length; i++) neck = Math.min(neck, rod(x, y, z, CURVE[i - 1][0], CURVE[i][0], CURVE[i - 1][1], CURVE[i][1])); d = melt(d, neck, 0.10);
    d = melt(d, ball(x, y, z, [0, 0.836, 0.440], [0.040, 0.043, 0.066]), 0.025); d = melt(d, rod(x, y, z, [0, 0.826, 0.478], [0, 0.779, 0.590], 0.024, 0.013, 1.25), 0.016);
    return melt(d, ball(x, y, z, [0, 0.855, 0.503], [0.013, 0.014, 0.016]), 0.010);
  }, lo: [-0.26, -0.13, -0.72], hi: [0.26, 0.92, 0.64], cell: [0.0165, 0.034], neck: [0, 0.16, 0.33], head: [0, 0.805, 0.380], eye: [0.036, 0.846, 0.470], span: 0, chord: 0, leg: 0,
  bend: (_x, y, z) => { const n = (0.45 * ease(0.12, 0.45, y) + 0.55 * ease(0.25, 0.84, y)) * ease(0.18, 0.34, z); return [n, n * ease(0.60, 0.86, y)]; },
};
/** Colour, roughness and pattern (1 fine waves, 2 dark-centred feathers, 3 bars, 4 metallic) of each point. */
type Paint = (x: number, y: number, z: number) => [string, number, number];
const PAINT: Record<Look, Paint> = {
  drake: (x, y, z) => {
    const u = Math.abs(x), [n, h] = DUCK.bend(x, y, z);
    if (z > 0.208 && y > 0.16) return [z > 0.262 ? '#2b2c22' : '#a9a23a', 0.45, 0]; if (n > 0.62 || h > 0) return ['#0b3a25', 0.34, 4]; if (n > 0.38) return ['#e9e7de', 0.8, 0];
    if (z > 0.075 - 0.25 * Math.max(0, y - 0.05)) return ['#46281b', 0.8, 0]; if (z < -0.255) return ['#e2ded3', 0.8, 0]; if (z < -0.185) return [y > 0.092 ? '#e2ded3' : '#101112', 0.6, 0];
    { const w = z + (y - 0.072) * 0.9; if (u > 0.055 && y > 0.062 && y < 0.084 && w < -0.088 && w > -0.146) return [w > -0.094 || w < -0.140 ? '#dedbd2' : '#243272', 0.35, 0]; }
    return y > 0.088 ? [u < 0.03 ? '#4f4a43' : '#756b5f', 0.8, 1] : ['#b7b4ac', 0.8, 1];
  },
  duck: (x, y, z) => {
    const u = Math.abs(x), [n, h] = DUCK.bend(x, y, z);
    if (z > 0.208 && y > 0.16) return [y > 0.199 || z > 0.262 ? '#54432c' : '#b3702f', 0.5, 0];
    if (h > 0.5) return [y > 0.222 || (Math.abs(y - 0.211 - (z - 0.19) * 0.12) < 0.0055 && z > 0.135) ? '#3a2a1c' : '#a98a62', 0.8, 0]; if (n > 0.4) return ['#9a7b55', 0.8, 0];
    { const w = z + (y - 0.072) * 0.9; if (u > 0.055 && y > 0.062 && y < 0.084 && w < -0.088 && w > -0.146) return [w > -0.094 || w < -0.140 ? '#dedbd2' : '#283670', 0.35, 0]; }
    return z < -0.235 ? ['#b39a78', 0.8, 2] : y < 0.02 ? ['#a98c67', 0.8, 2] : [y > 0.095 ? '#70563e' : '#876a4b', 0.8, 2];
  },
  goldeneye: (x, y, z) => {
    const u = Math.abs(x), [n, h] = DUCK.bend(x, y, z);
    if (z > 0.212 && y > 0.16) return ['#15171a', 0.5, 0]; if (h > 0.2) return [Math.hypot(y - 0.194, z - 0.203) < 0.0125 && u > 0.012 ? '#f1f0ea' : '#0c2019', 0.35, 4]; if (n > 0.5) return ['#0c2019', 0.4, 4];
    if (z < -0.19) return ['#17191b', 0.7, 0]; return y > 0.088 || (y > 0.07 && u < 0.05) ? [u > 0.05 ? '#efeee8' : '#101214', 0.7, 0] : ['#efeee8', 0.8, 0];
  },
  goose: (x, y, z) => {
    const u = Math.abs(x), [n, h] = GOOSE.bend(x, y, z);
    if (z > 0.272 && y > 0.3) return ['#141516', 0.5, 0]; if (h > 0.35) return [y > 0.374 || z < 0.222 || (Math.abs(y - 0.358) < 0.005 && z > 0.258) ? '#0f1012' : '#ece4cc', 0.8, 0];
    if (n > 0.05 || z > 0.105 + 0.35 * Math.max(0, 0.03 - y)) return ['#101114', 0.7, 0]; if (z < -0.262) return [y > 0.085 ? '#121315' : '#e6e6e2', 0.8, 0];
    return y > 0.045 ? [z < -0.19 && u < 0.04 ? '#2a2c2f' : '#8f959b', 0.8, 3] : [z < -0.16 || y < -0.01 ? '#b4b4b0' : '#a3a4a2', 0.8, 0];
  },
  swan: (_x, y, z) => { if (y > 0.70 && z > 0.468) { if (y > 0.845 || z < 0.488) return ['#131313', 0.5, 0]; return [z > 0.582 ? '#1d1a18' : '#d4601c', 0.45, 0]; } return [y > 0.45 ? '#ece5d3' : '#f0efea', 0.85, 5]; },
};

/** The parts of a bird as one mesh. `aPart`: share in the neck's and in the head's turning, what kind of part (1 wing, 2 leg), and which side. */
function model(look: Look, b: Build, body: THREE.BufferGeometry, fine: boolean): THREE.BufferGeometry {
  const paint = PAINT[look], c = new THREE.Color(), dress = (g: THREE.BufferGeometry, at: (x: number, y: number, z: number) => { colour: string; rough: number; mark: number; part: number[] }) => {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, colour: number[] = [], look_: number[] = [], part: number[] = [];
    for (let i = 0; i < p.count; i++) { const v = at(p.getX(i), p.getY(i), p.getZ(i)); c.set(v.colour); colour.push(c.r, c.g, c.b); look_.push(v.rough, 0, v.mark); part.push(...v.part); }
    for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
    q.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); q.setAttribute('aLook', new THREE.Float32BufferAttribute(look_.filter((_, i) => i % 3 < 2), 2)); q.setAttribute('aMark', new THREE.Float32BufferAttribute(look_.filter((_, i) => i % 3 === 2), 1)); q.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 4)); return q;
  };
  const out = [dress(body.clone(), (x, y, z) => { const [colour, rough, mark] = paint(x, y, z); return { colour, rough, mark, part: [...b.bend(x, y, z), 0, 0] }; })];
  if (fine) for (const e of [-1, 1]) out.push(dress(new THREE.SphereGeometry(look === 'swan' ? 0.0085 : 0.0052, 8, 6).translate(b.eye[0] * e, b.eye[1], b.eye[2]), () => ({ colour: look === 'goldeneye' ? '#d9b21c' : '#0a0806', rough: 0.1, mark: 0, part: [1, 1, 0, 0] })));
  if (b.span) for (const e of [-1, 1]) {
    // A spread wing: arm feathers, a bright patch, and a pointed hand.
    const p: number[] = [], n = 10, rib = (u: number) => { const x = 0.045 + u * b.span, lead = 0.055 + 0.30 * b.chord * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.5) - b.chord * 1.15 * Math.max(0, u - 0.4) ** 1.3, wide = b.chord * (1 - 0.90 * u ** 3.2) + 0.006; return [lead, lead - wide * 0.45, lead - wide].map((z, k) => [x * e, 0.085 + (k === 1 ? 0.008 : 0), z]); };
    for (let i = 0; i < n; i++) { const a = rib(i / n), d = rib((i + 1) / n); for (const k of [0, 1]) p.push(...(e > 0 ? [a[k], d[k], a[k + 1], a[k + 1], d[k], d[k + 1]] : [a[k], a[k + 1], d[k], a[k + 1], d[k + 1], d[k]]).flat()); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
    const tone = { drake: ['#7d746a', '#4d463f'], duck: ['#8a6c4d', '#54412f'], goose: ['#9aa0a6', '#23262a'], goldeneye: ['#24282a', '#101214'], swan: ['#fff', '#fff'] }[look];
    out.push(dress(g, (x, _y, z) => { const u = (Math.abs(x) - 0.045) / b.span, back = z < 0.055 - 0.55 * b.chord; return { colour: back && u > 0.08 && u < 0.46 ? (look === 'goldeneye' ? '#f1f0ea' : look === 'goose' ? tone[1] : '#2a3a92') : u > 0.55 ? tone[1] : tone[0], rough: 0.8, mark: 0, part: [0, 0, 1, e] }; }));
  }
  if (b.leg) for (const e of [-1, 1]) {
    const x = 0.036 * e, z = -0.01, foot = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([x, -b.leg + 0.006, z - 0.012, x - 0.024, -b.leg, z + 0.044, x + 0.024, -b.leg, z + 0.044, x, -b.leg + 0.006, z - 0.012, x + 0.024, -b.leg, z + 0.044, x - 0.024, -b.leg, z + 0.044], 3)); foot.computeVertexNormals();
    const colour = look === 'goose' ? '#17181a' : '#d0702a'; for (const g of [new THREE.CylinderGeometry(0.006, 0.0045, b.leg + 0.03, 6).translate(x, (0.03 - b.leg) / 2, z), foot]) out.push(dress(g, () => ({ colour, rough: 0.6, mark: 0, part: [0, 0, 2, e] })));
  }
  return mergeGeometries(out)!;
}

/** `aPose`: pitch of the neck and of the head, turn of the neck and of the head. `aMove`: wings spread 0 to 1, their beat, legs out 0 to 1, stride. */
function material(b: Build, look: Look) {
  const m = partsMaterial(`fowl ${look}`), make = m.onBeforeCompile, v3 = (v: Vec) => `vec3(${v.map((q) => q.toFixed(4)).join(', ')})`; m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s, r) => {
    make.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aPart, aPose, aMove; attribute float aMark; varying float vMark; varying vec3 vPlume;
      vec3 nod(vec3 p, float a, float t) { float c = cos(a), k = sin(a); p = vec3(p.x, p.y * c - p.z * k, p.y * k + p.z * c); c = cos(t); k = sin(t); return vec3(p.x * c + p.z * k, p.y, p.z * c - p.x * k); }
      void bird(inout vec3 p, inout vec3 n) {
        if (aPart.z < 0.5) {
          vec3 h = ${v3(b.head)}, q = ${v3(b.neck)};
          p = h + nod(p - h, aPose.y * aPart.y, aPose.w * aPart.y); n = nod(n, aPose.y * aPart.y, aPose.w * aPart.y); p = q + nod(p - q, aPose.x * aPart.x, aPose.z * aPart.x); n = nod(n, aPose.x * aPart.x, aPose.z * aPart.x);
        } else if (aPart.z < 1.5) {
          float o = abs(p.x) - 0.045, h = ${(b.span * 0.42).toFixed(3)}, a1 = 0.12 + 0.85 * aMove.y, a2 = a1 - 0.35 + 0.55 * aMove.y, i = min(o, h), e = max(o - h, 0.0);
          p = vec3(aPart.w * (0.045 + (i * cos(a1) + e * cos(a2)) * aMove.x), p.y + (i * sin(a1) + e * sin(a2)) * aMove.x, mix(-0.05, p.z, aMove.x)); float a = o > h ? a2 : a1; n = vec3(-aPart.w * sin(a), cos(a), 0.0) * sign(n.y + 1e-4);
        } else { float a = 0.55 * sin(aMove.w + (aPart.w > 0.0 ? 3.1416 : 0.0)) * step(0.01, abs(aMove.w)); vec3 q = vec3(0.036 * aPart.w, 0.03, -0.01); p = q + nod(p - q, a, 0.0) * aMove.z; }
      }`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 posed = position; bird(posed, objectNormal);').replace('vLook = aLook;', 'vLook = aLook; vMark = aMark; vPlume = position; { vec3 posed_ = position, unused = vec3(0.0, 1.0, 0.0); bird(posed_, unused); transformed = posed_; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMark; varying vec3 vPlume;').replace('#include <color_fragment>', `#include <color_fragment>
      { float mark = floor(vMark + 0.5), round_ = atan(vPlume.x, vPlume.y + 0.06);
        // Feathers lie in rows like tiles, each a little different; drawn only while they are wide enough to see.
        vec3 u = vPlume; vec2 q = vec2(u.z * ${look === 'swan' ? '13.0' : look === 'goose' ? '26.0' : '46.0'} + 0.45 * sin(round_ * 5.0 + u.z * 19.0), round_ * ${look === 'swan' ? '6.0' : '13.0'} + 0.5 * sin(u.z * 31.0)); float seen = 1.0 - smoothstep(0.25, 0.8, max(fwidth(q.x), fwidth(q.y))); q.y += 0.5 * mod(floor(q.x), 2.0);
        vec2 cell = floor(q), f = fract(q) - 0.5; float own = fract(sin(dot(cell, vec2(12.99, 78.23))) * 43758.5), d = length(vec2(f.x - 0.10 + 0.10 * own, f.y * 1.15 + 0.12 * (own - 0.5)));
        if (mark == 1.0) diffuseColor.rgb *= 1.0 - 0.14 * seen * (0.5 + 0.5 * sin(u.z * 780.0 + 6.0 * sin(round_ * 17.0) + 3.0 * sin(u.z * 60.0))) - 0.07 * seen * own;
        else if (mark == 2.0) diffuseColor.rgb *= mix(0.80, mix(1.18, 0.42 + 0.42 * own, smoothstep(0.52, 0.16, length(vec2(f.x * 0.75, f.y * 1.35 + 0.18 * (own - 0.5))))) * (0.88 + 0.24 * fract(own * 7.3)), seen);
        else if (mark == 3.0) diffuseColor.rgb *= mix(0.86, mix(0.42, 1.0, smoothstep(0.08, 0.24, abs(f.x - 0.05 - 0.5 * f.y * f.y))) * (1.0 + 0.35 * smoothstep(0.32, 0.45, f.x)), seen);
        else if (mark == 4.0) { float g = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0); diffuseColor.rgb = mix(vec3(0.010, 0.035, 0.085), diffuseColor.rgb * 1.5, smoothstep(0.15, 0.75, g)); }
        else if (mark == 5.0) diffuseColor.rgb *= 1.0 - (0.05 * seen * smoothstep(0.40, 0.60, d) + 0.03 * own * seen) * smoothstep(0.10, 0.18, u.y) * smoothstep(0.12, 0.0, u.z) * step(u.y, 0.36); }`);
  };
  m.customProgramCacheKey = () => `fowl ${look} 1`; return named(m, 'bird', { own: [...b.head, ...b.neck, b.span * 0.42, look === 'swan' ? 13 : look === 'goose' ? 26 : 46, look === 'swan' ? 6 : 13] });
}

// ---- where they live ----------------------------------------------------------------
/** Is there open water all round a place? */
const open = (t: Pick<Terrain, 'surface'>, x: number, z: number, r: number) => { for (let k = 0; k < 8; k++) if (t.surface(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r) !== WATER) return false; return t.surface(x, z) === WATER; };
/** Metres of open water around a place, on average over all directions and at most 260 each. */
const reach = (t: Pick<Terrain, 'surface'>, x: number, z: number) => { let s = 0; for (let k = 0; k < 16; k++) { const c = Math.cos(k * 0.3927), n = Math.sin(k * 0.3927); let d = 6; while (d < 260 && t.surface(x + c * d, z + n * d) === WATER) d += 7; s += d / 16; } return s; };
const besideLoop = (loops: Loop[], x: number, z: number) => Math.min(...loops.flatMap(({ p }) => p.map(([ax, az], i) => { const [bx, bz] = p[(i + 1) % p.length], dx = bx - ax, dz = bz - az, q = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * q - x, az + dz * q - z); })));

/** What an area says about them: bays where mute swans live and how many, and the ways of its boats. */
export interface Bays { swans?: [number, number, number][]; loops?: Loop[]; /** All of them, if they have been looked for already. */ homes?: Home[] }
type Ground = Pick<Terrain, 'surface' | 'deck'> & Partial<Pick<Terrain, 'parks'>>;
/** Grass for geese: not the slabs of courts and skate places, which the map may have as lawn. */
const grass = (t: Ground, x: number, z: number) => t.surface(x, z) === LAWN && !t.parks?.some((p) => p.covers(x, z));
/** Places for all of them, the same every time. */
export function homes(world: Pick<World, 'shore' | 'half'>, t: Ground, { swans = [], loops = [] }: Bays = {}): Home[] {
  const out: Home[] = [], rand = chance(4711), apart = (x: number, z: number, kinds: Fowl[], d: number) => !out.some((h) => kinds.includes(h.kind) && Math.hypot(h.x - x, h.z - z) < d), inside = world.half - 70;
  swans.forEach(([x, z, count], k) => out.push({ kind: 'swan', x, z, count, seed: 90 + k }));
  const spots: { x: number; z: number; far: number; key: number }[] = [];
  for (const line of world.shore) for (let i = 1, s = 0; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az); if (l < 0.01) continue;
    for (; s < l; s += 18) for (const e of [1, -1]) { const at = (o: number) => [ax + ((bx - ax) * s) / l - ((bz - az) / l) * o * e, az + ((bz - az) * s) / l + ((bx - ax) / l) * o * e], [x, z] = at(7); if (Math.abs(x) > inside || Math.abs(z) > inside || t.surface(x, z) !== WATER) continue; spots.push({ x, z, far: 0, key: rand() }); }
    s -= l;
  }
  spots.sort((a, b) => a.key - b.key);
  for (const p of spots) {
    if (!apart(p.x, p.z, ['mallard'], 140) || !apart(p.x, p.z, ['swan'], 45) || !open(t, p.x, p.z, 4) || t.deck(p.x, p.z) != null) continue; p.far = reach(t, p.x, p.z); if (p.far > 120 || p.far < 14) continue;
    out.push({ kind: 'mallard', x: p.x, z: p.z, count: 2 + Math.floor(rand() ** 1.4 * 7), seed: Math.floor(rand() * 1e9) });
  }
  // Goldeneyes keep further out, and geese graze where a lawn is wide and the water near.
  for (const p of spots) { const a = rand() * 6.28, x = p.x + Math.cos(a) * 45, z = p.z + Math.sin(a) * 45; if (apart(x, z, ['goldeneye'], 520) && open(t, x, z, 20) && open(t, x, z, 11) && besideLoop(loops, x, z) > 45 && Math.max(Math.abs(x), Math.abs(z)) < inside) out.push({ kind: 'goldeneye', x, z, count: 2 + Math.floor(rand() * 2), seed: Math.floor(rand() * 1e9) }); }
  for (const p of spots) { const a = rand() * 6.28, d = 20 + rand() * 40, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; let lawn = 0; for (let k = 0; k < 24; k++) lawn += grass(t, x + Math.cos(k * 0.785) * (4 + 4 * (k % 3)), z + Math.sin(k * 0.785) * (4 + 4 * (k % 3))) ? 1 : 0; if (lawn > 20 && apart(x, z, ['goose'], 520)) out.push({ kind: 'goose', x, z, count: 6 + Math.floor(rand() * 7), seed: Math.floor(rand() * 1e9) }); }
  return out;
}

// ---- what they do ---------------------------------------------------------------------
type State = 'swim' | 'dabble' | 'preen' | 'sleep' | 'stand' | 'walk' | 'graze' | 'fly' | 'dive';
interface Bird {
  look: Look; size: number; x: number; z: number; y: number; a: number; v: number; state: State; left: number; tx: number; tz: number; seen: number;
  pose: number[]; move: number[]; tip: number; roll: number; stir: number; own: number; young?: true;
  from?: { x: number; z: number; a: number; long: number; time: number; high: number; t: number };
}
interface Flock { home: Home; birds: Bird[]; x: number; z: number; free: Uint8Array; rest: [number, number] | null; rand: () => number; wander: number }
/** Metres round a home that its birds know, and how far from land mallards go. */
const R = 46, SHORE = 17;
/** Appear within this many metres of the viewer, and are gone beyond that. */
const NEAR = 190, GONE = 235;
const FINE = 24;
const MOST: Record<Look, [number, number]> = { drake: [16, 40], duck: [16, 40], swan: [8, 12], goose: [14, 28], goldeneye: [4, 8] };
const PACE: Record<Fowl, number> = { mallard: 0.34, swan: 0.36, goose: 0.4, goldeneye: 0.42 };

/** The same birds everywhere: sculpted once. */
let cast = new WeakMap<Build, THREE.BufferGeometry[]>();
const bodiesOf = (b: Build) => { let g = cast.get(b); if (!g) cast.set(b, g = b.cell.map((c) => sculpt(b.f, b.lo, b.hi, c))); return g; };

/** The shapes of the birds, by kind and fineness: the same everywhere. */
const flock = new Map<Look, THREE.BufferGeometry[]>();
function birdsOf(b: Build, looks: Look[]) { if (looks.some((l) => !flock.has(l))) { const bodies = bodiesOf(b); for (const l of looks) { const all = bodies.map((g, k) => share(model(l, b, g, !k))); slim(...all.map((g) => new THREE.Mesh(g))); flock.set(l, all); } } return flock; }
/** Every shape once, to send to the card; the page then lets go of them, so the next game has them made again (`dropBirds`). */
export function birdModels(): THREE.Object3D { const all = new THREE.Group(); for (const l of flock.values()) for (const g of l) all.add(new THREE.Mesh(g)); return all; }
export function dropBirds() { flock.clear(); cast = new WeakMap(); }

export class Waterfowl {
  readonly group = new THREE.Group();
  homes!: Home[];
  private flocks: Flock[] = [];
  private sets = new Map<Look, { meshes: THREE.InstancedMesh[]; pose: THREE.InstancedBufferAttribute[]; move: THREE.InstancedBufferAttribute[]; n: number[] }>();
  /** Those whose ripples show, nearest first. */
  readonly swimmers: Swimmer[] = [];
  /** The nearest mallard, for its voice. */
  nearest: { x: number; z: number; d: number } | null = null;
  private piers!: { p: [number, number][]; x0: number; x1: number; z0: number; z1: number }[];
  private clock = 0;
  private out = { x: 0, z: 0 };

  constructor(world: World, private t: Terrain, private walls: Pick<Obstacles, 'push'>, bays?: Bays, later?: Later) { begin(this.raise(world, t, bays), later); }
  private *raise(world: World, t: Terrain, bays?: Bays): Parts {
    this.homes = bays?.homes ?? homes(world, t, bays); this.piers = world.piers.map((p) => ({ p, x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) }));
    yield; const add = function* (this: void, own: Waterfowl, b: Build, looks: Look[]): Parts { const shapes = birdsOf(b, looks); yield; for (const look of looks) {
      const mat = material(b, look), set = { meshes: [] as THREE.InstancedMesh[], pose: [] as THREE.InstancedBufferAttribute[], move: [] as THREE.InstancedBufferAttribute[], n: [0, 0] };
      shapes.get(look)!.forEach((g, k) => {
        const most = MOST[look][k], geo = likewise(g), mesh = new THREE.InstancedMesh(geo, mat, most), pose = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4), move = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
        geo.setAttribute('aPose', pose); geo.setAttribute('aMove', move); mesh.setColorAt(0, new THREE.Color('#fff')); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.count = 0; own.group.add(mesh); set.meshes.push(mesh); set.pose.push(pose); set.move.push(move);
      });
      own.sets.set(look, set); yield;
    } };
    yield* add(this, DUCK, ['drake', 'duck', 'goldeneye']); yield; yield* add(this, SWAN, ['swan']); yield; yield* add(this, GOOSE, ['goose']); yield;
  }

  /** Is there a stone, a trunk or a post here? */
  private hits(x: number, z: number, r: number) { return this.walls.push(x, z, r, this.out, Math.max(0, this.t.ground(x, z))); }
  /** Can one swim here? Known for a square round each home: water, clear of piers and of the boats moored along the longer ones. */
  private free(f: Flock, x: number, z: number) { const i = Math.floor(x - f.home.x + R), j = Math.floor(z - f.home.z + R); return i >= 0 && j >= 0 && i < 2 * R && j < 2 * R && f.free[j * 2 * R + i] === 1; }
  private know(h: Home): Uint8Array {
    const n = 2 * R, out = new Uint8Array(n * n), near = this.piers.filter((p) => p.x1 > h.x - R - 12 && p.x0 < h.x + R + 12 && p.z1 > h.z - R - 12 && p.z0 < h.z + R + 12), wet = (x: number, z: number) => this.t.surface(x, z) === WATER && this.t.pond(x, z) == null;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = h.x - R + i + 0.5, z = h.z - R + j + 0.5; if (!wet(x, z) || !wet(x + 1, z) || !wet(x - 1, z) || !wet(x, z + 1) || !wet(x, z - 1) || this.t.deck(x, z) != null || this.hits(x, z, 0.4)) continue;
      if (h.kind === 'mallard') { let land = false; for (let r = 4; r <= SHORE && !land; r += 4.3) for (let k = 0; k < 8 && !land; k++) land = !wet(x + Math.cos(k * 0.785 + r) * r, z + Math.sin(k * 0.785 + r) * r); if (!land) continue; }
      if (near.some(({ p }) => { let odd = false; for (let k = 0; k < p.length; k++) { const [ax, az] = p[k], [bx, bz] = p[(k + 1) % p.length], l = Math.hypot(bx - ax, bz - az) || 1, on = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l, off = Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l; if (on > -1 && on < l + 1 && off < (l > 24 ? 10 : 0.9)) return true; if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) odd = !odd; } return odd; })) continue;
      out[j * n + i] = 1;
    }
    return out;
  }
  /** Dry, level and soft ground a few metres from the water, where they come ashore. */
  private bank(f: Flock): [number, number] | null {
    const g = (x: number, z: number) => this.t.ground(x, z);
    for (let k = 0; k < 160; k++) { const a = f.rand() * 6.283, d = 4 + f.rand() * 16, x = f.home.x + Math.cos(a) * d, z = f.home.z + Math.sin(a) * d, y = g(x, z); if (![LAWN, MEADOW, SAND, ROCK].includes(this.t.surface(x, z)) || y < 0.12 || y > 1.3 || this.hits(x, z, 1)) continue; if (Math.max(...[[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(([u, v]) => (this.t.surface(x + u, z + v) === WATER ? 9 : Math.abs(g(x + u, z + v) - y)))) < 0.32) return [x, z]; }
    return null;
  }
  /** Some free water within `most` metres of a point. */
  private spot(f: Flock, x: number, z: number, least: number, most: number): [number, number] | null { for (let k = 0; k < 14; k++) { const a = f.rand() * 6.283, d = least + f.rand() * (most - least), u = x + Math.cos(a) * d, w = z + Math.sin(a) * d; if (this.free(f, u, w) && this.free(f, u + 1, w) && this.free(f, u, w + 1)) return [u, w]; } return null; }

  private settle(home: Home): Flock {
    const rand = chance(home.seed + 1), f: Flock = { home, birds: [], x: home.x, z: home.z, free: home.kind === 'goose' ? new Uint8Array(4 * R * R) : this.know(home), rest: null, rand, wander: 5 + rand() * 20 };
    f.rest = home.kind === 'mallard' && rand() < 0.6 ? this.bank(f) : null; const ashore = f.rest ? Math.floor(rand() * 0.8 * home.count + 0.5) : 0;
    for (let k = 0; k < home.count; k++) {
      const young = home.kind === 'swan' && k > 1, land = home.kind === 'goose' || k < ashore, [cx, cz] = land && f.rest ? f.rest : [home.x, home.z]; let x = cx, z = cz;
      for (let q = 0; q < 30; q++) { const a = rand() * 6.283, d = (land && f.rest ? 0.5 + k * 0.25 : home.kind === 'goose' ? 1 + 6 * rand() : 0.6 + 0.6 * k) + rand(); x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d; if ((land ? this.t.surface(x, z) !== WATER && (home.kind !== 'goose' || grass(this.t, x, z)) && !this.hits(x, z, 0.4) : this.free(f, x, z)) && !f.birds.some((b) => Math.hypot(b.x - x, b.z - z) < (home.kind === 'swan' ? 1.1 : home.kind === 'goose' ? 0.9 : 0.45))) break; }
      const look: Look = home.kind === 'mallard' ? (k % 2 ? 'duck' : 'drake') : home.kind;
      f.birds.push({ look, size: (young ? 0.55 : home.kind === 'goldeneye' ? 0.84 : 1) * (0.95 + rand() * 0.1), x, z, y: 0, a: rand() * 6.283, v: 0, state: land ? (home.kind === 'goose' ? 'graze' : rand() < 0.6 ? 'sleep' : 'stand') : 'swim', left: rand() * 8, tx: x, tz: z, seen: 0, pose: [0, 0, 0, 0], move: [0, 0, land ? 1 : 0, 0], tip: 0, roll: 0, stir: 0, own: rand() * 100, ...(young ? { young: true as const } : {}) });
    }
    return f;
  }

  update(dt: number, v: { x: number; z: number; speed: number }, day: number) {
    this.clock += dt;
    this.flocks = this.flocks.filter((f) => Math.hypot(f.home.x - v.x, f.home.z - v.z) < GONE);
    for (const h of this.homes) if (Math.hypot(h.x - v.x, h.z - v.z) < NEAR && !this.flocks.some((f) => f.home === h)) { this.flocks.push(this.settle(h)); break; } // one a frame
    for (const s of this.sets.values()) s.n.fill(0); this.nearest = null; const all: [number, Swimmer][] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
    for (const f of this.flocks) {
      if (dt > 0) { this.lead(f, dt); for (const b of f.birds) this.live(f, b, dt, v, day); }
      for (const b of f.birds) {
        const d = Math.hypot(b.x - v.x, b.z - v.z), set = this.sets.get(b.look)!, k = d < FINE && set.n[0] < MOST[b.look][0] ? 0 : 1, i = set.n[k]; if (b.y < -0.4 || i >= MOST[b.look][k]) continue;
        // What tips over to feed turns about the middle of its body.
        at.set(b.x, b.y, b.z); set.meshes[k].setMatrixAt(i, m.compose(at, q.setFromEuler(e.set(b.tip, b.a, b.roll)), size.setScalar(b.size))); set.meshes[k].setColorAt(i, tint.set(b.young ? '#94908a' : '#ffffff'));
        set.pose[k].setXYZW(i, b.pose[0], b.pose[1], b.pose[2], b.pose[3]); set.move[k].setXYZW(i, b.move[0], b.move[1], b.move[2], b.move[3]); set.n[k]++;
        if (f.home.kind === 'mallard' && (!this.nearest || d < this.nearest.d)) this.nearest = { x: b.x, z: b.z, d };
        if (d < 70 && b.state !== 'fly' && b.move[2] < 0.5) all.push([d, [b.x, b.z, Math.sin(b.a) * b.v, Math.cos(b.a) * b.v, b.look === 'swan' ? 2.4 * b.size : b.size, b.stir]]);
      }
    }
    for (const s of this.sets.values()) s.meshes.forEach((o, k) => { o.count = s.n[k]; o.visible = o.count > 0; if (o.visible) { o.instanceMatrix.needsUpdate = o.instanceColor!.needsUpdate = s.pose[k].needsUpdate = s.move[k].needsUpdate = true; } });
    all.sort((a, b) => a[0] - b[0]); this.swimmers.length = 0; for (const [, s] of all.slice(0, SWIMMERS)) this.swimmers.push(s);
  }

  /** The flock's middle strolls along the shore, and everyone keeps loosely to it. */
  private lead(f: Flock, dt: number) {
    if ((f.wander -= dt) > 0) return; f.wander = 14 + f.rand() * 30;
    if (f.home.kind === 'goose') { const a = f.rand() * 6.283, x = f.home.x + Math.cos(a) * 5 * f.rand(), z = f.home.z + Math.sin(a) * 5 * f.rand(); if (grass(this.t, x, z)) { f.x = x; f.z = z; } return; }
    const p = this.spot(f, f.home.x, f.home.z, 0, f.home.kind === 'mallard' ? 16 : 24); if (p) [f.x, f.z] = p;
  }

  private live(f: Flock, b: Bird, dt: number, v: { x: number; z: number; speed: number }, day: number) {
    const kind = f.home.kind, away = Math.hypot(b.x - v.x, b.z - v.z), goose = kind === 'goose', land = this.t.surface(b.x, b.z) !== WATER, asleep = day < 0.25, r = f.rand; b.left -= dt; b.seen = Math.max(0, b.seen - dt); b.stir = Math.max(0, b.stir - dt * 0.7);
    const near = (kind === 'swan' ? 5 : 6) + Math.min(5, v.speed * 0.6);
    if (b.state !== 'fly' && b.state !== 'dive' && away < near && b.seen <= 0) {
      b.seen = 1.6 + r(); const ux = (b.x - v.x) / (away || 1), uz = (b.z - v.z) / (away || 1);
      if (kind === 'mallard' && away < 2.6 + Math.min(3, v.speed * 0.3) && r() < 0.6 && this.start(f, b, v)) return;
      if (goose) { b.state = 'walk'; b.tx = b.x + ux * 6; b.tz = b.z + uz * 6; b.left = 6; } else if (land) { const p = this.spot(f, b.x + ux * 5, b.z + uz * 5, 0, 12) ?? this.spot(f, f.home.x, f.home.z, 0, 10); if (p) { b.state = 'walk'; [b.tx, b.tz] = p; b.left = 30; } }
      else { b.state = 'swim'; const p = this.spot(f, b.x + ux * 6, b.z + uz * 6, 0, 4) ?? this.spot(f, b.x, b.z, 3, 12); if (p) [b.tx, b.tz] = p; b.left = 7; }
    }
    if (b.left <= 0) this.choose(f, b, land, asleep, kind);
    // Where the parts want to be: pitch of neck and head, turn of neck and head; then wings, legs, tilt.
    let pose: number[], tip = 0, pace = 0, quick = 3; const legs = land && b.state !== 'sleep' ? 1 : 0, c = this.clock + b.own, bob = Math.sin(c * 1.1), look = 0.5 * Math.sin(c * 0.31) * Math.sin(c * 0.13 + b.own) * (Math.sin(c * 0.21) > 0 ? 1 : 0.3);
    const swan = kind === 'swan';
    if (b.state === 'fly') { this.fly(f, b, dt); return; }
    if (b.state === 'dive') { const s = b.left; b.y = -0.9; b.stir = s > 0 ? 0 : 1; b.v = 0; if (b.left < 0.05) { b.state = 'swim'; b.left = 6 + r() * 6; b.y = sea.lift(b.x, b.z) - 0.02; b.stir = 0.5; } return; }
    if (b.state === 'sleep') { pose = [swan ? -0.9 : -0.35, 0.35, 0, 2.75 * (b.own % 2 > 1 ? 1 : -1)]; quick = 1.2; }
    else if (b.state === 'preen') { const s = b.own % 2 > 1 ? 1 : -1, w = Math.sin(c * 0.5); pose = w > 0.2 ? [0.15, 0.75 + 0.14 * Math.sin(c * 9), 0.7 * s, 1.5 * s] : w > -0.5 ? [0.5, 0.95 + 0.12 * Math.sin(c * 8), 0.15 * s, 0.2 * s] : [-0.25, 0.55 + 0.14 * Math.sin(c * 10), 0.3 * s, 2.35 * s]; if (swan) pose = [pose[0] + 0.3, pose[1], pose[2], pose[3]]; quick = 2.6; }
    else if (b.state === 'dabble') { if (swan) { pose = [1.92, 0.35 + 0.08 * Math.sin(c * 2), 0.15 * Math.sin(c * 0.7), 0]; quick = 1.3; } else { tip = 1.32 + 0.07 * Math.sin(c * 5.5); pose = [0.35, 0.1 + 0.2 * Math.sin(c * 3), 0, 0]; quick = 2.6; b.stir = Math.max(b.stir, 0.3); } }
    else if (b.state === 'graze') { const peck = Math.sin(c * 0.45) > -0.35; pose = peck ? [2.0 + 0.10 * Math.sin(c * 6.5), 0.1, 0.35 * Math.sin(c * 0.6), 0] : [0, 0, look, look]; pace = peck && Math.sin(c * 0.8) > 0.55 ? 0.14 : 0; }
    else if (b.state === 'stand') pose = [0, 0, look * 0.6, look * 1.4];
    else {
      const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz), hurry = b.seen > 0; if (d > 0.5) { const off = turn(Math.atan2(dx, dz) - b.a); b.a += Math.max(-1, Math.min(1, off * 1.6)) * dt * (hurry ? 1.9 : 1.1); pace = (land ? (goose ? 0.45 : 0.30) : PACE[kind]) * (hurry ? 1.9 : 1) * Math.max(0.25, Math.cos(off)) * Math.min(1, 0.35 + d / 2); } else if (b.state === 'walk') b.left = Math.min(b.left, 0.1);
      pose = land ? [0.06 * Math.sin(b.move[3]), 0, look * 0.4, look] : [0.05 * Math.sin(c * 2.6) * Math.min(1, b.v * 2.5) + (hurry ? 0.1 : 0), 0, look * 0.5, look];
    }
    // Room for each other.
    if (b.state === 'swim' || b.state === 'walk' || b.state === 'graze') for (const o of f.birds) if (o !== b && o.state !== 'fly') { const dx = b.x - o.x, dz = b.z - o.z, room = swan ? 1.0 : goose ? 0.7 : 0.5, d = Math.hypot(dx, dz); if (d < room && d > 1e-3) { b.x += (dx / d) * (room - d) * dt * 2.2; b.z += (dz / d) * (room - d) * dt * 2.2; } }
    b.v += (pace - b.v) * Math.min(1, dt * (land ? 6 : 1.4));
    const nx = b.x + Math.sin(b.a) * b.v * dt, nz = b.z + Math.cos(b.a) * b.v * dt, wet = this.t.surface(nx, nz) === WATER, ok = goose ? grass(this.t, nx, nz) && !this.hits(nx, nz, 0.2) : wet ? this.free(f, nx, nz) || !this.free(f, b.x, b.z) : (land || b.state === 'walk') && (!this.hits(nx, nz, 0.2) || this.hits(b.x, b.z, 0.2));
    if (ok) { b.x = nx; b.z = nz; } else { b.v *= 1 - Math.min(1, dt * 4); b.a += dt * 0.9 * (b.own % 2 > 1 ? 1 : -1); if (b.left > 2) b.left = 2; if (b.state === 'swim') { b.tx = f.x; b.tz = f.z; } }
    const lies = b.state === 'sleep', g = !land ? 0 : lies ? Math.min(...[[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].map(([u, w]) => this.t.ground(b.x + u, b.z + w))) : this.t.ground(b.x, b.z), build = goose ? GOOSE : DUCK, up = land ? g + (lies ? 0.03 : build.leg) * b.size : sea.lift(b.x, b.z) + (b.state === 'dabble' && !swan ? -0.03 : -0.006) + 0.005 * bob;
    b.y += (up - b.y) * (b.y === 0 ? 1 : Math.min(1, dt * (land ? 9 : 14))); if (land && b.v > 0.03) b.move[3] += b.v * dt * (goose ? 13 : 24); else if (land) b.move[3] *= 1 - Math.min(1, dt * 6); if (!land && b.move[2] > 0.5) b.stir = 0.6;
    const go = Math.min(1, dt * quick); for (let k = 0; k < 4; k++) b.pose[k] += (pose[k] - b.pose[k]) * go; b.tip += (tip - b.tip) * go; b.roll += ((land && b.v > 0.05 ? 0.11 * Math.sin(b.move[3]) : 0.02 * bob) - b.roll) * Math.min(1, dt * 8); b.move[0] -= b.move[0] * Math.min(1, dt * 5); b.move[2] += (legs - b.move[2]) * Math.min(1, dt * 5);
  }

  private choose(f: Flock, b: Bird, land: boolean, asleep: boolean, kind: Fowl) {
    const r = f.rand, n = r(), was = b.state;
    if (kind === 'goose') { b.state = asleep ? 'sleep' : n < 0.72 ? 'graze' : n < 0.86 ? 'stand' : 'walk'; b.left = 5 + r() * 10; if (b.state === 'walk') { b.tx = f.x + (r() - 0.5) * 9; b.tz = f.z + (r() - 0.5) * 9; } else if (b.state === 'graze') b.a += (r() - 0.5) * 1.2; return; }
    if (land) {
      // Now and then one goes for a swim; most just sit.
      if (!asleep && n < 0.10) { const p = this.spot(f, f.home.x, f.home.z, 0, 12); if (p) { b.state = 'walk'; [b.tx, b.tz] = p; b.left = 40; return; } }
      b.state = asleep || n < 0.55 ? 'sleep' : n < 0.80 ? 'preen' : 'stand'; b.left = 9 + r() * 22; return;
    }
    if (asleep) { b.state = 'sleep'; b.left = 20 + r() * 20; return; }
    if (kind === 'goldeneye' && n < 0.4) { b.state = 'dive'; b.left = 7 + r() * 9; b.stir = 1; const p = this.spot(f, b.x, b.z, 1, 6); if (p) [b.x, b.z] = p; return; }
    if (kind === 'mallard' && n < 0.012 && this.start(f, b)) return;
    if (was === 'dabble' && !b.young && n < 0.5) { b.state = 'swim'; b.left = 1.5 + r() * 2; b.tx = b.x; b.tz = b.z; return; }
    if (n < (kind === 'swan' ? 0.34 : 0.26)) { b.state = 'dabble'; b.left = kind === 'swan' ? 5 + r() * 9 : 2.4 + r() * 3; return; }
    if (n < 0.44) { b.state = 'preen'; b.left = 6 + r() * 8; return; }
    if (n < 0.50 && kind === 'mallard') { b.state = 'sleep'; b.left = 12 + r() * 15; return; }
    b.state = 'swim'; b.left = 5 + r() * 9; const wide = 1.2 + 0.35 * f.birds.length; if (n < 0.62) { b.tx = b.x; b.tz = b.z; } else if (b.young) { b.tx = f.birds[0].x - Math.sin(f.birds[0].a) * 1.2 + r() - 0.5; b.tz = f.birds[0].z - Math.cos(f.birds[0].a) * 1.2 + r() - 0.5; } else { b.tx = f.x + (r() - 0.5) * 2 * wide; b.tz = f.z + (r() - 0.5) * 2 * wide; }
  }

  /** Take off for other water that can be reached over water alone. False if there is none. */
  private start(f: Flock, b: Bird, from?: { x: number; z: number }): boolean {
    for (let k = 0; k < 10; k++) {
      const p = this.spot(f, f.home.x, f.home.z, 8, R - 6); if (!p) return false; const dx = p[0] - b.x, dz = p[1] - b.z, long = Math.hypot(dx, dz); if (long < 16 || (from && dx * (b.x - from.x) + dz * (b.z - from.z) < 0)) continue;
      const clear = (s: number) => { const x = b.x + dx * s, z = b.z + dz * s; return this.t.surface(x, z) === WATER && this.t.deck(x, z) == null && !this.piers.some((q) => x > q.x0 - 2 && x < q.x1 + 2 && z > q.z0 - 2 && z < q.z1 + 2); }; let ok = true; for (let s = 2.5 / long; s < 1 && ok; s += 1.5 / long) ok = clear(s); if (!ok) continue;
      b.from = { x: b.x, z: b.z, a: Math.atan2(dx, dz), long, time: long / 8.5 + 1.7, high: Math.min(3.2, 0.9 + long * 0.045), t: 0 }; b.state = 'fly'; b.left = 99; b.stir = 1; return true;
    }
    return false;
  }
  private fly(f: Flock, b: Bird, dt: number) {
    const p = b.from!; p.t += dt; const u = Math.min(1, p.t / p.time), s = u < 0.18 ? (u * u) / 0.36 / 0.82 : u > 0.82 ? 1 - ((1 - u) ** 2) / 0.36 / 0.82 : (u - 0.09) / 0.82, was = [b.x, b.z]; // gathers speed, then glides in and slows
    b.a += turn(p.a - b.a) * Math.min(1, dt * 7); b.x = p.x + Math.sin(p.a) * p.long * s; b.z = p.z + Math.cos(p.a) * p.long * s; b.v = Math.hypot(b.x - was[0], b.z - was[1]) / (dt || 1);
    const glide = ease(0.70, 0.80, u), land = ease(0.86, 0.97, u); b.y = sea.lift(b.x, b.z) + p.high * ease(0, 0.34, u) * (1 - ease(0.60, 0.95, u)) + 0.02; const beat = Math.sin(this.clock * 44 + b.own);
    const go = Math.min(1, dt * 7), pose = [1.05 - 0.5 * land, -0.95 + 0.45 * land, 0, 0]; for (let k = 0; k < 4; k++) b.pose[k] += (pose[k] - b.pose[k]) * go; b.tip += ((u < 0.2 ? -0.35 : 0.02 - 0.42 * land) - b.tip) * go; b.roll *= 1 - go; b.move[0] += ((u > 0.97 ? 0 : 1) - b.move[0]) * Math.min(1, dt * 9); b.move[1] = beat * (1 - 0.85 * glide + 0.5 * land) * 0.95 + 0.25 * glide; b.move[2] += (land - b.move[2]) * go;
    if (u >= 1) { b.state = 'swim'; b.left = 6 + 6 * f.rand(); b.stir = 1; b.v = 1.1; b.tx = b.x + Math.sin(b.a) * 3; b.tz = b.z + Math.cos(b.a) * 3; b.from = undefined; b.move[1] = 0; b.move[2] = 0; }
  }
}
