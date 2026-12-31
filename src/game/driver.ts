// Whoever drives a car in traffic: a seated body with both hands on the wheel, seen through the glass.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { STYLES } from '../world/carBody';
import { CarSet, type CarKind } from '../world/cars';
import { Skin } from '../world/carSurface';
import { ball, melt, rod, sculpt, type Vec } from './sculpt';

const SKIN = ['#d9a98a', '#c98f6b', '#e2b496', '#8a5a3c', '#cf9f80', '#dba888', '#a56f4b'], HAIR = ['#3a2a1e', '#8b6a42', '#1c1410', '#9a9791', '#6b4326', '#b08a55'], TOP = ['#39424f', '#8f3b33', '#c9c4b6', '#4a5a4c', '#27496d', '#1f2226', '#7d6b50', '#9fb0bb', '#5b3a4a'];
/** From the hip: where the hands hold the wheel, which stands this far ahead of the hips. */
const AHEAD = 0.45, HAND: Vec = [0.172, 0.385, AHEAD - 0.03], ELBOW: Vec = [0.262, 0.275, 0.135], SHOULDER: Vec = [0.182, 0.485, -0.115];

/** 0 skin, 1 hair, 2 what covers the upper body, 3 trousers. */
function body(): THREE.BufferGeometry {
  const face = (x: number, y: number, z: number) => { const X = Math.abs(x); let d = melt(ball(x, y, z, [0, 0.742, -0.070], [0.075, 0.098, 0.094]), ball(x, y, z, [0, 0.672, -0.028], [0.048, 0.042, 0.050]), 0.06); d = melt(d, rod(x, y, z, [0, 0.740, 0.022], [0, 0.708, 0.040], 0.008, 0.013), 0.018); d = melt(d, rod(x, y, z, [-0.03, 0.757, 0.012], [0.03, 0.757, 0.012], 0.011, 0.011), 0.02); d = Math.max(d, -ball(X, y, z, [0.031, 0.737, 0.030], [0.017, 0.010, 0.016]) + 0.002); return melt(d, ball(X, y, z, [0.079, 0.722, -0.078], [0.010, 0.030, 0.017]), 0.012); };
  const throat = (x: number, y: number, z: number) => rod(x, y, z, [0, 0.52, -0.115], [0, 0.66, -0.075], 0.056, 0.050), hand = (X: number, y: number, z: number) => melt(ball(X, y, z, HAND, [0.030, 0.045, 0.036]), rod(X, y, z, [HAND[0] + 0.012, HAND[1] - 0.012, HAND[2] - 0.06], HAND, 0.027, 0.028), 0.02);
  const bare = (x: number, y: number, z: number) => Math.min(melt(face(x, y, z), throat(x, y, z), 0.03), hand(Math.abs(x), y, z));
  const hair = (x: number, y: number, z: number) => Math.max(ball(x, y, z, [0, 0.768, -0.086], [0.084, 0.088, 0.098]), melt(z - 0.075 + (0.82 - y) * 1.15, 0.665 - y, 0.03) - 0.004, z + 0.02 - (y - 0.70) * 1.1);
  const top = (x: number, y: number, z: number) => { const X = Math.abs(x); let d = melt(ball(x, y, z, [0, 0.08, -0.01], [0.168, 0.15, 0.125]), ball(x, y, z, [0, 0.335, -0.095], [0.172, 0.20, 0.118]), 0.12); d = melt(d, rod(X, y, z, [0.03, 0.520, -0.115], SHOULDER, 0.050, 0.064), 0.06); d = melt(d, rod(X, y, z, SHOULDER, ELBOW, 0.060, 0.046), 0.035); return melt(d, rod(X, y, z, ELBOW, [HAND[0] + 0.014, HAND[1] - 0.014, HAND[2] - 0.075], 0.046, 0.034), 0.02) + 0.003 * Math.sin(y * 70 + x * 31) * Math.sin(z * 47); };
  const legs = (x: number, y: number, z: number) => melt(rod(Math.abs(x), y, z, [0.085, 0.01, 0.0], [0.125, 0.105, 0.42], 0.082, 0.060), ball(x, y, z, [0, 0, -0.02], [0.17, 0.09, 0.12]), 0.06);
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [];
  [sculpt(bare, [-0.24, 0.31, -0.2], [0.24, 0.87, AHEAD + 0.05], 0.0085), sculpt(hair, [-0.1, 0.62, -0.2], [0.1, 0.87, 0.04], 0.009), sculpt(top, [-0.34, -0.09, -0.24], [0.34, 0.6, AHEAD], 0.016), sculpt(legs, [-0.22, -0.11, -0.16], [0.22, 0.2, 0.5], 0.02)].forEach((g, k) => { const from = pos.length / 3, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); part.push(k); } for (const i of g.index!.array) idx.push(from + i); g.dispose(); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); return g;
}

/** Height of the crown above the hips as shaped. */
const CROWN = 0.856;
const SEATS: Partial<Record<CarKind, THREE.Vector4>> = {};
/** Where the hips of a driver are in each kind of car: so far behind the wheel that the arms reach it, sunk into the seat that `carBody.ts` makes. The fourth number is how tall they may be to have a hand's breadth under the roof. */
const seat = (kind: CarKind) => (SEATS[kind] ??= (() => { const { form, screen } = STYLES[kind], skin = new Skin(form), x = form.wide * 0.21, y = skin.belt(0) - 0.40, z = screen[0] - 0.74 - AHEAD, roof = Math.min(...[-0.17, -0.07, 0.03].flatMap((d) => [x - 0.08, x, x + 0.08].map((u) => skin.roof(u, z + d)))); return new THREE.Vector4(x, y, z, (roof - 0.075 - y) / CROWN); })());
/** Highest point of a driver, for the test. */
export const crown = (kind: CarKind) => { const s = seat(kind); return { x: s.x, y: s.y + CROWN * Math.min(s.w, 0.978), z: s.z - 0.086 }; };

export class Drivers {
  readonly mesh: THREE.InstancedMesh;
  private skin: THREE.InstancedBufferAttribute; private hair: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4(); private at = new THREE.Matrix4(); private one = new THREE.Vector3(1, 1, 1); private c = new THREE.Color(); private n = 0; private who: Int32Array;
  constructor(count: number) {
    const g = body(), mat = new THREE.MeshStandardMaterial({ roughness: 0.75 }), make = () => new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3); g.setAttribute('aSkin', (this.skin = make())); g.setAttribute('aHair', (this.hair = make()));
    mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; attribute vec3 aSkin, aHair;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aPart < 0.5 ? aSkin : aPart < 1.5 ? aHair : aPart < 2.5 ? vColor.rgb : vec3(0.022, 0.026, 0.036);'); };
    mat.customProgramCacheKey = () => 'driver'; named(mat, 'figure'); this.mesh = new THREE.InstancedMesh(g, mat, count); this.mesh.setColorAt(0, this.c); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.receiveShadow = true; this.mesh.userData.who = this.who = new Int32Array(count);
  }
  begin() { this.n = 0; }
  /** Puts the driver of car `number` into it: place and lean as handed to `CarSet.put`. */
  put(x: number, y: number, z: number, heading: number, lean: number, number: number) {
    if (this.n >= this.mesh.instanceMatrix.count) return; const p = seat(CarSet.kind(number)), who = number * 7 + (number >> 3), tall = Math.min(p.w, 0.93 + (who % 5) * 0.012);
    this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, heading, 0, 'YXZ')), this.one).multiply(this.at.makeTranslation(p.x, p.y, p.z)).multiply(this.at.makeScale(1, tall, 1));
    this.mesh.setMatrixAt(this.n, this.m); this.mesh.setColorAt(this.n, this.c.set(TOP[who % TOP.length])); this.c.set(SKIN[who % SKIN.length]).toArray(this.skin.array, this.n * 3); this.c.set(HAIR[who % HAIR.length]).toArray(this.hair.array, this.n * 3); this.who[this.n++] = number;
  }
  end() { const { mesh } = this; mesh.count = this.n; mesh.visible = this.n > 0; if (this.n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = this.skin.needsUpdate = this.hair.needsUpdate = true; }
}
