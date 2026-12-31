// Pictures painted by the new graphics have the same layers and sizes as those of the old ones. That they look alike is checked in a browser: node tools/paint.mjs.
import { readFileSync } from 'node:fs';
import { LAYERS } from '../src/world/textures';

const code = readFileSync('src/gpu/lib/layers.wgsl', 'utf8');

describe('pictures of surfaces', () => {
  it('have the same numbers in both renderers', () => {
    const numbers = [...code.matchAll(/const (\w+) = (\d+);/g)].map(([, name, n]) => [name, Number(n)]);
    expect(numbers).toEqual(Object.keys(LAYERS).map((name, i) => [name.toUpperCase(), i]));
  });
  it('cover the same ground', () => {
    const spans = [...code.matchAll(/vec3f\(([^)]+)\)/g)].map(([, v]) => v.split(',').map(Number));
    expect(spans).toHaveLength(Object.keys(LAYERS).length);
    Object.values(LAYERS).forEach((l, i) => { l.forEach((v, k) => { expect(spans[i][k]).toBeCloseTo(v, 6); }); });
  });
});
