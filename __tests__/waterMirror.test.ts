import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cutAt, levelAt, waterInView } from '../src/world/waterMirror';

describe('the view that water mirrors', () => {
  it('leaves out what lies under water, keeps the rest, and tells its distance', () => {
    const tan = new THREE.Vector2(0.9, 0.5), n = new THREE.Vector3(0.1, 0.97, -0.2).normalize(), high = 1.7;
    const m = new THREE.Matrix4().makePerspective(-0.09, 0.09, 0.05, -0.05, 0.1, 9000, THREE.WebGLCoordinateSystem, true), s = cutAt(m, new THREE.Vector4(n.x, n.y, n.z, -high), tan);
    expect(s).toBeGreaterThan(0);
    for (const z of [2, 8, 60, 700, 4000]) for (const x of [-0.8, 0, 0.8]) for (const y of [-0.4, 0, 0.4]) {
      const p = new THREE.Vector4(x * tan.x * z, y * tan.y * z, -z, 1), up = n.x * p.x + n.y * p.y + n.z * p.z - high, c = p.clone().applyMatrix4(m), d = c.z / c.w;
      expect(c.w).toBeCloseTo(z, 3); expect(d >= -1e-6 && d <= 1).toBe(up >= 0);
      if (up > 0.01) expect(high / ((up + high) / z - (1 - d) / s) / z).toBeCloseTo(1, 2);
    }
  });
  it('is drawn for the nearest water ahead, or not at all', () => {
    const eye = new THREE.Vector3(0, 6, 0), ahead = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(0, 0, -1), sea = (_: number, z: number) => (z > 400 ? 0.02 : null), both = (x: number, z: number) => (z > 20 && z < 40 && Math.abs(x) < 9 ? 3 : sea(x, z));
    expect(waterInView(eye, ahead, 0.7, () => null)).toBeNull();
    expect(waterInView(eye, ahead, 0.7, sea)).toBe(0.02);
    expect(waterInView(eye, back, 0.7, both)).toBeNull();
    expect(waterInView(eye, ahead, 0.7, both)).toBe(3);
  });
});

it('does not take the bank of a pond for the sea', () => {
  // Water class from 10 to 26 m, a pond at 0.67 m; the coarse map calls everything here wet.
  const at = levelAt({ surface: (x) => (x > 10 && x < 26 ? 255 : 6), pond: (x) => (x > 10 && x < 26 ? 0.67 : null) }, () => true);
  expect([at(5, 0), at(15, 0), at(28, 0)]).toEqual([null, 0.67, null]); expect(levelAt({ surface: () => 255, pond: () => null }, () => true)(0, 0)).toBe(0.02);
});
