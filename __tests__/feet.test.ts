import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { armOf, ARM, leg, posture, stepLeg } from '../src/game/body';
import { walk, strideLength } from '../src/game/pedestrian';
import { gearing, groundSound } from '../src/game/sound';
import { Life } from '../src/game/life';
import { Tracks } from '../src/world/tracks';

describe('standing with a foot down', () => {
  const at = (down: number) => posture({ angle: Math.PI, effort: 0, hard: 0, stand: 0, steer: 0, lean: 0, time: 3, breaths: 1, down });
  it('comes forward off the saddle and up, still holding the bars', () => {
    for (let k = 0; k <= 1.001; k += 0.1) for (const side of [1, -1]) { const a = armOf(at(k), side); expect(a.shoulder.distanceTo(a.hand)).toBeLessThan((ARM[0] + ARM[1]) * 0.99); }
    const chest = (k: number) => new THREE.Vector3(0, 1.36, 0.1).applyMatrix4(at(k).chest); expect(chest(1).y).toBeGreaterThan(chest(0).y - 0.05);
  });
  it('reaches the ground beside the bike with a bent knee', () => {
    const l = leg(Math.PI, 1, at(1).hips), s = stepLeg(l.hip, new THREE.Vector3(0.275, 0.0385, 0.055), 0, 1); expect(s.hip.distanceTo(s.ankle)).toBeLessThan(0.875); expect(s.knee.z).toBeGreaterThan(s.ankle.z);
  });
});

it('covers as much ground in a step as the body does, at any walking pace', () => {
  for (const v of [1.0, 1.3, 1.6]) {
    const stride = strideLength(v), foot = (strides: number) => walk({ strides, going: 1, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0, stride }).legs[0].shoe.z;
    expect(foot(0.2) - foot(0.4)).toBeCloseTo(stride * 0.2, 2);
  }
});

// Measured on the finished body, since the hips decide what becomes of the knees, and always together with the bob of the head: either one alone is easily put right at the cost of the other.
it.each([1.1, 1.4, 1.6])('lands on a nearly straight leg and still bobs, at %s m/s', (v) => {
  const all = Array.from({ length: 80 }, (_, k) => walk({ strides: k / 80, going: 1, run: 0, dir: { x: 0, z: 1 }, time: 0, down: 0, stride: strideLength(v) })), knee = all.map(({ legs: [l] }) => (l.knee.clone().sub(l.hip).angleTo(l.ankle.clone().sub(l.knee)) * 180) / Math.PI), span = (a: number, b: number) => knee.slice(Math.round(a * 80), Math.round(b * 80) + 1), head = all.map((p) => p.trunk[4].at.y);
  expect(knee[0]).toBeLessThan(12); expect(Math.max(...span(0.05, 0.2))).toBeGreaterThan(12); expect(Math.max(...span(0, 0.4))).toBeLessThan(25); expect(Math.min(...span(0.25, 0.45))).toBeLessThan(13); expect(Math.max(...span(0.6, 0.85))).toBeGreaterThan(55); expect(Math.max(...knee)).toBeLessThan(74);
  const bob = Math.max(...head) - Math.min(...head); expect(bob).toBeGreaterThan(0.018 * v); expect(bob).toBeLessThan(0.055);
});

describe('sound', () => {
  it('keeps the pitch of the freewheel nearly level whatever the speed', () => {
    for (let n = 24; n < 384; n *= 1.13) { const g = gearing(n); expect(g.reduce((s, q) => s + q.share, 0)).toBeCloseTo(1); for (const q of g) if (q.share > 0.5) { expect(q.rate).toBeLessThan(1.45); expect(q.rate).toBeGreaterThan(0.69); } }
  });
  it('tells sand from gravel', () => { expect(groundSound(10)).toBe('sand'); expect(groundSound(5)).toBe('gravel'); });
});

describe('tracks', () => {
  const made = (surface: number) => { const t = new Tracks({ surface: () => surface }); t.uniforms.uTracksAt.value.set(0, 0); return t; };
  const count = (t: Tracks) => (t as unknown as { count: number }).count;
  it('are left in sand only, and near the viewer only', () => {
    const sand = made(10), road = made(1); sand.foot(3, 4, 0, 1); road.foot(3, 4, 0, 1); expect(count(sand)).toBe(1); expect(count(road)).toBe(0); sand.foot(40, 4, 0, 1); expect(count(sand)).toBe(1);
  });
  it('are pressed on both sides of the edge where the map repeats', () => { const t = made(10); t.foot(0.05, 5, 0, 1); expect(count(t)).toBe(2); });
  it('join up behind a wheel, but not across a jump', () => { const t = made(10); for (let k = 0; k <= 10; k++) t.wheel('a', 3 + k * 0.1, 3); expect(count(t)).toBe(10); t.wheel('a', 9, 9); expect(count(t)).toBe(10); });
});

it('has moving cars push people clear, the shortest way', () => {
  const car = { kind: 'car', trip: {}, x: 10, z: 5, heading: 0.7 }, out = { x: 0, z: 0 }, bump = (x: number, z: number, r: number) => Life.prototype.bump.call({ movers: [car], heavy: [] } as never, x, z, r, out);
  for (const [on, side] of [[0, 0.3], [2.3, 0.1], [-1, -0.8]]) {
    const x = 10 + Math.sin(0.7) * on + Math.cos(0.7) * side, z = 5 + Math.cos(0.7) * on - Math.sin(0.7) * side;
    expect(bump(x, z, 0.28)).toBe(true); expect(Math.hypot(out.x, out.z)).toBeLessThan(1.3); expect(bump(x + out.x * 1.001, z + out.z * 1.001, 0.28)).toBe(false);
  }
});
