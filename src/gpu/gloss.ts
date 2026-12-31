// How much light from all around a rough surface mirrors, by roughness (across) and slant (down): shares of its own colour at right angles, and of white. Worked out, not copied; gloss.test.ts holds it to the table Three has.
import { DataUtils } from 'three';

export const GLOSS = 16;
export function glossTable(samples = 1024): Float32Array<ArrayBuffer> {
  const out = new Float32Array(GLOSS * GLOSS * 2), drop = (i: number) => { let f = 0, b = 0.5; for (let k = i; k; k >>= 1, b /= 2) if (k & 1) f += b; return f; }, u = Array.from({ length: samples }, (_, i) => drop(i));
  for (let y = 0; y < GLOSS; y++) for (let x = 0; x < GLOSS; x++) {
    const a = ((x + 0.5) / GLOSS) ** 2, a2 = a * a, nv = (y + 0.5) / GLOSS, side = Math.sqrt(1 - nv * nv); let own = 0, white = 0;
    for (let i = 0; i < samples; i++) {
      const phi = (2 * Math.PI * (i + 0.5)) / samples, nh = Math.sqrt((1 - u[i]) / (1 + (a2 - 1) * u[i])), vh = side * Math.sqrt(1 - nh * nh) * Math.cos(phi) + nv * nh, nl = 2 * vh * nh - nv; if (nl <= 0 || vh <= 0) continue;
      const seen = (2 * nl * vh) / nh / (nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl)), f = (1 - vh) ** 5; own += (1 - f) * seen; white += f * seen;
    }
    out[(y * GLOSS + x) * 2] = own / samples; out[(y * GLOSS + x) * 2 + 1] = white / samples;
  } return out;
}
export const glossHalf = () => Uint16Array.from(glossTable(), (v) => DataUtils.toHalfFloat(v));
