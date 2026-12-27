// Getting off the bike and on again: a foot down, a leg over the saddle, a step aside; and the same the other way round.
import * as THREE from 'three';
import { armOf, joint, leg, OVER, posture } from './body';
import { CHEST, FORE, HEAD, type Joints, NECK, PELVIS, SHIN, SPINE, type Stance, THIGH, UPPER } from './person';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Seconds from the pedals to standing beside the bike. */
export const MOUNT_TIME = 1.2;
/** How far off someone is who sits on the bike with a foot on the ground. */
export const FOOT_DOWN = 0.16;
/** Where someone who got off stands, left of the bike's middle and ahead of it, metres. */
export const ASIDE = { left: 0.62, ahead: -0.14 };

/** The right ankle on its way round the back of the saddle: when, and where. */
const ROUND: [number, THREE.Vector3][] = [[FOOT_DOWN, V(-0.150, 0.40, 0.02)], [0.27, V(-0.270, 0.76, -0.42)], [0.37, V(-0.190, 1.11, -0.75)], [0.51, V(0.090, 1.10, -0.80)], [0.65, V(0.330, 0.66, -0.60)], [0.82, V(0.440, 0.115, -0.28)]];
const PATH = new THREE.CatmullRomCurve3(ROUND.map((r) => r[1]), false, 'centripetal');
function round(t: number) { let i = 0; while (i < ROUND.length - 2 && ROUND[i + 1][0] < t) i++; return PATH.getPoint((i + Math.max(0, Math.min(1, (t - ROUND[i][0]) / (ROUND[i + 1][0] - ROUND[i][0])))) / (ROUND.length - 1)); }

/**
 * Where the joints of the trunk of `person.ts` lie in the rider of `body.ts` as sculpted, and how far each of its bones is bent forward there. A back bent over the bars is longer than one held upright,
 * so the joints move apart as well. Off by a little, the whole upper body jumps when the one takes the place of the other.
 */
const SEATED: [at: THREE.Vector3, bent: number][] = [[V(0, 0.985, -0.225), 0.24], [V(0, 1.089, -0.165), 0.62], [V(0, 1.212, -0.056), 0.93], [V(0, 1.407, 0.178), 0.30], [V(0, 1.479, 0.196), 0]];

/**
 * Joints of someone getting off, seen from the bike: `t` runs from 0, sitting with both feet on the pedals, to 1, standing as in `end`.
 * `ground` gives the height under a foot.
 */
export function mounting(t: number, end: Stance, j: Joints, ground: (left: number, ahead: number) => number = () => 0): Stance {
  const down = ease(0, FOOT_DOWN, t), swing = ease(FOOT_DOWN, 0.92, t), off = ease(0.60, 1, t), p = posture({ angle: Math.PI, effort: 0, hard: 0, stand: 0, steer: 0, lean: 0, time: 0, breaths: 0, down });
  const tilt = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -OVER * down), pitch = (m: THREE.Matrix4, by: number) => tilt.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(m.clone().extractRotation(m))).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), by));
  const at = (a: readonly number[], s = 1) => V(a[0] * s, a[1], a[2]), HEEL = at(j.ankle).sub(at(j.ball));
  // The weight goes over the left foot while the other leg swings, then between both.
  const hips = V(0, 0.985, -0.225).applyMatrix4(p.hips).applyQuaternion(tilt), over = V(0.175, 0.948 + ground(0.275, 0.05), -0.10), bow = 0.16 * Math.sin(Math.PI * ease(FOOT_DOWN, 0.78, t));
  hips.lerp(over, ease(FOOT_DOWN, 0.40, t)).add(V(0.17 * ease(0.40, 0.78, t), 0, -0.06 * ease(0.40, 0.78, t)));
  const up = 1 - 0.75 * ease(0.45, 0.85, t), of = [p.hips, p.hips, p.chest, p.chest, p.head], turns = of.map((m, i) => pitch(m, SEATED[i][1] * up)), fold = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), bow);
  for (const i of [PELVIS, SPINE, CHEST, NECK]) turns[i].slerp(end.trunk[i].turn, ease(0.45, 0.9, t)).multiply(fold); turns[HEAD].slerp(end.trunk[HEAD].turn, ease(0.4, 0.9, t));
  const joints_ = [at(j.hip, 0), at(j.waist), at(j.chest), at(j.neck), at(j.head)], trunk: Stance['trunk'] = [{ at: hips.lerp(end.trunk[PELVIS].at, off), turn: turns[PELVIS] }];
  const sat = SEATED.map(([v], i) => v.clone().applyMatrix4(i === 1 ? p.chest : i === 3 ? p.head : of[i]).applyQuaternion(tilt)), loose = ease(FOOT_DOWN, 0.5, t);
  for (let i = 1; i < 5; i++) trunk.push({ at: sat[i].clone().sub(sat[i - 1]).lerp(joints_[i].clone().sub(joints_[i - 1]).applyQuaternion(trunk[i - 1].turn), loose).add(trunk[i - 1].at), turn: turns[i] });

  const legs = [1, -1].map((side, i) => {
    const hip = V(j.hip[0] * side, 0, j.hip[2]).applyQuaternion(trunk[PELVIS].turn).add(trunk[PELVIS].at), on = leg(i ? 2 * Math.PI : Math.PI, side, p.hips), last = end.legs[i], pedal = on.ankle.clone().applyQuaternion(tilt);
    let ankle: THREE.Vector3, toe: number, pole = V(side * 0.08, 0.1, 1), yaw = 0;
    if (i) {
      const land = round(1), way = round(t); land.y += ground(land.x, land.z);
      ankle = pedal.lerp(way, ease(FOOT_DOWN, 0.27, t)); if (t > 0.70) ankle.lerp(land, ease(0.70, 0.82, t)); ankle.lerp(last.ankle, ease(0.85, 1, t));
      toe = on.toe * (1 - ease(FOOT_DOWN, 0.27, t)) + 0.75 * Math.sin(Math.PI * ease(FOOT_DOWN, 0.82, t)); pole = V(-0.15, 0.1, 1).lerp(V(-0.75, -0.15, 0.45), Math.sin(Math.PI * swing));
    } else {
      // Down beside the bike; at the end this foot steps aside.
      const step = ease(0.76, 1, t); ankle = pedal.lerp(V(0.275, HEEL.y + 0.016 + ground(0.275, 0.05), 0.01), down); ankle.x += 0.05 * Math.sin(Math.PI * down); ankle.lerp(last.ankle, step); ankle.y += 0.075 * Math.sin(Math.PI * step);
      toe = on.toe * (1 - down) + 0.25 * Math.sin(Math.PI * step); yaw = 0.2 * down;
    }
    toe += (last.toe - toe) * off; yaw += (last.yaw - yaw) * off;
    const v = ankle.clone().sub(hip), far = (THIGH + SHIN) * 0.998; if (v.length() > far) ankle = hip.clone().addScaledVector(v.normalize(), far);
    return { hip, knee: joint(hip, ankle, THIGH, SHIN, pole), ankle, shoe: ankle.clone().sub(HEEL.clone().setX(HEEL.x * side).applyEuler(new THREE.Euler(toe, yaw, 0, 'YXZ'))), toe, yaw };
  });
  const arms = [1, -1].map((side, i) => {
    // The right hand lets go as the leg comes round, the left one last.
    const held = armOf(p, side), shoulder = held.shoulder.applyQuaternion(tilt).sub(sat[CHEST]).lerp(at(j.shoulder, side).sub(at(j.chest)).applyQuaternion(trunk[CHEST].turn), loose).add(trunk[CHEST].at), bars = held.hand.applyQuaternion(tilt), free = i ? ease(0.36, 0.72, t) : ease(0.55, 0.90, t), last = end.arms[i];
    const hang = last.hand.clone().sub(last.shoulder).add(shoulder), hand = bars.lerp(hang, free), v = hand.clone().sub(shoulder), far = (UPPER + FORE) * 0.99; if (v.length() > far) hand.copy(shoulder).addScaledVector(v.normalize(), far);
    const bend = last.elbow.clone().sub(last.shoulder.clone().add(last.hand).multiplyScalar(0.5));
    return { shoulder, elbow: joint(shoulder, hand, UPPER, FORE, V(0.30 * side, -0.70, -0.45).lerp(bend.normalize(), free)), hand, wrist: (last.wrist ?? 0) * free };
  });
  return { trunk, legs, arms };
}
/** The same standing pose somewhere else. */
export const shifted = (s: Stance, by: THREE.Vector3): Stance => ({
  trunk: s.trunk.map((t) => ({ at: t.at.clone().add(by), turn: t.turn.clone() })), legs: s.legs.map((l) => ({ ...l, hip: l.hip.clone().add(by), knee: l.knee.clone().add(by), ankle: l.ankle.clone().add(by), shoe: l.shoe.clone().add(by) })),
  arms: s.arms.map((a) => ({ ...a, shoulder: a.shoulder.clone().add(by), elbow: a.elbow.clone().add(by), hand: a.hand.clone().add(by) })),
});
