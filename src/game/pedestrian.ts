// People on foot: how they walk, run, stand about and look round. Used for passers-by and for the rider off the bike.
import { named } from '../draw/kinds';
import { underSole } from '../world/contact';
import * as THREE from 'three';
import { glance, joint } from './body';
import { mounting, shifted } from './mount';
import { CHEST, FORE, HEAD, joints, type Joints, type Look, Person, SHIN, type Stance, THIGH, UPPER } from './person';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t, step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;

/** What makes one person's walk their own; 1 is usual, and the lean is in radians. */
export interface Manner { sway: number; swing: number; bounce: number; lean: number; /** The hand on a strap, as in their looks. */ hold?: 'left' | 'right'; toes: number; /** Moment of their first glance, seconds. */ from: number; /** The arm that a bag on the shoulder keeps still. */ quiet?: 'left' | 'right' }
const USUAL: Manner = { sway: 1, swing: 1, bounce: 1, lean: 0, toes: 0.10, from: 0 };

export interface Gait {
  /** Strides taken so far; one is a step with each foot. The left heel lands at whole numbers. */
  strides: number;
  /** 0 standing, 1 walking or running; and 0 walking to 1 running. */
  going: number; run: number;
  /** Direction of travel, as x (left) and z (ahead) for someone facing ahead. */
  dir: { x: number; z: number };
  /** Seconds, and how far down the head looks. */
  time: number; down: number;
  /** Metres in one stride at this speed. */
  stride?: number;
  /** How far each foot is from where an even gait would have it, left first: what keeps a planted foot in its place. */
  shift?: { x: number; z: number }[];
  /** Height under each foot, where it does not simply follow the ground, and how far it is lifted beyond its usual step; turn of the shoe against the body. */
  floor?: (number | null)[]; raise?: number[]; twist?: number[];
}

/** Metres covered in one stride. `side` is how much of the way is sideways, where nobody takes more than short quick steps. */
export const strideLength = (speed: number, side = 0) => (speed < 2 ? 0.76 + 0.49 * speed : mix(1.74, 2.7, Math.min(1, (speed - 2) / 2.8))) * (1 - 0.55 * side * side);
const stance = (run: number) => mix(0.59, 0.36, run);

/** Curves through values spread evenly over 0 to 1. */
const curve = (v: readonly number[], t: number) => { const n = v.length - 1, x = Math.max(0, Math.min(n - 1e-6, t * n)), i = Math.floor(x), u = x - i, a = v[Math.max(0, i - 1)], b = v[i], c = v[i + 1], d = v[Math.min(n, i + 2)]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };
/**
 * How a leg swings through at a walk, from toe-off to heel strike, in degrees: thigh against the vertical, bend of the knee, and sole (toes down is positive).
 * The usual course of these in walking adults: the knee bends most just after the toes leave and the shin swings out ahead before the heel lands.
 */
const SWING = { thigh: [-14, -7, 2, 11, 18, 23, 26, 27, 26, 25, 23], knee: [40, 51, 59, 62, 59, 51, 39, 26, 14, 7, 5], sole: [58, 67, 64, 53, 38, 21, 5, -8, -16, -20, -19.5] };
const HIP = 0.944, SOLE_BACK = 0.135, SOLE_UP = 0.076, REACH = 0.42, BACK = 0.035, MIDDLE = 0.072 - BACK; // height of the hip; ankle behind and above the ball of the foot; half the ground covered in a step at an ordinary pace, how far behind the body the middle of that is, and its place
const SWUNG = (() => {
  const N = 24, raw = Array.from({ length: N + 1 }, (_, k) => {
    const t = k / N, d = Math.PI / 180, a = curve(SWING.thigh, t) * d, b = a - curve(SWING.knee, t) * d, r = curve(SWING.sole, t) * d;
    return { z: THIGH * Math.sin(a) + SHIN * Math.sin(b) - SOLE_UP * Math.sin(r) + SOLE_BACK * Math.cos(r), y: HIP - THIGH * Math.cos(a) - SHIN * Math.cos(b) - SOLE_UP * Math.cos(r) - SOLE_BACK * Math.sin(r) - 0.014 - 0.18 * Math.max(0, Math.sin(-r)) - 0.07 * Math.sin(Math.max(0, r - 0.5)) };
  }), first = raw[0], last = raw[N], e0 = -1 - (first.z - MIDDLE) / REACH, e1 = 1 - (last.z - MIDDLE) / REACH;
  // It must leave and meet the ground exactly where the standing foot does.
  return { along: raw.map((q, k) => (q.z - MIDDLE) / REACH + e0 + (e1 - e0) * step(0, 1, k / N)), lift: raw.map((q, k) => { const t = k / N; return Math.max(0.016 * Math.sin(Math.PI * t), (0.060 * Math.sin(Math.max(0, curve(SWING.sole, t) * Math.PI / 180)) + 0.012) * step(0, 0.16, t) * step(0.9, 0.6, t), q.y - first.y * (1 - step(0, 0.5, t)) - last.y * step(0.5, 1, t)); }) };
})();

/** A foot at one moment: how far ahead as a share of its reach, height of its ball, and the angle of the sole (toes down is positive). */
function foot(phase: number, run: number) {
  const p = phase - Math.floor(phase), S = stance(run), off = mix(1.02, 1.0, run), strike = mix(-0.34, -0.06, run);
  if (p < S) {
    // The heel lands, the sole slaps down, the heel leaves again and the foot rolls off over the toes.
    const flat = mix(0.11, 0.05, run), up = mix(0.30, 0.14, run);
    return { along: 1 - (2 * p) / S, lift: 0, toe: p < flat ? strike * (1 - step(0, flat, p)) : p > up ? off * ((p - up) / (S - up)) ** mix(2.6, 1.9, run) : 0 };
  }
  // Walking, the leg swings as people's do; running, it starts and ends as fast as the ground goes by, so it neither jerks nor stops.
  const t = (p - S) / (1 - S), m = (-2 * (1 - S)) / S, t2 = t * t, t3 = t2 * t;
  const leap = { along: -(2 * t3 - 3 * t2 + 1) + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) + (t3 - t2) * m, lift: Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 2 * 0.05 + 0.17 * Math.sin(Math.PI * t) + 0.12 * Math.sin(Math.PI * t) ** 3 * (1 - t), toe: mix(off + 0.12 * Math.sin(Math.PI * Math.min(1, t * 3)), strike, step(0.02, 0.86, t)) };
  return { along: mix(curve(SWUNG.along, t), leap.along, run), lift: mix(curve(SWUNG.lift, t), leap.lift, run), toe: mix(curve(SWING.sole, t) * Math.PI / 180, leap.toe, run) };
}

/** Where a foot of an even gait is, seen from the body, and where it is in its step. */
function tread(g: Gait, i: number, toes = USUAL.toes) {
  const { going: a, run } = g, side = i ? -1 : 1, f = foot(g.strides + i * 0.5, run), reach = ((g.stride ?? strideLength(mix(1.5, 4.8, run))) * stance(run) / 2) * a;
  return { side, f, x: side * mix(0.128 + toes * 0.1, mix(mix(0.088, 0.070, run), 0.20, g.dir.x * g.dir.x), a) + g.dir.x * f.along * reach, z: 0.072 + 0.03 * (1 - a) * side + g.dir.z * (f.along * reach - mix(BACK, 0.035, run) * a) };
}

/** Bend of the knee while the foot is on the ground at a walk, degrees, from heel strike to toe-off: it gives a little as it takes the weight, is nearly straight again as the body passes over, and bends for the swing. */
const STANCE = [2, 18, 24, 22, 20, 14, 12, 8, 12, 22, 45]; // what the hips are asked for; drawn, the knee has about 9 degrees at landing, 19 under the load and 8 as the body passes over
/**
 * Height of the hips through a step at a walk, as mean and two waves [cos, sin, cos, sin]: what the knee of the leg that carries asks for. Set by hand instead, it was
 * too low for a heel that lands with the toes up, and everybody walked with bent knees.
 */
const heights = new Map<number, number[]>();
function carried(stride: number, ball: readonly [number, number], heel: readonly [number, number], out: number): number[] {
  const key = Math.round(stride * 50), had = heights.get(key); if (had) return had; const N = 24, S = stance(0), f = [0, 0, 0, 0, 0];
  const from = (p: number) => {
    const q = foot(p, 0), r = q.toe, tip = Math.max(0, r - 0.5), long = Math.sqrt(THIGH * THIGH + SHIN * SHIN + 2 * THIGH * SHIN * Math.cos((curve(STANCE, p / S) * Math.PI) / 180));
    const z = 0.072 + (q.along * stride * S) / 2 - BACK + 0.07 * (1 - Math.cos(tip)) + heel[1] * Math.cos(r) + heel[0] * Math.sin(r) - 0.011 * Math.cos(TAU * p), y = ball[1] + 0.18 * Math.max(0, Math.sin(-r)) + 0.07 * Math.sin(tip) + heel[0] * Math.cos(r) - heel[1] * Math.sin(r);
    return y + Math.sqrt(Math.max(0.3, long * long - z * z - out * out));
  };
  for (let k = 0; k < N; k++) { const s = k / N / 2, w = step(0, S - 0.5, s), h = s < S - 0.5 ? mix(from(s + 0.5), from(s), w) : from(s); f[0] += h / N; [1, 2].forEach((n) => { f[n * 2 - 1] += (2 * h * Math.cos(TAU * n * 2 * s)) / N; f[n * 2] += (2 * h * Math.sin(TAU * n * 2 * s)) / N; }); }
  heights.set(key, f); return f;
}

/** Joints of someone walking, with `ground` giving the height under each foot relative to the body. */
export function walk(g: Gait, ground: (x: number, z: number) => number = () => 0, j: Joints = REST, m: Manner = USUAL) {
  const { going: a, run } = g, breath = Math.sin(g.time * mix(1.5, 4.2, run * a)), wave = (at: number, times = 1) => Math.cos(TAU * times * (g.strides - at)), at = (v: readonly [number, number, number], s = 1) => V(v[0] * s, v[1], v[2]);
  const BALL = at(j.ball), HEEL = at(j.ankle).sub(BALL);
  const feet = [0, 1].map((i) => {
    const t = tread(g, i, m.toes), { side, f } = t, x = t.x + (g.shift?.[i].x ?? 0), z = t.z + (g.shift?.[i].z ?? 0), on = (u: number, w: number) => Math.max(-0.32, Math.min(0.32, ground(u, w)));
    const roll = f.toe * a * Math.max(-0.4, g.dir.z + 0.15 * Math.abs(g.dir.x)), up = g.floor?.[i], y = up ?? on(x, z), rise = on(x, z - 0.17) - y, slope = up != null || Math.abs(rise) > 0.09 ? 0 : Math.atan2(rise, 0.17), toe = roll + slope * (1 - Math.min(1, f.lift * 12)), yaw = side * m.toes * mix(1.6, 1, a) + (g.twist?.[i] ?? 0);
    // Toes up, the shoe rests on its heel; toes down, on its ball.
    const tip = Math.max(0, roll - 0.5) * (1 - run); // at the very end it rolls over the tip of the toes, and the ball leaves the ground too
    const shoe = V(x, y + BALL.y + f.lift * a + (g.raise?.[i] ?? 0) + 0.180 * Math.max(0, Math.sin(-roll)) + 0.07 * Math.sin(tip), z + 0.07 * (1 - Math.cos(tip)));
    return { side, toe, tip, yaw, y, shoe, ankle: HEEL.clone().setX(HEEL.x * side).applyEuler(new THREE.Euler(toe, yaw, 0, 'YXZ')).add(shoe) };
  });
  // Standing, the weight rests on one leg for a while and then on the other.
  const weight = (1 - a) * Math.tanh(4 * Math.sin((g.time + m.from) * 0.42)), low = Math.min(feet[0].y, feet[1].y), rise = carried(g.stride ?? strideLength(1.5), [0, j.ball[1]], [HEEL.y, HEEL.z], 0.03), t2 = TAU * 2 * g.strides, much = Math.min(1.1, m.bounce);
  // The body is lowest with both feet on the ground and highest over the straight leg; running, highest in the air.
  const amble = rise[0] + much * (rise[1] * Math.cos(t2) + rise[2] * Math.sin(t2) + rise[3] * Math.cos(2 * t2) + rise[4] * Math.sin(2 * t2)), jog = 0.900 - 0.032 * wave(0.17, 2);
  let height = mix(0.957 - 0.004 * Math.abs(weight), mix(amble, jog, run), a) + low * 0.9;
  const q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), lean = a * (mix(0.050, 0.15, run) * g.dir.z + m.lean);
  // Over the standing leg goes the weight, while the other hip drops a little and swings ahead with its leg.
  const sway = a * m.sway * (1 - 0.5 * run), pelvis = q(lean * 0.45 + 0.02, -0.120 * a * m.swing * wave(0.01) * mix(1, 0.8, run) * g.dir.z, 0.074 * sway * wave(0.20) + 0.055 * weight), hipsAt = () => V(0.025 * sway * wave(0.29) + 0.030 * weight, height, -0.006 * a * wave(0.08, 2));
  const stand = (hips: THREE.Vector3) => feet.map((f) => {
    const hip = V(j.hip[0] * f.side, 0, j.hip[2]).applyQuaternion(pelvis).add(hips), pole = V(f.side * 0.05 + 0.6 * Math.sin(f.yaw), 0.05, 1);
    return { hip, knee: joint(hip, f.ankle, THIGH, SHIN, pole), ankle: f.ankle, shoe: f.shoe, toe: f.toe, tip: f.tip, yaw: f.yaw, side: f.side };
  });
  let hips = hipsAt(), legs = stand(hips);
  // On steep ground the knees bend until both feet reach.
  for (let i = 0; i < 6; i++) { const over = Math.max(...legs.map((l) => l.hip.distanceTo(l.ankle))) - 0.8785; if (over <= 0) break; height -= over * 1.12 + 0.0005; hips = hipsAt(); legs = stand(hips); }
  // Shoulders turn against the hips. The head nods a little with each step and follows the shoulders slightly, but looks where they go, or about.
  const turn = 0.140 * a * m.swing * wave(0.03) * mix(1, 1.15, run) * g.dir.z, tip = -0.042 * sway * wave(0.22) - 0.035 * weight, chest = q(lean + 0.010 * breath + 0.018 * a * wave(0.06, 2), turn, tip), spine = pelvis.clone().slerp(chest, 0.5);
  const look = glance(g.time + m.from), idle = 1 - 0.45 * a, gaze = run > 0.3 || g.down > 0 ? 0 : 1, nod = 0.024 * a * wave(0.12, 2), head = q(0.03 + g.down * 0.7 + look.down * 0.55 * gaze + nod, look.turn * (0.8 + idle * 0.5) * gaze + 0.13 * turn, -0.07 * look.turn * gaze + 0.45 * tip), neck = chest.clone().slerp(head, 0.45);
  const chain: Stance['trunk'] = [{ at: hips, turn: pelvis }], P = [at(j.hip, 0), at(j.waist), at(j.chest), at(j.neck), at(j.head)];
  [spine, chest, neck, head].forEach((turn, i) => { const o = chain[i]; chain.push({ at: P[i + 1].clone().sub(P[i]).applyQuaternion(o.turn).add(o.at), turn }); });
  const body = chain[CHEST], arms = [1, -1].map((side) => {
    // Each arm goes with the opposite leg, bends as it comes forward and trails a little behind the shoulder; running bends the elbows.
    // The shoulder itself slides forward and up on the ribs with its arm.
    const s = -side * wave(0.03) * g.dir.z, slide = V(0, 0.007 * Math.abs(s) - 0.003, 0.020 * s).multiplyScalar(a * m.swing * (m.quiet === (side > 0 ? 'left' : 'right') ? 0.4 : 1)), shoulder = at(j.shoulder, side).sub(P[CHEST]).add(slide).applyQuaternion(body.turn).add(body.at), late = -side * wave(0.09) * g.dir.z, calm = m.quiet === (side > 0 ? 'left' : 'right') ? 1 - run : 0, w = a * m.swing * (1 - 0.7 * calm);
    if (j.grip && m.hold === (side > 0 ? 'left' : 'right')) {
      // The strap lies across the palm, so the wrist stays behind and outside it.
      const strap = at(j.grip, side).sub(P[CHEST]), from = at(j.shoulder, side).sub(P[CHEST]), u = V(-side * 0.5, 0.35, 0.8).normalize(); let hand = strap, elbow = from;
      for (let k = 0; k < 4; k++) { hand = strap.clone().addScaledVector(u, -0.088).addScaledVector(V(1, 0, 0).addScaledVector(u, -u.x).normalize(), side * 0.024); elbow = joint(from, hand, UPPER, FORE, V(side, -0.9, -0.1)); u.copy(hand).sub(elbow).normalize(); }
      return { shoulder, elbow: elbow.applyQuaternion(body.turn).add(body.at), hand: hand.applyQuaternion(body.turn).add(body.at) };
    }
    const fore = mix(0.02 + 0.015 * breath * (1 - a) + w * (0.27 * s - 0.075), -0.10 + 0.62 * s, run * a), bend = mix(0.20 + w * (0.12 + 0.20 * late), 1.62 + 0.25 * late, run * a), out = side * mix(0.115 + 0.02 * weight * side, 0.16, run * a);
    const across = -side * 0.02 - side * 0.05 * Math.max(0, late) * a * (1 - calm) - side * 0.30 * run * a * (0.5 + 0.5 * late);
    const elbow = V(Math.sin(out + side * 0.07 * calm), -Math.cos(fore), Math.sin(fore)).normalize().multiplyScalar(UPPER).applyQuaternion(body.turn).add(shoulder), hand = V(out * 0.35 + across, -Math.cos(fore + bend), Math.sin(fore + bend)).normalize().multiplyScalar(FORE).applyQuaternion(body.turn).add(elbow);
    return { shoulder, elbow, hand, wrist: 0.10 * late * a * (1 - run) };
  });
  return { trunk: chain, legs, arms };
}
const REST = joints(0);

export class Pedestrian {
  readonly group = new THREE.Group();
  readonly body: Person;
  private gait: Gait = { strides: 0, going: 0, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 };
  private manner: Manner;
  private headShown = true;
  private down = [false, false];
  private worn: THREE.Object3D[] = [];
  /** The dark under each shoe, left first. */
  private soles = [underSole(), underSole()];
  private near = true;

  /** `gear` is a helmet and glasses, placed as on the rider; it is copied. */
  constructor(look: Look, manner: Manner = USUAL, gear?: THREE.Object3D) {
    this.manner = { ...manner, hold: look.hold }; this.body = new Person(look); this.gait.strides = (manner.from * 0.37) % 1;
    if (gear) { const g = gear.clone(); this.body.wear(g); this.worn.push(g); }
    this.group.add(this.body.group, ...this.soles);
    this.group.visible = false;
  }

  get strides() { return this.gait.strides; }
  /** How far the head is from its middle place in the stride, in metres to the left and up: what the eyes feel of the walk. */
  readonly bob = { x: 0, y: 0 };
  private level = 0;
  /** Places are counted from elsewhere now. */
  shift(dx: number, dz: number) { for (const p of this.planted) if (p) { p.x += dx; p.z += dz; } }
  private planted: ({ x: number; z: number; heading: number } | null)[] = [null, null];
  private moving = false;
  /** Standing, the one step being taken to bring a foot under the body: which foot, how far along, and from where. */
  private putting: { i: number; k: number; x: number; z: number; heading: number } | null = null;
  /** Called when a foot takes the ground: place, direction of the shoe, which foot, and how fast they go. */
  onStep?: (x: number, z: number, heading: number, side: number, speed: number) => void;
  /** Metres from the viewer, for how finely they are drawn. */
  distance(d: number) { this.body.distance(d); this.near = d < 40; }

  /** The head would be in the way of its own eyes, so it is left out of the picture there. Its shadow stays. */
  showHead(on: boolean) {
    if (on === this.headShown) return;
    this.headShown = on; this.body.headless(!on);
    for (const w of this.worn) w.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const m = o.userData as { look?: THREE.Material | THREE.Material[] }; m.look ??= o.material; o.material = on ? m.look : UNSEEN; });
  }

  /** How far from its usual place a foot in the air should land, so that the whole sole finds room on a step. */
  private landing(g: Gait, i: number, phase: number, w: { speed: number; vx: number; vz: number; heading: number }, x: number, z: number, size: number, under: (u: number, v: number) => number) {
    const s = Math.sin(w.heading), c = Math.cos(w.heading), left = ((1 - phase) * g.stride! * size) / Math.max(0.3, w.speed) / size, t = tread({ ...g, strides: i * 0.5 }, i, this.manner.toes);
    const u = t.x + (w.vx * c - w.vz * s) * left, v = t.z + (w.vx * s + w.vz * c) * left, y = under(u, v), heel = under(u, v - 0.17) - y, toe = under(u, v + 0.09) - y;
    if (Math.abs(heel) < 0.09 && Math.abs(toe) < 0.09) return { x: 0, z: 0 };
    for (const d of [0.05, -0.05, 0.1, -0.1, 0.15, -0.15]) { const q = under(u, v + d); if (Math.abs(under(u, v + d - 0.17) - q) < 0.09 && Math.abs(under(u, v + d + 0.09) - q) < 0.09) return { x: 0, z: d }; }
    return { x: 0, z: toe > 0.09 ? -0.06 : heel > 0.09 ? 0.09 : 0 };
  }

  /** Getting on or off a bike that stands at `b`: `t` is how far off they are, and `left` and `ahead` where they stand afterwards. */
  mount(dt: number, t: number, b: { x: number; y: number; z: number; heading: number }, left: number, ahead: number, ground: (x: number, z: number) => number) {
    const g = this.gait, s = Math.sin(b.heading), c = Math.cos(b.heading), under = (u: number, v: number) => ground(b.x + u * c + v * s, b.z + v * c - u * s) - b.y;
    g.time += dt; g.going = g.run = g.down = 0; g.shift = g.floor = g.raise = g.twist = undefined; this.planted = [null, null]; this.putting = null; this.moving = false;
    const y = under(left, ahead), end = shifted(walk(g, (u, v) => under(left + u, ahead + v) - y, this.body.rest, this.manner), V(left, y, ahead));
    this.group.position.set(b.x, b.y, b.z); this.group.rotation.y = b.heading; this.body.set(mounting(t, end, this.body.rest, under)); for (const o of this.soles) o.visible = false;
  }

  /** `ground` gives the height at a place on the map. */
  update(dt: number, w: { x: number; y: number; z: number; heading: number; tilt: number; speed: number; vx: number; vz: number }, ground: (x: number, z: number) => number) {
    const g = this.gait, s = Math.sin(w.heading), c = Math.cos(w.heading), size = this.body.size, near = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-dt * rate));
    g.time += dt;
    g.going = near(g.going, Math.min(1, w.speed / 0.5), 7);
    g.run = near(g.run, Math.max(0, Math.min(1, (w.speed - 2.4) / 1.6)), 6);
    // Someone who sets off lifts a foot that stands under them, so the walk begins in the middle of a step.
    const was = this.moving; this.moving = w.speed > (was ? 0.2 : 0.3);
    if (this.moving && !was) { const f = g.strides - Math.floor(g.strides); g.strides += (f < 0.5 ? 0.28 : 0.78) - f; this.putting = null; }
    if (this.moving) {
      g.strides += (w.speed * dt) / (strideLength(w.speed, g.dir.x) * size);
      const l = Math.hypot(w.vx, w.vz) || 1;
      g.dir.x = near(g.dir.x, (w.vx * c - w.vz * s) / l, 10); g.dir.z = near(g.dir.z, (w.vx * s + w.vz * c) / l, 10);
    }
    g.down = Math.max(0, -w.tilt);
    // A little behind the eyes, as a chest is.
    const back = 0.12, x = w.x - s * back, z = w.z - c * back;
    this.group.position.set(x, w.y, z);
    this.group.rotation.y = w.heading;
    // A foot on the ground stays where it was put, whatever the body does meanwhile; one in the air makes up for it.
    // All this in the body's own measure, which `size` turns into metres.
    g.stride = strideLength(w.speed, g.dir.x); g.shift ??= [{ x: 0, z: 0 }, { x: 0, z: 0 }]; g.floor ??= [null, null]; g.raise ??= [0, 0]; g.twist ??= [0, 0];
    const under = (u: number, v: number) => (ground(x + (u * c + v * s) * size, z + (v * c - u * s) * size) - w.y) / size, turned = (h: number) => Math.atan2(Math.sin(h - w.heading), Math.cos(h - w.heading));
    const taken = this.moving ? (w.speed * dt) / (g.stride * size) : 0, long = stance(g.run);
    for (const i of [0, 1]) {
      const t = tread(g, i, this.manner.toes), h = g.shift[i], phase = (g.strides + i * 0.5) % 1;
      const u = (t.x + h.x) * size, v = (t.z + h.z) * size, here = () => ({ x: x + u * c + v * s, z: z - u * s + v * c, heading: w.heading + g.twist![i] });
      const keep = (at: { x: number; z: number; heading: number }) => { const dx = at.x - x, dz = at.z - z; h.x = (dx * c - dz * s) / size - t.x; h.z = (dx * s + dz * c) / size - t.z; g.twist![i] = Math.max(-0.6, Math.min(0.6, turned(at.heading))); };
      let lifted = 0;
      if (!this.moving) {
        // Standing: both feet stay, and one that is out of place takes a step, never both at once.
        const at = this.planted[i] ??= here(), home = { x: x + (t.x * c + t.z * s) * size, z: z + (t.z * c - t.x * s) * size }, off = Math.hypot(at.x - home.x, at.z - home.z), p = this.putting;
        if (!p && (off > 0.07 || Math.abs(turned(at.heading)) > 0.4 || was)) {
          const air = phase >= long;
          if (off > 0.02 && (!was || air)) this.putting = { i, k: 0, ...at };
        } else if (p?.i === i) {
          p.k = Math.min(1, p.k + dt / 0.36); const e = p.k * p.k * (3 - 2 * p.k); lifted = 0.045 * Math.sin(Math.PI * p.k);
          at.x = p.x + (home.x - p.x) * e; at.z = p.z + (home.z - p.z) * e; at.heading = p.heading - turned(p.heading) * e;
          if (p.k === 1) { this.putting = null; this.onStep?.(at.x, at.z, w.heading, t.side, 0.6); }
        }
        this.down[i] = true; keep(at);
      } else if (phase < long) {
        const at = this.planted[i] ??= here();
        if (phase <= taken * 1.5 && !this.down[i]) { this.down[i] = true; this.onStep?.(at.x, at.z, w.heading, t.side, w.speed); }
        keep(at); const far = Math.hypot(h.x, h.z); if (far > 0.3) { h.x *= 0.3 / far; h.z *= 0.3 / far; this.planted[i] = null; }
      } else {
        this.planted[i] = null; this.down[i] = false; const k = Math.min(1, taken / Math.max(0.02, 0.92 - phase)), to = this.landing(g, i, phase, w, x, z, size, under);
        h.x += (to.x - h.x) * k; h.z += (to.z - h.z) * k; g.twist[i] -= g.twist[i] * k;
      }
      g.raise[i] = lifted || Math.max(0, g.raise[i] - dt * 0.4);
      // On steps the foot rises over the edge ahead of it before it gets there, and comes down on the tread.
      const a = t.x + h.x, b = t.z + h.z, y = under(a, b), air = this.moving ? phase >= long : lifted > 0, reach = 0.15 * Math.min(1, Math.max(0, (0.97 - phase) * 6)), next = air ? Math.max(y, under(a + g.dir.x * reach, b + g.dir.z * reach)) : y, now = g.floor[i], limit = (q: number) => Math.max(-0.42, Math.min(0.42, q));
      if (now == null ? next - y > 0.09 || Math.abs(under(a, b - 0.17) - y) > 0.09 : air || Math.abs(now - y) > 0.004 || Math.abs(under(a, b - 0.17) - y) > 0.09) g.floor[i] = limit((now ?? y) + (next - (now ?? y)) * (1 - Math.exp(-dt * (air ? 20 : 45)))); else g.floor[i] = null;
    }
    const pose = walk(g, under, this.body.rest, this.manner), head = pose.trunk[HEAD].at; this.body.set(pose);
    // It shrinks away under a foot that rises, and is back before the heel lands.
    pose.legs.forEach((l, i) => { const o = this.soles[i], y = under(l.shoe.x, l.shoe.z), k = Math.max(0, 1 - Math.max(0, l.shoe.y - this.body.rest.ball[1] - y) / 0.09); o.visible = this.near && k > 0.02; if (!o.visible) return; o.position.set(l.shoe.x * size, y * size, l.shoe.z * size); o.rotation.set(-Math.atan2(y - under(l.shoe.x, l.shoe.z - 0.17), 0.17), l.yaw, 0, 'YXZ'); o.scale.setScalar(size * k); });
    // Its slow part is the ground and the pace, not the stride.
    this.level = this.level ? near(this.level, head.y, 2.5) : head.y; this.bob.x = near(this.bob.x, head.x * g.going, 25); this.bob.y = near(this.bob.y, (head.y - this.level) * g.going, 25);
    // Eyes go ahead of the head when it turns, and blink now and then.
    const now = glance(g.time + this.manner.from), next = glance(g.time + this.manner.from + 0.16), lids = ((g.time + this.manner.from) * 0.27 + 0.13 * Math.sin(g.time * 0.61)) % 1, eye = this.body.material.userData.own.uEye.value as THREE.Vector3, most = (v: number) => Math.max(-0.42, Math.min(0.42, v));
    eye.set(Math.max(0, 1 - Math.abs(lids - 0.5) / 0.022), most((next.turn - now.turn) * 3.5), most((now.down - next.down) * 2.5));
  }
}
const UNSEEN = named(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), 'unseen');
