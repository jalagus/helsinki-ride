// People who cycle in their everyday clothes: an upright bike, and the same bodies as those who walk.
import { share } from '../world/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glance, joint, OVER } from './body';
import { BikeModel, tube } from './bikeModel';
import type { Townie } from './passers';
import { underTyres } from '../world/contact';
import { CHEST, FORE, PELVIS, Person, SHIN, type Stance, THIGH, UPPER } from './person';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const R = 0.34, REAR = V(0, R, -0.53), FRONT = V(0, R, 0.57), CRANK = V(0, 0.29, -0.06), LONG = 0.165, HEAD = V(0, 0.84, 0.31), LOW = V(0, 0.60, 0.40);
/** Where the hands hold the bars, seen from the top of the head tube. */
const GRIP = V(0.265, 0.215, -0.130);

/** The parts that never differ, made once: bike in one paint, black, metal, rubber and leather. */
type Shapes = Record<'frame' | 'dark' | 'metal' | 'saddle' | 'fork' | 'bars' | 'grips' | 'tyre' | 'rim' | 'crank' | 'pedal' | 'basket' | 'light' | 'helmet', THREE.BufferGeometry>;
let made: Shapes | null = null;
const arc = (at: THREE.Vector3, r: number, from: number, to: number) => { const g = new THREE.TorusGeometry(r, 0.022, 5, 26, to - from).scale(1, 1, 1.1).rotateZ(from).rotateY(-Math.PI / 2); return g.translate(at.x, at.y, at.z); };
const curve = (p: THREE.Vector3[], r: number, n = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'centripetal'), n, r, 8);
/** Its parts, also for the bicycles that stand in racks (`parkedBikes.ts`): fork, bars, basket and light are counted from `HEAD`. */
export function shapes(): Shapes {
  if (made) return made;
  const seat = V(0, 0.60, -0.16), both = [-1, 1], rel = (v: THREE.Vector3) => v.clone().sub(HEAD), front = rel(FRONT);
  const spokes = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return tube(V((i % 2 ? 1 : -1) * 0.028, 0, 0), V(0, Math.sin(a) * (R - 0.05), Math.cos(a) * (R - 0.05)), 0.0014); });
  const wire: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= 8; i++) { const x = -0.17 + i * 0.0425; for (const z of [0.115, 0.365]) wire.push(tube(V(x * 0.85, 0.015, z), V(x, 0.235, z), 0.0022)); }
  for (let i = 0; i <= 6; i++) { const z = 0.115 + i * 0.0417; for (const s of both) wire.push(tube(V(s * 0.145, 0.015, z), V(s * 0.17, 0.235, z), 0.0022)); wire.push(tube(V(-0.145, 0.015, z), V(0.145, 0.015, z), 0.0022)); }
  for (const y of [0.09, 0.165, 0.235]) { const w = 0.145 + 0.025 * (y / 0.235), r = y > 0.2 ? 0.0045 : 0.0022; wire.push(tube(V(-w, y, 0.115), V(w, y, 0.115), r), tube(V(-w, y, 0.365), V(w, y, 0.365), r), ...both.map((s) => tube(V(s * w, y, 0.115), V(s * w, y, 0.365), r))); }
  // It hangs from the stem and stands on the front axle.
  wire.push(tube(V(0, 0.12, -0.02), V(0, 0.12, 0.115), 0.009), ...both.map((s) => tube(V(s * 0.12, 0.015, 0.24), front.clone().setX(s * 0.066), 0.004)));
  made = {
    // One low tube curves down from the head to the crank, so that one can step through.
    frame: mergeGeometries([curve([HEAD.clone().add(V(0, -0.05, 0.02)), V(0, 0.52, 0.22), V(0, 0.36, 0.08), CRANK], 0.020), curve([LOW, V(0, 0.42, 0.20), V(0, 0.32, 0.06), CRANK], 0.018), tube(CRANK, V(0, 0.70, -0.185), 0.0165), tube(LOW, HEAD, 0.021), ...both.flatMap((s) => [tube(CRANK.clone().setX(s * 0.035), REAR.clone().setX(s * 0.062), 0.010), tube(seat.clone().setX(s * 0.014), REAR.clone().setX(s * 0.062), 0.008)]), arc(REAR, R + 0.025, -0.15, 2.75)])!,
    // Chain guard, rack, stand and hubs.
    dark: mergeGeometries([new THREE.CapsuleGeometry(0.062, 0.44, 4, 14).scale(1, 1, 0.16).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).rotateX(0.10).translate(0.062, 0.315, -0.29), ...both.flatMap((s) => [tube(V(s * 0.055, 0.735, -0.24), V(s * 0.060, 0.735, -0.70), 0.006), tube(V(s * 0.060, 0.735, -0.62), REAR.clone().setX(s * 0.066), 0.005)]), ...[-0.24, -0.40, -0.55, -0.70].map((z) => tube(V(-0.06, 0.735, z), V(0.06, 0.735, z), 0.005))])!,
    metal: tube(V(0, 0.68, -0.180), V(0, 0.835, -0.230), 0.0135),
    saddle: mergeGeometries([new THREE.SphereGeometry(1, 20, 12).scale(0.098, 0.030, 0.095).translate(0, 0.853, -0.322), new THREE.SphereGeometry(1, 16, 10).scale(0.030, 0.022, 0.120).translate(0, 0.850, -0.215)])!,
    fork: mergeGeometries([...both.map((s) => curve([rel(LOW).add(V(s * 0.045, -0.01, 0.01)), rel(LOW).add(V(s * 0.052, -0.13, 0.055)), front.clone().setX(s * 0.052)], 0.0115, 10)), tube(rel(LOW).add(V(-0.05, -0.005, 0.01)), rel(LOW).add(V(0.05, -0.005, 0.01)), 0.014), arc(front, R + 0.025, 0.45, 2.35)])!,
    // Bars that sweep back to the hands.
    bars: mergeGeometries([tube(V(0, -0.02, 0), V(0, 0.18, -0.03), 0.0130), curve([...[1, 0.9, 0.55].map((k) => V(-GRIP.x * k, GRIP.y - 0.012 * (1 - k), GRIP.z + 0.17 * (1 - k ** 3))), V(0, 0.185, 0.045), ...[0.55, 0.9, 1].map((k) => V(GRIP.x * k, GRIP.y - 0.012 * (1 - k), GRIP.z + 0.17 * (1 - k ** 3)))], 0.0110, 40)])!,
    grips: mergeGeometries(both.map((s) => tube(V(s * GRIP.x, GRIP.y, GRIP.z - 0.055), V(s * (GRIP.x - 0.008), GRIP.y, GRIP.z + 0.065), 0.0165)))!,
    tyre: new THREE.TorusGeometry(R - 0.018, 0.019, 10, 56).rotateY(Math.PI / 2),
    rim: mergeGeometries([new THREE.TorusGeometry(R - 0.045, 0.011, 8, 56).rotateY(Math.PI / 2), new THREE.CylinderGeometry(0.028, 0.028, 0.10, 12).rotateZ(Math.PI / 2), ...spokes])!,
    crank: mergeGeometries([tube(V(-0.07, 0, 0), V(0.075, 0, 0), 0.015), ...both.map((s) => tube(V(s * 0.078, 0, 0), V(s * 0.086, 0, s * LONG), 0.011))])!,
    pedal: new THREE.BoxGeometry(0.085, 0.020, 0.075).translate(0.045, 0, 0),
    basket: mergeGeometries(wire)!,
    light: new THREE.SphereGeometry(0.030, 14, 10).scale(1, 1, 0.8).translate(0, 0.09, 0.085),
    helmet: new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.104, 0.112, 0.133).rotateX(-0.12).translate(0, 1.622, 0.216),
  };
  Object.values(made).forEach(share); return made;
}

export class TownBike {
  readonly group = new THREE.Group();
  private tilt = new THREE.Group(); private fork = new THREE.Group(); private crank = new THREE.Group();
  private wheels: THREE.Object3D[] = []; private pedals: THREE.Object3D[] = [];
  readonly person: Person;
  private angle = 0; private down = 0; private clock = 0; private steer = 0;
  private lamps: THREE.MeshStandardMaterial;

  /** `straps` are those of a helmet, from another cyclist. */
  constructor(who: Townie, straps: BikeModel['straps']) {
    const s = shapes(), mat = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.tilt) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const paint = new THREE.MeshPhysicalMaterial({ color: who.bike, roughness: 0.4, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12 }), dark = mat('#17181b', 0.5, 0.2), metal = mat('#b4b8bc', 0.3, 0.9), rubber = mat('#1b1c1e', 0.88), leather = mat(who.saddle ?? '#5b3a22', 0.62);
    this.group.add(this.tilt, underTyres(FRONT.z, REAR.z)); this.fork.position.copy(HEAD); this.crank.position.copy(CRANK); this.tilt.add(this.fork, this.crank);
    add(s.frame, paint); add(s.dark, dark); add(s.metal, metal); add(s.saddle, leather); add(s.fork, paint, this.fork); add(s.bars, metal, this.fork); add(s.grips, leather, this.fork); add(s.crank, metal, this.crank);
    add(s.light, metal, this.fork); if (who.basket) add(s.basket, dark, this.fork);
    this.lamps = new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff1a10', emissiveIntensity: 4 }); add(new THREE.BoxGeometry(0.06, 0.03, 0.015).translate(0, 0.70, -0.715), this.lamps);
    for (const front of [false, true]) { const w = new THREE.Group(); add(s.tyre, rubber, w); add(s.rim, metal, w); w.position.copy(front ? FRONT.clone().sub(HEAD) : REAR); (front ? this.fork : this.tilt).add(w); this.wheels.push(w); }
    for (const k of [1, -1]) { const p = add(s.pedal, dark); if (k < 0) p.scale.x = -1; this.pedals.push(p); }
    this.person = new Person(who.look); this.tilt.add(this.person.group);
    if (who.helmet) { const gear = new THREE.Group(); add(s.helmet, new THREE.MeshPhysicalMaterial({ color: who.helmet, roughness: 0.55, clearcoat: 0.3, side: THREE.DoubleSide }), gear); add(straps, dark, gear); this.person.wear(gear); }
  }

  distance(d: number) { this.person.distance(d); }
  /** Go on where another one is with its pedals and wheels. */
  like(o: TownBike) { this.angle = o.angle; this.clock = o.clock; this.down = o.down; this.steer = o.steer; this.wheels.forEach((w, i) => w.rotation.copy(o.wheels[i].rotation)); }

  /** As BikeModel's, so that traffic need not know who rides what. */
  update(dt: number, s: Parameters<BikeModel['update']>[1]) {
    const size = this.person.size, j = this.person.rest, at = (a: readonly number[], k = 1) => V(a[0] * k, a[1], a[2]), q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    for (const w of this.wheels) w.rotation.x += (s.speed * dt) / R;
    this.clock += dt; this.angle += (s.cadence / 60) * Math.PI * 2 * dt; this.steer += (s.steer - this.steer) * (1 - Math.exp(-dt * 8));
    const aim = !s.rest || s.cadence > 12 || s.speed > 1.3 ? 0 : s.speed > 0.3 ? 0.55 : 1; this.down += Math.max(-dt * 2.4, Math.min(dt * 1.7, aim - this.down)); const k = this.down * this.down * (3 - 2 * this.down);
    if (k > 0.1 && s.cadence < 12) { const off = Math.atan2(Math.sin(Math.PI - this.angle), Math.cos(Math.PI - this.angle)); this.angle += Math.max(-3.5 * dt, Math.min(3.5 * dt, off)); }
    this.tilt.rotation.set(-s.pitch, 0, -s.lean - OVER * k); this.fork.rotation.y = this.steer; this.crank.rotation.x = this.angle;
    // All in the body's own measure from here on. The saddle is set for the length of their legs.
    const push = Math.sin(this.angle), breath = Math.sin(this.clock * 1.8), look = glance(this.clock + size * 40), stop = this.tilt.quaternion.clone().invert();
    const hips = V(0.004 * push + 0.05 * k, 0.985 - 0.045 * k, -0.300 + 0.20 * k).divideScalar(size), lean = 0.13 + 0.10 * s.hard + 0.008 * breath, side = OVER * k;
    const turns = [q(-0.05 + 0.1 * k, 0.03 * push * (1 - k), side - 0.018 * push), q(lean * 0.6, 0, side), q(lean, -0.015 * push + 0.3 * this.steer, side * 0.9), q(lean * 0.4, look.turn * 0.4, side * 0.6), q(0.03 + look.down * 0.4, look.turn * 0.9 + 0.5 * this.steer, s.lean * 0.5 + side * 0.4)];
    const P = [at(j.hip, 0), at(j.waist), at(j.chest), at(j.neck), at(j.head)], trunk: Stance['trunk'] = [{ at: hips, turn: turns[PELVIS] }];
    for (let i = 1; i < 5; i++) trunk.push({ at: P[i].clone().sub(P[i - 1]).applyQuaternion(trunk[i - 1].turn).add(trunk[i - 1].at), turn: turns[i] });
    const HEEL = at(j.ankle).sub(at(j.ball)), legs = [1, -1].map((e, i) => {
      const a = this.angle + (i ? Math.PI : 0), hip = V(j.hip[0] * e, 0, j.hip[2]).applyQuaternion(trunk[PELVIS].turn).add(trunk[PELVIS].at), pedal = V(e * 0.125, CRANK.y - Math.sin(a) * LONG, CRANK.z + Math.cos(a) * LONG), free = i ? 0 : k;
      this.pedals[i].position.copy(pedal).setX(e * 0.086); let toe = (0.12 + 0.20 * Math.sin(a - 0.35)) * (1 - free); this.pedals[i].rotation.x = toe;
      const ball = pedal.clone().add(V(0, 0.010, 0.01)).divideScalar(size).add(V(0, 0.014, 0));
      if (free > 0) ball.lerp(V(0.29, (s.ground?.(0.29, 0.05) ?? 0) + 0.014 * size, 0.05).applyQuaternion(stop).divideScalar(size), free).add(V(0.05, 0.03, 0).multiplyScalar(Math.sin(Math.PI * free)));
      const yaw = e * 0.06, ankle = HEEL.clone().setX(HEEL.x * e).applyEuler(new THREE.Euler(toe, yaw, 0, 'YXZ')).add(ball), v = ankle.clone().sub(hip), far = (THIGH + SHIN) * 0.997; if (v.length() > far) { ankle.copy(hip).addScaledVector(v.normalize(), far); toe += 0.1; }
      return { hip, knee: joint(hip, ankle, THIGH, SHIN, V(e * 0.10, 0.25, 1)), ankle, shoe: ball, toe, yaw };
    });
    const arms = [1, -1].map((e) => {
      const shoulder = at(j.shoulder, e).sub(P[CHEST]).applyQuaternion(trunk[CHEST].turn).add(trunk[CHEST].at), grip = V(GRIP.x * e, GRIP.y, GRIP.z).applyAxisAngle(V(0, 1, 0), this.steer).add(HEAD).divideScalar(size), pole = V(0.7 * e, -0.6, -0.45); let hand = grip, elbow = shoulder;
      // The bar lies across the palm.
      for (let n = 0; n < 3; n++) { const u = grip.clone().sub(n ? elbow : shoulder).normalize(); hand = grip.clone().addScaledVector(u, -0.075).add(V(0, 0.022, 0)); const v = hand.clone().sub(shoulder), far = (UPPER + FORE) * 0.99; if (v.length() > far) hand.copy(shoulder).addScaledVector(v.normalize(), far); elbow = joint(shoulder, hand, UPPER, FORE, pole); }
      return { shoulder, elbow, hand, wrist: -0.15 };
    });
    this.person.set({ trunk, legs, arms });
    const now = glance(this.clock + size * 40 + 0.16), lids = (this.clock * 0.27 + size) % 1; (this.person.material.userData.own.uEye.value as THREE.Vector3).set(Math.max(0, 1 - Math.abs(lids - 0.5) / 0.022), Math.max(-0.42, Math.min(0.42, (now.turn - look.turn) * 3.5)), 0);
  }
}
