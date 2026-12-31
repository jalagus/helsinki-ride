import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { legOf, trunkOf } from '../src/game/anatomy';
import { ARM, armOf, CRANK, CRANK_LEN, leg, posture, type Doing } from '../src/game/body';
import { passer } from '../src/game/passers';
import { strideLength, walk } from '../src/game/pedestrian';
import { mounting, shifted } from '../src/game/mount';
import { joints, Person } from '../src/game/person';
import { ball, sculpt } from '../src/game/sculpt';

describe('sculpt', () => {
  const g = sculpt((x, y, z) => ball(x, y, z, [0, 0, 0], [0.1, 0.1, 0.1]), [-0.12, -0.12, -0.12], [0.12, 0.12, 0.12], 0.01), p = g.attributes.position, i = g.index!;
  it('puts every point on the surface', () => {
    for (let k = 0; k < p.count; k++) expect(Math.hypot(p.getX(k), p.getY(k), p.getZ(k))).toBeCloseTo(0.1, 3);
  });
  it('is closed and faces outwards', () => {
    const edges = new Map<string, number>();
    let volume = 0;
    for (let t = 0; t < i.count; t += 3) {
      const v = [0, 1, 2].map((k) => i.getX(t + k)), [a, b, c] = v.map((k) => [p.getX(k), p.getY(k), p.getZ(k)]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      v.forEach((from, k) => { const to = v[(k + 1) % 3]; edges.set(`${from},${to}`, (edges.get(`${from},${to}`) ?? 0) + 1); });
    }
    for (const [e, n] of edges) { expect(n).toBe(1); expect(edges.has(e.split(',').reverse().join())).toBe(true); }
    expect(volume).toBeCloseTo((4 / 3) * Math.PI * 0.001, 4);
  });
});

describe('leg', () => {
  it('keeps bone lengths and foot on the pedal all the way round', () => {
    for (let a = 0; a < 6.3; a += 0.1) {
      const l = leg(a, 1);
      expect(l.hip.distanceTo(l.knee)).toBeCloseTo(0.45, 2);
      expect(l.knee.distanceTo(l.ankle)).toBeCloseTo(0.43, 2);
      expect(Math.hypot(l.shoe.y - 0.046 - CRANK.y, l.shoe.z + 0.05 - CRANK.z)).toBeCloseTo(CRANK_LEN, 3);
    }
  });
});

describe('the rest of the body', () => {
  const each = (f: (d: Doing) => void) => {
    for (const stand of [0, 0.5, 1]) for (const hard of [0, 1]) for (const effort of [0, 1]) for (const steer of [-0.5, -0.15, 0, 0.15, 0.5]) for (let k = 0; k < 24; k++)
      f({ angle: (k / 24) * Math.PI * 2, effort, hard, stand, steer, lean: steer, time: k * 1.7, breaths: k * 0.21 });
  };
  it('keeps the hands on the bars and the feet on the pedals', () => {
    each((d) => {
      const p = posture(d);
      for (const side of [1, -1]) {
        const a = armOf(p, side); expect(a.shoulder.distanceTo(a.hand), JSON.stringify(d)).toBeLessThan(ARM[0] + ARM[1]);
        const l = leg(d.angle, side, p.hips); expect(l.hip.distanceTo(l.ankle), JSON.stringify(d)).toBeLessThan(0.879);
      }
    });
  });
  it('lets the head nod with the pedals and look about, without jumps', () => {
    const at = (time: number, angle: number) => { const e = posture({ angle, effort: 1, hard: 0.2, stand: 0, steer: 0, lean: 0, time, breaths: time * 0.3 }).head.elements; return { turn: Math.atan2(e[8], e[10]), nod: Math.asin(-e[9]) }; };
    const nods = Array.from({ length: 40 }, (_, k) => at(3, k * 0.157).nod), looks = Array.from({ length: 1200 }, (_, k) => at(k / 20, 0));
    expect(Math.max(...nods) - Math.min(...nods)).toBeGreaterThan(0.03);
    expect(Math.max(...looks.map((l) => l.turn))).toBeGreaterThan(0.2); expect(Math.min(...looks.map((l) => l.turn))).toBeLessThan(-0.2);
    for (let k = 1; k < looks.length; k++) expect(Math.abs(looks[k].turn - looks[k - 1].turn)).toBeLessThan(0.14);
  });
  it('moves hips, chest and head with the pedals, the head least of all', () => {
    const turn = (part: 'hips' | 'chest' | 'head') => { let lo = 9, hi = -9; for (let k = 0; k < 40; k++) { const e = posture({ angle: k * 0.157, effort: 1, hard: 0.5, stand: 0, steer: 0, lean: 0, time: 0, breaths: 0 })[part].elements, z = Math.atan2(e[1], e[0]); lo = Math.min(lo, z); hi = Math.max(hi, z); } return hi - lo; };
    expect(turn('hips')).toBeGreaterThan(0.06); expect(turn('chest')).toBeGreaterThan(0.03); expect(turn('head')).toBeLessThan(turn('chest'));
  });
});

describe('someone on foot', () => {
  const at = (strides: number, run: number, going = 1, slope = 0) => walk({ strides, going, run, dir: { x: 0, z: 1 }, time: strides, down: 0 }, (_, z) => z * slope);
  it('keeps every limb its own length, on the flat and on a slope', () => {
    for (const slope of [-0.5, 0, 0.5]) for (const run of [0, 0.5, 1]) for (let s = 0; s < 1; s += 0.04) {
      const p = at(s, run, 1, slope);
      for (const l of p.legs) { expect(l.hip.distanceTo(l.ankle)).toBeLessThan(0.881); expect(l.hip.distanceTo(l.knee)).toBeCloseTo(0.45, 2); expect(l.knee.distanceTo(l.ankle)).toBeCloseTo(0.43, 1); }
      for (const a of p.arms) { expect(a.shoulder.distanceTo(a.elbow)).toBeCloseTo(0.285, 3); expect(a.elbow.distanceTo(a.hand)).toBeCloseTo(0.265, 3); }
    }
  });
  it('has a foot on the ground at every moment of a walk, and none sinks into it', () => {
    for (let s = 0; s < 1; s += 0.02) { const low = at(s, 0).legs.map((l) => l.shoe.y - 0.180 * Math.max(0, Math.sin(-l.toe))); expect(Math.min(...low)).toBeCloseTo(0.014, 3); }
  });
  it('lands on the heel and leaves over the toes', () => {
    expect(at(0.005, 0).legs[0].toe).toBeLessThan(-0.2); expect(at(0.25, 0).legs[0].toe).toBeCloseTo(0, 5); expect(at(0.6, 0).legs[0].toe).toBeGreaterThan(0.7);
  });
  it('does not slide: a planted foot goes back as fast as the body goes on', () => {
    const v = 1.5, dt = 0.02, step = (v * dt) / strideLength(v), a = at(0.2, 0).legs[0].shoe.z, b = at(0.2 + step, 0).legs[0].shoe.z;
    expect((a - b) / dt).toBeGreaterThan(v * 0.95); expect((a - b) / dt).toBeLessThan(v * 1.05);
  });
  it('moves smoothly: no joint jumps from one moment to the next', () => {
    for (const run of [0, 1]) for (let s = 0; s < 2; s += 0.01) {
      const p = at(s, run), q = at(s + 0.01, run);
      p.legs.forEach((l, i) => { for (const k of ['hip', 'knee', 'ankle'] as const) expect(l[k].distanceTo(q.legs[i][k]), `${k} at ${s}`).toBeLessThan(run ? 0.13 : 0.06); });
      expect(p.trunk[4].at.distanceTo(q.trunk[4].at)).toBeLessThan(0.02);
    }
  });
  it('keeps the head steadier than the hips', () => {
    const turn = (k: number) => { const a = Array.from({ length: 50 }, (_, i) => { const p = walk({ strides: i / 50, going: 1, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 }); return p.trunk[k].turn.y; }); return Math.max(...a) - Math.min(...a); };
    expect(turn(4)).toBeLessThan(turn(0) * 0.3);
  });
  it('is not stiff: head bobs, hips and shoulders turn against each other, and the shoulders move', () => {
    const all = Array.from({ length: 40 }, (_, i) => walk({ strides: i / 40, going: 1, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0, stride: strideLength(1.4) })), range = (f: (p: (typeof all)[number]) => number) => { const v = all.map(f); return Math.max(...v) - Math.min(...v); };
    const yaw = (q: THREE.Quaternion) => new THREE.Euler().setFromQuaternion(q, 'YXZ').y * 180 / Math.PI;
    expect(range((p) => p.trunk[4].at.y)).toBeGreaterThan(0.03); expect(range((p) => p.trunk[4].at.y)).toBeLessThan(0.06);
    expect(range((p) => yaw(p.trunk[0].turn))).toBeGreaterThan(10); expect(range((p) => yaw(p.trunk[2].turn) - yaw(p.trunk[0].turn))).toBeGreaterThan(22);
    expect(range((p) => p.arms[0].shoulder.z)).toBeGreaterThan(0.06);
  });
  it('stands still when not going anywhere', () => {
    const a = at(0.1, 0, 0), b = at(0.6, 0, 0); a.legs.forEach((l, i) => expect(l.shoe.distanceTo(b.legs[i].shoe)).toBeLessThan(0.001));
  });
});

describe('those who cycle to get somewhere', () => {
  it('need no shapes that the walkers do not have', async () => {
    vi.resetModules(); const a = await import('../src/game/person'), sa = await import('../src/game/sculpt'), who = await import('../src/game/passers');
    const all = Array.from({ length: 9 }, (_, k) => who.passer(k)[0]), stock = [who.kit('#ffffff'), all].flatMap((l) => [true, false].flatMap((over) => sa.record(() => a.dress([l].flat(), over))));
    expect(sa.record(() => who.TOWNIES.forEach((l) => new a.Person(l)))).toEqual([]);
    // Those left out on Low are made from a new stock when the quality is raised, and look the same.
    vi.resetModules(); const b = await import('../src/game/person'), sb = await import('../src/game/sculpt'); sb.stock(stock);
    expect(sb.record(() => { for (const done of b.redress([who.kit('#ffffff'), who.strolling, ...all, ...who.TOWNIES])) void done; }).length).toBe(stock.length);
    for (const l of [all[7], who.TOWNIES[2]]) { const [p, q] = [new a.Person(l), new b.Person(l)].map((o) => o.mesh.geometry.attributes.position.array); expect(q.length).toBe(p.length); expect(q.every((v, i) => v === p[i])).toBe(true); }
  }, 240_000);
});

describe('getting off the bike', () => {
  const end = walk({ strides: 0, going: 0, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 }), last = shifted(end, new THREE.Vector3(0.62, 0, -0.26)), j = joints(0), at = (t: number) => mounting(t, last, j);
  it('keeps limbs their length and moves without jumps, over the saddle and never through it', () => {
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const p = at(t), q = at(Math.min(1, t + 0.01));
      for (const l of p.legs) { expect(l.hip.distanceTo(l.ankle), `at ${t}`).toBeLessThan(0.881); expect(l.hip.distanceTo(l.knee)).toBeCloseTo(0.45, 2); }
      for (const a of p.arms) expect(a.shoulder.distanceTo(a.hand), `at ${t}`).toBeLessThan(0.551);
      p.legs.forEach((l, i) => { expect(l.ankle.distanceTo(q.legs[i].ankle), `foot ${i} at ${t}`).toBeLessThan(0.09); expect(l.knee.distanceTo(q.legs[i].knee), `knee ${i} at ${t}`).toBeLessThan(0.09); });
      const foot = p.legs[1].ankle; if (Math.abs(foot.x) < 0.09 && foot.z > -0.88 && foot.z < -0.2) expect(foot.y).toBeGreaterThan(1.0);
    }
  });
  it('ends as someone standing beside it', () => { const p = at(1); p.legs.forEach((l, i) => expect(l.ankle.distanceTo(last.legs[i].ankle)).toBeLessThan(0.002)); expect(p.trunk[4].at.distanceTo(last.trunk[4].at)).toBeLessThan(0.002); });
});

describe('sculpting ahead', () => {
  it('makes what a person needs, in the order they need it', async () => {
    vi.resetModules(); const a = await import('../src/game/person'), sa = await import('../src/game/sculpt'), looks = [passer(1)[0], passer(8)[0]], ahead = [false, true].flatMap((over) => sa.record(() => a.dress(looks, over)));
    vi.resetModules(); const b = await import('../src/game/person'), sb = await import('../src/game/sculpt'), used = sb.record(() => looks.forEach((l) => new b.Person(l)));
    const by = (l: typeof used) => { const m = new Map<string, number[]>(); for (const [k, s] of l) m.set(k, [...(m.get(k) ?? []), s.pos.length]); return [...m].sort(([p], [q]) => (p < q ? -1 : 1)); };
    expect(by(ahead)).toEqual(by(used));
  }, 240_000);
});

describe('someone\'s body', () => {
  const p = new Person({ ...passer(3)[0] }), g = p.mesh.geometry, v = new THREE.Vector3(), set = (s: number) => { p.set(walk({ strides: s, going: 1, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0 }, undefined, p.rest)); p.group.updateMatrixWorld(true); p.mesh.skeleton.update(); };
  it('gives every point bones that add up to one', () => {
    const w = g.attributes.skinWeight; for (let i = 0; i < w.count; i++) expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 4);
  });
  it('stays in one piece while walking, with the shoes on the ground', () => {
    for (const s of [0, 0.15, 0.3, 0.62, 0.8]) {
      set(s); let low = 9, high = -9; for (let i = 0; i < g.attributes.position.count; i += 7) { p.mesh.getVertexPosition(i, v); expect(Number.isFinite(v.x + v.y + v.z)).toBe(true); low = Math.min(low, v.y); high = Math.max(high, v.y); }
      expect(low, `at ${s}`).toBeGreaterThan(-0.035); expect(low, `at ${s}`).toBeLessThan(0.015); expect(high).toBeGreaterThan(1.6); expect(high).toBeLessThan(1.85);
    }
  });
  it('gives the walkers different looks', () => { expect(new Set(Array.from({ length: 9 }, (_, k) => JSON.stringify(passer(k)[0]))).size).toBe(9); });
});

describe('shape of the body', () => {
  const j = joints(0), leg = legOf(j.hip, j.knee, j.ankle, 0), trunk = trunkOf(j.shoulder);
  /** How far out the surface lies at a height, going out from the middle of the thigh. */
  const edge = (y: number, dir: 1 | -1, axis: 'x' | 'z') => { let r = 0.03; while (r < 0.3) { const x = 0.09 + (axis === 'x' ? r * dir : 0), z = axis === 'z' ? r * dir : 0; if (Math.min(leg(x, y, z), trunk(x, y, z)) > 0) return r; r += 0.0005; } return r; };
  it('runs from hips to thighs without a bulge or a pinch', () => {
    for (const [dir, axis] of [[1, 'x'], [1, 'z'], [-1, 'z']] as const) {
      const w: number[] = []; for (let y = 0.94; y > 0.66; y -= 0.02) w.push(edge(y, dir, axis));
      for (let i = 1; i < w.length; i++) expect(Math.abs(w[i] - w[i - 1]), `${axis}${dir} at ${(0.94 - i * 0.02).toFixed(2)}`).toBeLessThan(0.012);
      // Once it narrows down the thigh it does not widen again.
      const most = w.indexOf(Math.max(...w)); for (let i = most + 1; i < w.length; i++) expect(w[i]).toBeLessThan(w[i - 1] + 0.001);
    }
  });
  it('has the proportions of an adult', () => {
    const width = 2 * (0.09 + edge(0.92, 1, 'x')); expect(width).toBeGreaterThan(0.32); expect(width).toBeLessThan(0.37);
    expect(edge(0.70, 1, 'x')).toBeGreaterThan(edge(0.38, 1, 'x')); // thigh wider than calf
  });
});
