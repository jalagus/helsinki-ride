// How the sea lies in the whole world at once, from the rough drawing: it is there with the first picture and never changes.
import type { Parts } from './parts';
import { BEYOND, farAt, type Sketch } from './sketch';
import { WATER } from './surfaces';
import { type Shelter, sheltered } from './waves';

const STEP = 4, NEAR = 14; // metres in a square, and up to where distances are measured from the shoreline itself
export function* worldShore(s: Sketch, rings: readonly (readonly [number, number][])[]): Parts<Shelter> {
  const wide = Math.ceil(Math.max(s.wide, s.high) / 16) * 16 + 640, n = wide / STEP, mid: [number, number] = [s.x + s.wide / 2, s.z + s.high / 2], x0 = mid[0] - wide / 2, z0 = mid[1] - wide / 2, land = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    if (!(j & 63)) yield; const z = z0 + (j + 0.5) * STEP, q = Math.floor((z - s.z) / s.fine);
    for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * STEP, p = Math.floor((x - s.x) / s.fine), c = p < 0 || q < 0 || p >= s.gw || q >= s.gh ? BEYOND : s.ground[q * s.gw + p]; land[j * n + i] = c === BEYOND ? (farAt(s, x, z) > 0.4 ? 1 : 0) : c === WATER ? 0 : 1; }
  }
  const out = yield* sheltered(land, n, STEP); yield;
  // Close to the shore a net of squares is too coarse for waves running up the sand.
  const near = new Float32Array(n * n).fill(NEAR), r = Math.ceil(NEAR / STEP); let k = 0;
  for (const ring of rings) for (let e = 1; e < ring.length; e++) {
    if (!(++k & 511)) yield; const [ax, az] = ring[e - 1], [bx, bz] = ring[e], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; if (!l) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / STEP) - r), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) - x0) / STEP) + r), j0 = Math.max(0, Math.floor((Math.min(az, bz) - z0) / STEP) - r), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) - z0) / STEP) + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * STEP, z = z0 + (j + 0.5) * STEP, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), o = j * n + i; if (d < near[o]) near[o] = d; }
  }
  for (let o = 0; o < near.length; o++) if (near[o] < NEAR) { const w = Math.min(1, (NEAR - near[o]) / 4), d = land[o] ? -near[o] : near[o]; out.data[o * 2] += (d - out.data[o * 2]) * w; }
  return { ...out, mid };
}
