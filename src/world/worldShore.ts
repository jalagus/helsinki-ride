// How the sea lies some kilometres round the player, from the rough drawing: it is there with the first picture, and made anew, a little at a time, when they have gone far from its middle.
import * as THREE from 'three';
import type { Parts } from './parts';
import { BEYOND, classAt, farAt, heightAt, type Sketch } from './sketch';
import { WATER } from './surfaces';
import { type Shelter, sheltered } from './waves';

const STEP = 4, NEAR = 14, WIDE = 8000; // metres in a square, up to where distances are measured from the shoreline itself, and across all of it
/** Metres that the player may be from its middle. */
export const ROAM = 900;
/** Its middle lies on such a net, so that the squares are the same ones again. */
const NET = 80;
export function* worldShore(s: Sketch, rings: readonly (readonly [number, number][])[], x: number, z: number): Parts<Shelter> {
  const n = WIDE / STEP, mid: [number, number] = [Math.round(x / NET) * NET, Math.round(z / NET) * NET], x0 = mid[0] - WIDE / 2, z0 = mid[1] - WIDE / 2, land = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    if (!(j & 3)) yield; const z = z0 + (j + 0.5) * STEP;
    // Lakes lie above the sea and have no waves: land.
    for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * STEP, c = classAt(s, x, z); land[j * n + i] = c === BEYOND ? (farAt(s, x, z) > 0.4 ? 1 : 0) : c === WATER ? (heightAt(s, x, z) > 0.3 ? 1 : 0) : 1; }
  }
  const out = yield* sheltered(land, n, STEP); yield;
  // Close to the shore a net of squares is too coarse for waves running up the sand.
  yield; const near = new Float32Array(n * n).fill(NEAR), r = Math.ceil(NEAR / STEP); let k = 0;
  for (const ring of rings) for (let e = 1; e < ring.length; e++) {
    if (!(++k & 511)) yield; const [ax, az] = ring[e - 1], [bx, bz] = ring[e], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; if (!l || Math.max(ax, bx) < x0 || Math.max(az, bz) < z0 || Math.min(ax, bx) > x0 + WIDE || Math.min(az, bz) > z0 + WIDE) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / STEP) - r), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) - x0) / STEP) + r), j0 = Math.max(0, Math.floor((Math.min(az, bz) - z0) / STEP) - r), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) - z0) / STEP) + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * STEP, z = z0 + (j + 0.5) * STEP, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t), o = j * n + i; if (d < near[o]) near[o] = d; }
  }
  for (let o = 0; o < near.length; o++) { if (!(o & 0x3ffff)) yield; if (!(near[o] < NEAR)) continue; const w = Math.min(1, (NEAR - near[o]) / 4), d = land[o] ? -near[o] : near[o]; out.data[o * 2] += (d - out.data[o * 2]) * w; }
  yield; const texels = new Uint16Array(out.data.length); for (let o = 0; o < texels.length; o++) { if (!(o & 0x3ffff)) yield; texels[o] = THREE.DataUtils.toHalfFloat(out.data[o]); }
  return { ...out, texels, mid };
}
