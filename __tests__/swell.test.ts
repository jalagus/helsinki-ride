// How high the long waves stand is written three times: for what floats (TypeScript), for WebGL (GLSL) and for WebGPU (WGSL). All three must give the same, or boats hang above the water or sink into it.
import { swell, SWELL } from '../src/world/waves';
import { joined } from '../src/gpu/core/shader';

type Rule = (...v: number[]) => number;
const saturate = (v: number) => Math.min(1, Math.max(0, v)), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), smoothstep = (a: number, b: number, v: number) => { const t = saturate((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Such short rules are JavaScript but for their heads and types. */
const rule = (names: string[], body: string, more: Record<string, Rule> = {}) => new Function(...['saturate', 'clamp', 'smoothstep', ...Object.keys(more)], `return (${names.join(', ')}) => {${body}}`)(saturate, clamp, smoothstep, ...Object.values(more)) as Rule;
const glsl = (code: string, name: string) => { const [, head, body] = new RegExp(`float ${name}\\(([^)]*)\\)\\s*{([^}]*)}`).exec(code)!; return rule(head.split(',').map((v) => v.trim().split(' ')[1]), body); };
const wgsl = (code: string, name: string, more?: Record<string, Rule>) => { const [, head, body] = new RegExp(`fn ${name}\\(([^)]*)\\)\\s*->\\s*f32\\s*{([^}]*)}`).exec(code)!; return rule(head.split(',').map((v) => v.split(':')[0].trim()), body, more); };

it('waves are as high for boats as for both ways of drawing them', () => {
  const { code } = joined('water/swell.wgsl'), old = glsl(SWELL, 'swell'), now = wgsl(code, 'swell', { ramp: wgsl(code, 'ramp') }); let most = 0;
  for (const land of [-5, 0, 1, 3, 12, 25, 39, 40, 200]) for (const open of [0, 149, 150, 400, 1500, 3000, 4499, 6000]) {
    const v = swell(land, open); most = Math.max(most, v); expect(old(land, open), `GLSL at ${land}, ${open}`).toBeCloseTo(v, 9); expect(now(land, open), `WGSL at ${land}, ${open}`).toBeCloseTo(v, 9);
  }
  expect(most).toBeCloseTo(1, 9); // it was really worked out
});
