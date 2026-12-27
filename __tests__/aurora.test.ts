// Northern lights show only when they are asked for and it is dark, and cost nothing otherwise.
import type * as THREE from 'three';
import { expect, it } from 'vitest';
import { DEFAULTS } from '../src/game/settings';
import { Aurora, STRIPS } from '../src/world/aurora';

it('are off by default, stay away by day, rise slowly in the dark and go again', () => {
  expect(DEFAULTS.aurora).toBe(false);
  let drawn = 0; const renderer = { getRenderTarget: () => null, setRenderTarget() {}, initRenderTarget() {}, render: () => { drawn++; } } as unknown as THREE.WebGLRenderer;
  const a = new Aurora(), on = a.uniforms.uAuroraOn, run = (s: number, dark: number) => { let most = 0; for (let t = 0; t < s; t += 0.05) { const was = on.value; a.update(renderer, 0.05, dark); most = Math.max(most, Math.abs(on.value - was)); } return most; };
  run(20, 1); expect([on.value, drawn]).toEqual([0, 0]);
  a.on = true; run(20, 0); expect([on.value, drawn]).toEqual([0, 0]);
  a.on = false; run(20, 0); a.on = true;
  expect(run(10, 1)).toBeLessThan(0.02); expect(on.value).toBe(1); expect(drawn).toBeGreaterThan(50);
  // Every frame draws one strip, never none and never two: uneven frames are seen as jerks.
  for (let i = 0; i < STRIPS * 2 + 1; i++) { const was = drawn; a.update(renderer, 0.016, 1); expect(drawn - was).toBe(1); }
  a.on = false; run(10, 1); const still = drawn; run(5, 1); expect([on.value, drawn]).toEqual([0, still]);
});
