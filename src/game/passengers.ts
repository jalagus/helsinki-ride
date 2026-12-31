// The people in a tram: seated, standing with a hand on a pole, and whoever drives it. Seen through glass from the street, so they are simpler than walkers: one body for each pose, told apart by build, hair, clothes and where they look.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import type { Rider } from '../world/tramInside';
import { ball, melt, rod, sculpt, type Vec } from './sculpt';

const SKIN = ['#d9a98a', '#c98f6b', '#e2b496', '#8a5a3c', '#cf9f80', '#dba888', '#a56f4b'], HAIR = ['#3a2a1e', '#8b6a42', '#1c1410', '#9a9791', '#6b4326', '#b08a55', '#57402c'];
const TOP = ['#39424f', '#8f3b33', '#c9c4b6', '#4a5a4c', '#27496d', '#1f2226', '#7d6b50', '#9fb0bb', '#5b3a4a', '#a98a63', '#b9b4a8', '#2f4a66'], LEGS = ['#2c3d59', '#1b1d24', '#7d6b50', '#3a3733', '#23314a', '#4b4a47'];

/** Joints from the hips, x to the left, z ahead: shoulder, elbow and hand of the left and the right arm, knee and ankle of the left leg, and how far the upper body leans ahead at the shoulders. */
interface Shape { arms: [Vec, Vec, Vec][]; knee: Vec; ankle: Vec; lean: number }
const S0: Vec = [0.182, 0.485, -0.115], S1: Vec = [0.178, 0.485, -0.02], turned = ([x, y, z]: Vec): Vec => [-x, y, z];
const LAP: [Vec, Vec, Vec] = [S0, [0.235, 0.235, -0.02], [0.075, 0.125, 0.185]], WHEEL: [Vec, Vec, Vec] = [S0, [0.262, 0.275, 0.135], [0.172, 0.33, 0.42]];
const SHAPES: Record<Rider['pose'], Shape> = {
  sit: { arms: [LAP, LAP.map(turned) as [Vec, Vec, Vec]], knee: [0.105, 0.045, 0.43], ankle: [0.115, -0.42, 0.40], lean: 0 },
  drive: { arms: [WHEEL, WHEEL.map(turned) as [Vec, Vec, Vec]], knee: [0.125, 0.045, 0.42], ankle: [0.125, -0.38, 0.52], lean: 0.02 },
  // The right hand holds a pole.
  stand: { arms: [[S1, [0.232, 0.215, -0.03], [0.225, -0.035, 0.055]], [turned(S1), [-0.285, 0.275, 0.09], [-0.24, 0.44, 0.27]]], knee: [0.095, -0.44, 0.015], ankle: [0.105, -0.845, -0.035], lean: 0.095 },
};
/** Parts: 0 skin, 1 short hair, 2 what covers the upper body, 3 trousers, 4 long hair, 5 shoes. */
function body(pose: Rider['pose'], fine: boolean): THREE.BufferGeometry {
  const { arms, knee, ankle, lean } = SHAPES[pose], put = (f: (x: number, y: number, z: number) => number) => (x: number, y: number, z: number) => f(x, y, z - lean * Math.max(0, Math.min(1, y / 0.45)));
  const face = put((x, y, z) => { const X = Math.abs(x); let d = melt(ball(x, y, z, [0, 0.742, -0.070], [0.075, 0.098, 0.094]), ball(x, y, z, [0, 0.672, -0.028], [0.048, 0.042, 0.050]), 0.06); d = melt(d, rod(x, y, z, [0, 0.740, 0.022], [0, 0.708, 0.040], 0.008, 0.013), 0.018); d = melt(d, rod(x, y, z, [-0.03, 0.757, 0.012], [0.03, 0.757, 0.012], 0.011, 0.011), 0.02); d = Math.max(d, -ball(X, y, z, [0.031, 0.737, 0.030], [0.017, 0.010, 0.016]) + 0.002); d = melt(d, rod(x, y, z, [-0.014, 0.682, 0.018], [0.014, 0.682, 0.018], 0.007, 0.007), 0.012); d = melt(d, ball(X, y, z, [0.079, 0.722, -0.078], [0.010, 0.030, 0.017]), 0.012); return melt(d, rod(x, y, z, [0, 0.52, -0.115], [0, 0.66, -0.075], 0.056, 0.050), 0.03); });
  const short = put((x, y, z) => Math.max(ball(x, y, z, [0, 0.768, -0.086], [0.084, 0.088, 0.098]), melt(z - 0.075 + (0.82 - y) * 1.15, 0.665 - y, 0.03) - 0.004, z + 0.02 - (y - 0.70) * 1.1 + 0.004 * Math.sin(x * 190 + y * 60)) - 0.002);
  const long = put((x, y, z) => Math.max(melt(ball(x, y, z, [0, 0.766, -0.086], [0.090, 0.093, 0.104]), ball(x, y, z, [0, 0.62, -0.125], [0.088, 0.135, 0.058]), 0.05), z + 0.012 - Math.max(0, y - 0.74) * 1.05 - Math.max(0, Math.abs(x) - 0.066) * 1.4) + 0.0016 * Math.sin(x * 210 + Math.sin(y * 21) * 1.5));
  const hand = (k: number) => { const [, e, h] = arms[k], w: Vec = [h[0] + (e[0] - h[0]) * 0.24, h[1] + (e[1] - h[1]) * 0.24, h[2] + (e[2] - h[2]) * 0.24]; return (x: number, y: number, z: number) => melt(ball(x, y, z, h, [0.031, 0.036, 0.042]), rod(x, y, z, w, h, 0.026, 0.028), 0.02); };
  const chest = put((x, y, z) => melt(melt(ball(x, y, z, [0, 0.08, -0.01], [0.166, 0.15, 0.122]), ball(x, y, z, [0, 0.335, -0.095], [0.170, 0.20, 0.106]), 0.12), rod(Math.abs(x), y, z, [0.03, 0.520, -0.115], [0.165, 0.485, -0.115], 0.050, 0.060), 0.06));
  const top = (x: number, y: number, z: number) => { let d = chest(x, y, z); for (const [s, e, h] of arms) { const w: Vec = [e[0] + (h[0] - e[0]) * 0.80, e[1] + (h[1] - e[1]) * 0.80, e[2] + (h[2] - e[2]) * 0.80]; d = melt(d, melt(rod(x, y, z, s, e, 0.060, 0.046), rod(x, y, z, e, w, 0.046, 0.034), 0.02), 0.035); } return d + (fine ? 0.003 * Math.sin(y * 70 + x * 31) * Math.sin(z * 47 + x * 23) : 0); };
  const legs = (x: number, y: number, z: number) => { const X = Math.abs(x); return melt(melt(rod(X, y, z, [0.086, pose === 'stand' ? -0.04 : 0.005, 0], knee, 0.080, 0.058), rod(X, y, z, knee, ankle, 0.057, 0.043), 0.03), ball(x, y, z, [0, 0, -0.015], [0.168, 0.105, 0.118]), 0.06); };
  const shoes = (x: number, y: number, z: number) => Math.max(rod(Math.abs(x), y, z, [ankle[0], ankle[1] - 0.035, ankle[2] - 0.02], [ankle[0] + 0.012, ankle[1] - 0.045, ankle[2] + 0.165], 0.042, 0.034, 1.05), ankle[1] - 0.075 - y);
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [], k = fine ? 1 : 2.1, lo = Math.min(knee[1], ankle[1]) - 0.08, reach = Math.max(ankle[2], knee[2]) + 0.09;
  const add = (g: THREE.BufferGeometry, n: number) => { const from = pos.length / 3, p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.getX(i), q.getY(i), q.getZ(i)); part.push(n); } for (const i of g.index!.array) idx.push(from + i); g.dispose(); };
  add(sculpt(face, [-0.1, 0.5, -0.19], [0.1, 0.86, 0.17], 0.0075 * k), 0); add(sculpt(short, [-0.1, 0.62, -0.2], [0.1, 0.87, 0.14], 0.009 * k), 1); add(sculpt(long, [-0.11, 0.47, -0.2], [0.11, 0.875, 0.14], 0.009 * k), 4);
  for (const i of [0, 1]) { const h = arms[i][2]; add(sculpt(hand(i), [h[0] - 0.1, h[1] - 0.1, h[2] - 0.12], [h[0] + 0.1, h[1] + 0.13, h[2] + 0.07], 0.010 * k), 0); }
  add(sculpt(top, [-0.36, -0.09, -0.24], [0.36, 0.6, pose === 'drive' ? 0.45 : 0.3], 0.015 * k), 2); add(sculpt(legs, [-0.22, lo + 0.05, -0.16], [0.22, 0.2, reach], 0.018 * k), 3); add(sculpt(shoes, [-0.2, ankle[1] - 0.09, ankle[2] - 0.09], [0.2, ankle[1] + 0.03, ankle[2] + 0.23], 0.014 * k), 5);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); return g;
}

/** Within this many metres they are drawn finely, up to `Trams.reach` coarsely. */
const CLOSE = 22;
const POSES = ['sit', 'stand', 'drive'] as const;
export class Passengers {
  readonly group = new THREE.Group();
  private sets: { mesh: THREE.InstancedMesh; skin: THREE.InstancedBufferAttribute; hair: THREE.InstancedBufferAttribute; legs: THREE.InstancedBufferAttribute; who: THREE.InstancedBufferAttribute; n: number }[] = [];
  /** A number for each who rides, for whoever asks where they were the picture before. */
  private ids = new WeakMap<Rider, number>(); private met = 0;
  private lamps = { value: 0 }; private time = { value: 0 }; private m = new THREE.Matrix4(); private own = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private c = new THREE.Color();
  /** `count`: the most of each pose there can be, sitting, standing and driving. */
  constructor(count: Record<Rider['pose'], number>) {
    for (const pose of POSES) for (const fine of [true, false]) {
      const g = body(pose, fine), n = Math.max(1, count[pose]), make = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; }, skin = make(3), hair = make(3), legs = make(3), who = make(2);
      g.setAttribute('aSkin', skin); g.setAttribute('aHair', hair); g.setAttribute('aLegs', legs); g.setAttribute('aWho', who);
      const mesh = new THREE.InstancedMesh(g, this.material(SHAPES[pose].lean), n); mesh.setColorAt(0, this.c); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.receiveShadow = true; mesh.userData.who = new Int32Array(n); this.group.add(mesh); this.sets.push({ mesh, skin, hair, legs, who, n: 0 });
    }
  }
  private material(lean: number) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.78 }), { lamps, time } = this;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uLamps: lamps, uIdle: time });
      // Heads turn about the neck, now and then to look at something else; aWho: long hair or not, and a number of their own.
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute float aPart; attribute vec3 aSkin, aHair, aLegs; attribute vec2 aWho; uniform float uIdle; varying vec3 vHead; varying float vPiece;
        mat2 look() { float at = uIdle * 0.11 + aWho.y * 7.3, k = floor(at), f = smoothstep(0.0, 0.10, at - k); vec2 r = fract(sin(vec2(k, k + 1.0) * 12.9898 + aWho.y * 78.233) * 43758.5453); float a = (mix(r.x, r.y, f) - 0.5) * 1.3 * smoothstep(0.555, 0.66, position.y); return mat2(cos(a), -sin(a), sin(a), cos(a)); }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (position.y > 0.55 && abs(position.x) < 0.13) objectNormal.xz = look() * objectNormal.xz;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHead = position - vec3(0.0, 0.0, ${lean.toFixed(3)}); vPiece = aPart; if (position.y > 0.55 && abs(position.x) < 0.13 && abs(aPart - 2.0) > 0.5) { vec2 neck = vec2(0.0, ${(lean - 0.085).toFixed(3)}); transformed.xz = neck + look() * (transformed.xz - neck); }
        if (abs(aPart - 1.0) < 0.5 && aWho.x > 0.5 || abs(aPart - 4.0) < 0.5 && aWho.x < 0.5) transformed = vec3(0.0, 0.3, -0.05);`)
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aPart < 0.5 ? aSkin : aPart < 1.5 ? aHair : aPart < 2.5 ? vColor.rgb : aPart < 3.5 ? aLegs : aPart < 4.5 ? aHair : vec3(0.03);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHead; varying float vPiece; uniform float uLamps;').replace('#include <color_fragment>', `#include <color_fragment>
        if (vPiece < 0.5 && vHead.z > -0.02 && vHead.y > 0.6) {
          float x = abs(vHead.x), lid = length((vec2(x, vHead.y) - vec2(0.031, 0.737)) / vec2(0.0145, 0.0062)), iris = length(vec2(x, vHead.y) - vec2(0.031, 0.737)), px = length(fwidth(vHead)) + 1e-4;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.57, 0.53), 1.0 - smoothstep(0.8, 1.2, lid)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.026, 0.02), (1.0 - smoothstep(0.0052 - px * 0.5, 0.0058 + px * 0.5, iris)) * (1.0 - smoothstep(0.9, 1.2, lid)));
          float brow = (1.0 - smoothstep(0.0025, 0.0055, abs(vHead.y - 0.7605 + max(0.0, x - 0.034) * 0.35))) * smoothstep(0.012, 0.018, x) * (1.0 - smoothstep(0.044, 0.052, x)); diffuseColor.rgb *= 1.0 - 0.62 * brow;
          float lips = (1.0 - smoothstep(0.004, 0.008, abs(vHead.y - 0.682))) * (1.0 - smoothstep(0.017, 0.024, x)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.50, 0.48), lips);
        }
        if (abs(vPiece - 1.0) < 0.5 || abs(vPiece - 4.0) < 0.5) { float a = atan(vHead.x, vHead.z + 0.09); diffuseColor.rgb *= 0.72 + 0.34 * sin(a * 61.0 + sin(vHead.y * 40.0) * 1.3) * sin(a * 23.0 + vHead.y * 31.0) + 0.28 * smoothstep(0.70, 0.86, vHead.y); }
        // Inside a tram there is less of the sky than out in the street.
        vec3 cloth = diffuseColor.rgb; diffuseColor.rgb *= 0.62;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cloth * vec3(1.0, 0.88, 0.70) * uLamps * (0.30 + 0.35 * clamp(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) * 0.5 + 0.5, 0.0, 1.0));');
    };
    mat.customProgramCacheKey = () => `passenger${lean}`; return named(mat, 'figure', { flags: FLAG.figure.passenger, own: [lean], live: { uLamps: lamps, uIdle: time } });
  }
  set night(v: number) { this.lamps.value = v; }
  begin(dt: number) { this.time.value += dt; for (const s of this.sets) s.n = 0; }
  /** `part` is where the part of the tram stands that they are in, `distance` how far off they are. */
  put(r: Rider, part: THREE.Matrix4, distance: number) {
    const set = this.sets[POSES.indexOf(r.pose) * 2 + (distance < CLOSE ? 0 : 1)]; if (set.n >= set.mesh.instanceMatrix.count) return; const w = r.who, tall = 0.94 + (w % 7) * 0.014, broad = 0.95 + (w % 5) * 0.03, i = set.n++; let id = this.ids.get(r); if (id === undefined) this.ids.set(r, id = this.met++); (set.mesh.userData.who as Int32Array)[i] = id;
    this.own.compose(this.p.set(r.x, r.y, r.z), this.q.setFromAxisAngle(this.up, r.turn), this.s.set(broad, r.pose === 'stand' ? 1 : tall, 1)); set.mesh.setMatrixAt(i, this.m.multiplyMatrices(part, this.own));
    set.mesh.setColorAt(i, this.c.set(r.pose === 'drive' ? '#1d2733' : TOP[w % TOP.length])); const paint = (list: string[], k: number, a: THREE.InstancedBufferAttribute) => this.c.set(list[k % list.length]).toArray(a.array as Float32Array, i * 3);
    paint(SKIN, w >> 1, set.skin); paint(HAIR, [3, 6].includes((w >> 1) % SKIN.length) ? 2 : w >> 2, set.hair); paint(LEGS, w >> 1, set.legs); set.who.setXY(i, (w >> 3) % 2, (w % 97) / 97);
  }
  end() { for (const s of this.sets) { s.mesh.count = s.n; s.mesh.visible = s.n > 0; if (s.n) for (const a of [s.mesh.instanceMatrix, s.mesh.instanceColor!, s.skin, s.hair, s.legs, s.who]) a.needsUpdate = true; } }
}
