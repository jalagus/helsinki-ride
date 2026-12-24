// Smooth shapes from a distance function: overlapping rounded forms melt into
// each other, and the surface between inside and outside becomes one mesh.
import * as THREE from 'three';

export type Vec = readonly [number, number, number];
/** Distance to a shape: negative inside. */
export type Field = (x: number, y: number, z: number) => number;

// Far faster than Math.hypot, which guards against numbers that never occur here.
const long = (a: number, b: number, c: number) => Math.sqrt(a * a + b * b + c * c);

/** Union with a soft seam `k` metres wide. */
export const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const carve = (a: number, b: number, k: number) => -melt(-a, b, k);

export function ball(x: number, y: number, z: number, c: Vec, r: Vec): number {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = long(a, b, d), k1 = long(a / r[0], b / r[1], d / r[2]);
  return k0 < 1e-6 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}

/** A rod from a to b that changes thickness, `wide` times broader across x. */
export function rod(x: number, y: number, z: number, a: Vec, b: Vec, ra: number, rb: number, wide = 1): number {
  const px = (x - a[0]) / wide, py = y - a[1], pz = z - a[2], bx = (b[0] - a[0]) / wide, by = b[1] - a[1], bz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return long(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}

/** Mesh of the surface inside a box, with cells of `cell` metres. */
export function sculpt(f: Field, lo: Vec, hi: Vec, cell: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 2), [nx, ny, nz] = n, B = 6;
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i, values = new Float32Array(nx * ny * nz).fill(1);
  const X = (i: number) => lo[0] + (i - 0.5) * cell, Y = (j: number) => lo[1] + (j - 0.5) * cell, Z = (k: number) => lo[2] + (k - 0.5) * cell;
  // Work only in blocks that the surface can reach.
  const blocks: number[][] = [], reach = cell * B * 1.5;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = f(X(i + B / 2), Y(j + B / 2), Z(k + B / 2)), inside = d < 0;
    if (Math.abs(d) < reach) blocks.push([i, j, k]);
    else if (inside) for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) values.fill(-1, at(i, b, c), at(Math.min(nx - 1, i + B - 1), b, c) + 1);
  }
  for (const [i, j, k] of blocks) for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) values[at(a, b, c)] = f(X(a), Y(b), Z(c));

  const pos: number[] = [], idx: number[] = [], ids = new Int32Array(nx * ny * nz).fill(-1), v = new Float64Array(8);
  for (const [i, j, k] of blocks) for (let c = k; c < Math.min(nz - 1, k + B); c++) for (let b = j; b < Math.min(ny - 1, j + B); b++) for (let a = i; a < Math.min(nx - 1, i + B); a++) {
    let mask = 0;
    for (let q = 0; q < 8; q++) { v[q] = values[at(a + (q & 1), b + ((q >> 1) & 1), c + (q >> 2))]; if (v[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, m = 0;
    for (let q = 0; q < 8; q++) for (const bit of [1, 2, 4]) {
      if (q & bit) continue;
      const o = q | bit;
      if (v[q] < 0 === v[o] < 0) continue;
      const t = v[q] / (v[q] - v[o]);
      sx += (q & 1) + (bit === 1 ? t : 0); sy += ((q >> 1) & 1) + (bit === 2 ? t : 0); sz += (q >> 2) + (bit === 4 ? t : 0); m++;
    }
    ids[at(a, b, c)] = pos.length / 3;
    pos.push(X(a) + (sx / m) * cell, Y(b) + (sy / m) * cell, Z(c) + (sz / m) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (const [i, j, k] of blocks) for (let c = Math.max(1, k); c < Math.min(nz - 1, k + B); c++) for (let b = Math.max(1, j); b < Math.min(ny - 1, j + B); b++) for (let a = Math.max(1, i); a < Math.min(nx - 1, i + B); a++) {
    const o = values[at(a, b, c)] < 0;
    if (o !== values[at(a + 1, b, c)] < 0) quad(ids[at(a, b - 1, c - 1)], ids[at(a, b, c - 1)], ids[at(a, b, c)], ids[at(a, b - 1, c)], !o);
    if (o !== values[at(a, b + 1, c)] < 0) quad(ids[at(a - 1, b, c - 1)], ids[at(a - 1, b, c)], ids[at(a, b, c)], ids[at(a, b, c - 1)], !o);
    if (o !== values[at(a, b, c + 1)] < 0) quad(ids[at(a - 1, b - 1, c)], ids[at(a, b - 1, c)], ids[at(a, b, c)], ids[at(a - 1, b, c)], !o);
  }
  // Settle each point onto the surface and take its direction from the shape itself.
  const nor = new Float32Array(pos.length), e = cell * 0.5;
  for (let q = 0; q < pos.length; q += 3) {
    for (let pass = 0; pass < 2; pass++) {
      const [x, y, z] = [pos[q], pos[q + 1], pos[q + 2]];
      let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      nor[q] = gx; nor[q + 1] = gy; nor[q + 2] = gz;
      if (pass) break;
      const d = Math.max(-cell * 0.7, Math.min(cell * 0.7, (f(x, y, z) * 2 * e) / Math.max(l, e)));
      pos[q] -= gx * d; pos[q + 1] -= gy * d; pos[q + 2] -= gz * d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
