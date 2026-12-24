import { describe, expect, it } from 'vitest';
import { ARM, armOf, CRANK, CRANK_LEN, leg, posture, type Doing } from '../src/game/body';
import { strideLength, walk } from '../src/game/pedestrian';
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
      for (const l of p.legs) { expect(l.hip.distanceTo(l.ankle)).toBeLessThan(0.88); expect(l.hip.distanceTo(l.knee)).toBeCloseTo(0.45, 2); }
      for (const a of p.arms) expect(a.shoulder.distanceTo(a.hand)).toBeLessThan(0.55);
    }
  });
  it('has a foot on the ground at every moment of a walk, and none sinks into it', () => {
    for (let s = 0; s < 1; s += 0.02) { const low = at(s, 0).legs.map((l) => l.shoe.y); expect(Math.min(...low)).toBeLessThan(0.09); expect(Math.min(...low)).toBeGreaterThan(0.03); }
  });
  it('does not slide: a planted foot goes back as fast as the body goes on', () => {
    const v = 1.7, dt = 0.02, step = (v * dt) / strideLength(v), a = at(0.2, 0).legs[0].shoe.z, b = at(0.2 + step, 0).legs[0].shoe.z;
    expect((a - b) / dt).toBeGreaterThan(v * 0.75); expect((a - b) / dt).toBeLessThan(v * 1.25);
  });
  it('stands still when not going anywhere', () => {
    const a = at(0.1, 0, 0), b = at(0.6, 0, 0); a.legs.forEach((l, i) => expect(l.shoe.distanceTo(b.legs[i].shoe)).toBeLessThan(0.001));
  });
});
