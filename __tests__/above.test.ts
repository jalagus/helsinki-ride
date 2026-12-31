// `aboveAt` tells both renderers what stands in the sky. WebGL worked it out by itself before, with Three's own colours and vectors; the picture was judged with those numbers, so they must stay.
import * as THREE from 'three';
import { shift } from '../src/gpu/picture/steady';
import { aboveAt, MOONLIT, moonAt, sunAt } from '../src/world/daylight';

const way = (p: { azimuth: number; height: number }) => new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - THREE.MathUtils.degToRad(p.height), Math.PI - THREE.MathUtils.degToRad(p.azimuth));
const near = (a: readonly number[], b: readonly number[], hour: number) => { a.forEach((v, i) => { expect(Math.abs(v - b[i]), `at ${hour} h: ${a} and ${b}`).toBeLessThan(1e-6); }); };

it('says of every hour what the sky of WebGL was judged with', () => {
  for (let hour = 0; hour < 24; hour += 0.05) {
    const a = aboveAt(hour), l = a.look, h = sunAt(hour).height, sun = way(sunAt(hour)), moon = way(moonAt(hour)), moonlit = h < MOONLIT, dir = moonlit ? moon : sun, clamp = (x: number) => THREE.MathUtils.clamp(x, 0, 1);
    near(a.sun, sun.toArray(), hour); near(a.moon, moon.toArray(), hour); near(a.light, dir.toArray(), hour); near(a.painted, (h > -9.6 ? sun : moon).toArray(), hour); expect(a.gain).toBeCloseTo(h > -9.6 ? 1 : 0.009 * Math.min(1, (-9.6 - h) / 3.5), 9);
    near(a.disc, new THREE.Color().setRGB(...l.sun).multiplyScalar(moonlit ? 0 : 60 * Math.min(1, l.power / 3)).toArray(), hour); near(a.below, new THREE.Color().setRGB(0.02, 0.045, 0.05).multiplyScalar(Math.min(1, l.sky + 0.05)).toArray(), hour);
    const ground = new THREE.Color().setRGB(...l.sun).multiplyScalar(l.power * Math.max(0, dir.y) * 0.055); near(a.ground, new THREE.Color('#8e8b7f').multiply(ground).multiplyScalar(4).addScalar(0.03 * Math.min(1, l.sky + 0.06) * Math.min(1, 1.3 / l.exposure)).toArray(), hour);
    const high = (Math.asin(sun.y) * 180) / Math.PI, low = clamp(high > 0 ? (14 - high) / 10 : (high + 6) / 5), dark = clamp((-high - 5) / 5); near(a.even, [0.62 + 0.16 * low - 0.20 * dark, low], hour); expect(a.night).toBeCloseTo(clamp((l.exposure - 2.2) / 1.3), 9);
  }
});

it('looks from evenly spread places inside each point, frame by frame', () => {
  for (const places of [16, 32]) {
    const all = Array.from({ length: places }, (_, n) => shift(n, places)); expect(new Set(all.map(String)).size).toBe(places);
    for (const k of [0, 1] as const) { expect(Math.max(...all.map((s) => Math.abs(s[k])))).toBeLessThanOrEqual(0.5); expect(Math.abs(all.reduce((s, v) => s + v[k], 0) / places)).toBeLessThan(0.05); }
  }
});
