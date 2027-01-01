import { expect, it } from 'vitest';
import { coastOf } from '../src/gpu/maps/lawns';
import { sheltered } from '../src/world/waves';
import { finish } from '../src/world/parts';

it('knows how far the sea is and how open a shore lies', () => {
  // Land south of z = 0 and a wall of land 48 m out to sea in the west half: a narrow sound there, open water in the east.
  const n = 400, step = 4, land = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * step - 800, z = (j + 0.5) * step - 800; land[j * n + i] = z > 0 || (x < 0 && z < -48) ? 1 : 0; }
  const shore = finish(sheltered(land, n, step)), side = 128, all = coastOf(shore, 0, 0), at = (x: number, z: number) => { const v = all[Math.floor((0.5 - z / 640) * side) * side + Math.floor((x / 640 + 0.5) * side)]; return { off: (v & 255) / 12.75, open: ((v >> 8) & 255) / 255 }; };
  expect(at(200, 8).off).toBeGreaterThan(5); expect(at(200, 8).off).toBeLessThan(11); // as far as the point's own 5 m allow
  expect(at(200, 60).off).toBe(20); expect(at(200, -100).off).toBe(0);
  expect(at(250, 3).open).toBeGreaterThan(0.5); expect(at(-250, 3).open).toBeLessThan(at(250, 3).open - 0.2);
});
