// Smooth shapes from a distance function: overlapping rounded forms melt into
// each other, and the surface between inside and outside becomes one mesh.
import * as THREE from 'three';
import { finish, type Parts } from '../world/parts';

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

/** The numbers of a finished mesh. */
export interface Shape { pos: Float32Array; nor: Float32Array; idx: Uint32Array }
/** Shapes made ahead by the worker, by box, size of cells and what a few points of the field say: men and women have their heads in the same box, and each worker makes some that others make too. */
const ahead = new Map<string, Shape[]>();
let log: [string, Shape][] | null = null;
/** Keep every shape made while `work` runs. */
export function record(work: () => void): [string, Shape][] { const l = (log = []); try { work(); } finally { log = null; } return l; }
export function stock(shapes: [string, Shape][]) { for (const [k, s] of shapes) ahead.set(k, [...(ahead.get(k) ?? []), s]); }

/** Let go of what is left of it. */
export function clearStock() { ahead.clear(); }

/** A shape from stock, or else made now. It is handed over and not kept: dozens of megabytes. The game after this one has its own made again (`shapesAhead`). */
export function ready(key: string, make: () => Shape): Shape {
  const left = ahead.get(key), s = left?.shift() ?? make(); if (left && !left.length) ahead.delete(key);
  log?.push([key, { pos: s.pos.slice(), nor: s.nor.slice(), idx: s.idx.slice() }]);
  return s;
}

const POINTS: Vec[] = [[0.5, 0.5, 0.5], [0.31, 0.12, 0.62], [0.68, 0.87, 0.37], [0.13, 0.42, 0.81], [0.86, 0.63, 0.22], [0.44, 0.94, 0.55], [0.57, 0.06, 0.45], [0.25, 0.71, 0.15]];
/** What tells one field from another in the same box. */
const tell = (f: Field, lo: Vec, hi: Vec) => POINTS.map((p) => f(...([0, 1, 2].map((i) => lo[i] + (hi[i] - lo[i]) * p[i]) as [number, number, number])).toFixed(6)).join();

/** Mesh of the surface inside a box, with cells of `cell` metres. */
export const sculpt = (f: Field, lo: Vec, hi: Vec, cell: number) => geometry(ready(`${lo}|${hi}|${cell}|${tell(f, lo, hi)}`, () => finish(shape(f, lo, hi, cell))));
/** The same with pauses, for what is made during a ride. */
export function* sculpting(f: Field, lo: Vec, hi: Vec, cell: number): Parts<THREE.BufferGeometry> { return geometry(yield* shape(f, lo, hi, cell)); }
function geometry(s: Shape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  return g;
}

function* shape(f: Field, lo: Vec, hi: Vec, cell: number): Parts<Shape> {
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
  // And there, only in the eighths of it that the surface can reach.
  const H = B / 2, close = cell * H * 1.7;
  for (const [n, [i, j, k]] of blocks.entries()) for (let q = 0; q < 8; q++) {
    if (!q && !(n & 31)) yield;
    const a0 = i + (q & 1) * H, b0 = j + ((q >> 1) & 1) * H, c0 = k + (q >> 2) * H, d = f(X(a0 + 1), Y(b0 + 1), Z(c0 + 1)), all = Math.abs(d) < close, rest = d < 0 ? -1 : 1;
    for (let c = c0; c < Math.min(nz, c0 + H); c++) for (let b = b0; b < Math.min(ny, b0 + H); b++) for (let a = a0; a < Math.min(nx, a0 + H); a++) values[at(a, b, c)] = all ? f(X(a), Y(b), Z(c)) : rest;
  }

  yield; const pos: number[] = [], idx: number[] = [], ids = new Int32Array(nx * ny * nz).fill(-1), v = new Float64Array(8);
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
  yield;
  // Settle each point onto the surface and take its direction from the shape itself.
  const nor = new Float32Array(pos.length), e = cell * 0.5;
  for (let q = 0; q < pos.length; q += 3) {
    if (q % 3000 === 0) yield;
    for (let pass = 0; pass < 2; pass++) {
      const [x, y, z] = [pos[q], pos[q + 1], pos[q + 2]];
      // Four corners of a tetrahedron give the slope as well as six sides do.
      const p = f(x + e, y - e, z - e), q_ = f(x - e, y - e, z + e), r = f(x - e, y + e, z - e), s = f(x + e, y + e, z + e);
      let gx = (p - q_ - r + s) / 2, gy = (-p - q_ + r + s) / 2, gz = (-p + q_ - r + s) / 2;
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      nor[q] = gx; nor[q + 1] = gy; nor[q + 2] = gz;
      if (pass) break;
      const d = Math.max(-cell * 0.7, Math.min(cell * 0.7, (f(x, y, z) * 2 * e) / Math.max(l, e)));
      pos[q] -= gx * d; pos[q + 1] -= gy * d; pos[q + 2] -= gz * d;
    }
  }
  return { pos: Float32Array.from(pos), nor, idx: Uint32Array.from(idx) };
}
