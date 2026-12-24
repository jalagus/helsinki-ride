// The rider on foot, seen from their own eyes: what is below the neck, and a whole shadow.
import * as THREE from 'three';
import { ARM, Body, JOINTS, joint, type Part, stepLeg } from './body';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t, ease = (t: number) => t * t * (3 - 2 * t);

export interface Gait {
  /** Strides taken so far; one is a step with each foot. */
  strides: number;
  /** 0 standing, 1 walking or running; and 0 walking to 1 running. */
  going: number; run: number;
  /** Direction of travel, as x (left) and z (ahead) for someone facing ahead. */
  dir: { x: number; z: number };
  /** Seconds, and how far down the head looks. */
  time: number; down: number;
}

/** Metres covered in one stride. */
export const strideLength = (speed: number) => mix(1.25, 2.7, Math.min(1, Math.max(0, (speed - 1.7) / 3.1))) * Math.min(1, 0.6 + speed * 0.24);

/** A foot at one moment: how far ahead of the hip as a share of its reach, height, and the angle of the sole. */
function foot(phase: number, run: number) {
  const p = phase - Math.floor(phase), stance = mix(0.60, 0.38, run);
  if (p < stance) {
    const t = p / stance;
    return { along: 1 - 2 * t, lift: 0, toe: t < 0.18 ? -0.30 * (1 - run) * (1 - t / 0.18) : t > 0.62 ? mix(0.62, 0.8, run) * ((t - 0.62) / 0.38) ** 1.4 : 0 };
  }
  const t = (p - stance) / (1 - stance);
  return { along: -1 + 2 * ease(t), lift: Math.sin(Math.PI * t) * mix(0.075, 0.27, run) * (1 + 0.35 * Math.cos(Math.PI * t)), toe: mix(mix(0.62, 0.9, run), -0.30 * (1 - run), ease(Math.min(1, t * 1.15))) };
}

/** Joints of someone walking, with `ground` giving the height under each foot relative to the body. */
export function walk(g: Gait, ground: (x: number, z: number) => number = () => 0) {
  const { going: a, run } = g, turn = g.strides * Math.PI * 2, breath = Math.sin(g.time * mix(1.6, 4.2, run * a));
  const reach = mix(1.25 * 0.60, 2.7 * 0.38, run) / 2 * a;
  const feet = [0, 0.5].map((off, i) => {
    const side = i ? -1 : 1, f = foot(g.strides + off, run), toe = f.toe * a * Math.max(-0.4, g.dir.z + 0.15 * Math.abs(g.dir.x)), x = side * mix(0.105, 0.075, a) + g.dir.x * f.along * reach, z = 0.045 * (1 - a) * side + g.dir.z * f.along * reach + 0.02;
    const y = Math.max(-0.32, Math.min(0.32, ground(x, z)));
    return { side, toe, y, shoe: V(x, y + 0.0375 + f.lift * a + (toe > 0 ? 0.075 : 0.085) * Math.abs(Math.sin(toe)), z) };
  });
  // The body sinks to where the lower foot can still reach, and rises over the standing leg.
  const low = Math.min(feet[0].y, feet[1].y);
  let height = 0.945 + low * 0.9 - a * mix(0.045, 0.075, run) + a * mix(0.014, 0.035, run) * -Math.cos(turn * 2 + (run > 0.5 ? 2.2 : 0.4)) + 0.002 * breath;
  const move = (from: THREE.Vector3, to: THREE.Vector3, x: number, y: number, z: number) => new THREE.Matrix4().compose(to, new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), V(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  const swing = Math.cos(turn), lean = a * mix(0.03, 0.14, run) * g.dir.z;
  const pelvis = () => move(JOINTS.saddle, V(a * 0.018 * Math.sin(turn + 0.5) + 0.008 * (1 - a) * Math.sin(g.time * 0.5), height, -0.02), -0.47 + lean * 0.6, -0.10 * a * swing, 0.035 * a * Math.sin(turn + 0.5));
  const stand = () => feet.map((f) => { const hip = JOINTS.hip.clone(); hip.x *= f.side; return stepLeg(hip.applyMatrix4(hips), f.shoe, f.toe, f.side); });
  let hips = pelvis(), legs = stand();
  // On steep ground the knees bend until both feet reach.
  for (let i = 0; i < 6; i++) { const over = Math.max(...legs.map((l) => l.hip.distanceTo(l.ankle))) - 0.872; if (over <= 0) break; height -= over * 1.15 + 0.002; hips = pelvis(); legs = stand(); }
  const chest = move(JOINTS.waist, JOINTS.waist.clone().applyMatrix4(hips), -0.64 + lean + 0.008 * breath, 0.13 * a * swing, -0.02 * a * Math.sin(turn + 0.5));
  // The neck was shaped for riding, stretched forwards; upright, the head sits back over the shoulders.
  const head = move(JOINTS.nape, JOINTS.nape.clone().applyMatrix4(chest).add(V(0, 0.012, -0.045)), 0.02 + g.down * 0.7, 0, 0);
  const arms = [1, -1].map((side) => {
    const shoulder = JOINTS.shoulder.clone(); shoulder.x *= side; shoulder.applyMatrix4(chest);
    // Each arm goes with the opposite leg; running bends the elbows.
    const s = -side * swing * a, hang = V(side * (0.055 + 0.01 * breath), -0.525, 0.045 + s * 0.20), jog = V(side * -0.02, -0.30 + 0.07 * s, 0.13 + s * 0.17);
    const hand = shoulder.clone().add(hang.lerp(jog, run * a));
    hand.sub(shoulder).clampLength(0.2, (ARM[0] + ARM[1]) * 0.985).add(shoulder);
    return { shoulder, hand, elbow: joint(shoulder, hand, ARM[0], ARM[1], V(side * 0.25, 0, -1)) };
  });
  return { hips, chest, head, legs, arms };
}

const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

export class Pedestrian {
  readonly group = new THREE.Group();
  private body: Body;
  private gait: Gait = { strides: 0, going: 0, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 };

  /** The head and what is on it, each with its own look. */
  private head: { mesh: THREE.Mesh; look: THREE.Material | THREE.Material[] }[] = [];
  private headShown = true;

  /** `gear` is the helmet and glasses, which are copied. `trousers` cover the bare legs. */
  constructor(like: Body, looks: Record<Part, THREE.Material>, gear: THREE.Object3D, same?: Pedestrian, trousers?: THREE.Material) {
    this.body = new Body((part, leg) => (leg && trousers) || looks[part], like, same?.body);
    const worn = gear.clone();
    this.body.wear(worn);
    for (const o of [this.body.face, worn]) o.traverse((mesh) => { if (mesh instanceof THREE.Mesh) this.head.push({ mesh, look: mesh.material }); });
    this.showHead(false);
    this.group.add(this.body.group);
    this.group.visible = false;
  }

  get strides() { return this.gait.strides; }

  /** The head would be in the way of its own eyes, so it is left out of the picture there. Its shadow stays. */
  showHead(on: boolean) {
    if (on === this.headShown) return;
    this.headShown = on;
    for (const h of this.head) h.mesh.material = on ? h.look : UNSEEN;
  }

  /** `ground` gives the height at a place on the map. */
  update(dt: number, w: { x: number; y: number; z: number; heading: number; tilt: number; speed: number; vx: number; vz: number }, ground: (x: number, z: number) => number) {
    const g = this.gait, s = Math.sin(w.heading), c = Math.cos(w.heading), near = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));
    g.time += dt;
    g.going = near(g.going, Math.min(1, w.speed / 0.9), 9);
    g.run = near(g.run, Math.max(0, Math.min(1, (w.speed - 2.4) / 1.6)), 6);
    if (w.speed > 0.15) {
      g.strides += (w.speed * dt) / strideLength(w.speed);
      const l = Math.hypot(w.vx, w.vz) || 1;
      g.dir.x = near(g.dir.x, (w.vx * c - w.vz * s) / l, 10); g.dir.z = near(g.dir.z, (w.vx * s + w.vz * c) / l, 10);
    }
    g.down = Math.max(0, -w.tilt);
    // A little behind the eyes, as a chest is.
    const back = 0.12, x = w.x - s * back, z = w.z - c * back;
    this.group.position.set(x, w.y, z);
    this.group.rotation.y = w.heading;
    const p = walk(g, (u, v) => ground(x + u * c + v * s, z - u * s + v * c) - w.y);
    this.body.set(p, p.legs, p.arms);
  }
}
