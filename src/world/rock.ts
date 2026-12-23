// The shape of bare rock: swells, ledges and rubble-sized bumps on top of the
// surveyed ground, which only has a height every four metres.

const hash = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (t: number) => t * t * (3 - 2 * t);
export function noise2(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
}

/** Height in metres above the survey at a point `room` metres in from the rock's edge. */
export function rockRise(x: number, z: number, room: number): number {
  if (room <= 0) return 0;
  // Everything leans the same way, as the ice left it.
  const u = x * 0.82 + z * 0.57, v = z * 0.82 - x * 0.57, bend = noise2(u / 9, v / 9, 1) * 2.4;
  const swell = noise2(u / 7.5 + bend, v / 4.6, 2);
  // Broad steps with worn edges.
  const stair = swell * 4.2 + 0.5 * noise2(u / 1.9, v / 1.4, 3), k = Math.floor(stair), t = stair - k, ledge = (k + ease(Math.min(1, Math.max(0, (t - 0.55) / 0.45)))) / 4.2;
  const bumps = noise2(u / 1.7, v / 1.1, 4) - 0.5, small = noise2(u / 0.7, v / 0.55, 5) - 0.5;
  return ease(Math.min(1, room / 3.5)) * (0.85 * ledge + 0.22 * bumps) + Math.min(1, room / 1.2) * 0.07 * small;
}

/** Metres from every rock cell of the surface grid to the nearest other surface, in steps of 0.05 m. */
export function rockRoom(surface: Uint8Array, n: number, rock: number): Uint8Array {
  const d = new Uint8Array(surface.length), far = 160; // 8 m
  let any = false;
  for (let k = 0; k < surface.length; k++) if (surface[k] === rock) { d[k] = far; any = true; }
  if (!any) return d;
  const near = (k: number, o: number, c: number) => { const v = d[o] + c; if (v < d[k]) d[k] = v; };
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (d[k]) { near(k, k - 1, 20); near(k, k - n, 20); near(k, k - n - 1, 28); near(k, k - n + 1, 28); } }
  for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; if (d[k]) { near(k, k + 1, 20); near(k, k + n, 20); near(k, k + n + 1, 28); near(k, k + n - 1, 28); } }
  return d;
}

/**
 * Split triangles until no side is longer than `most`. Whether a side is split
 * depends on that side alone, so neighbours always agree and no gaps open.
 * Points are x, z pairs; both lists grow or are replaced.
 */
export function refine(points: number[], tris: number[], most: number): number[] {
  for (let pass = 0; pass < 5; pass++) {
    const mid = new Map<number, number>(), out: number[] = [];
    let split = false;
    const half = (a: number, b: number) => {
      const dx = points[a * 2] - points[b * 2], dz = points[a * 2 + 1] - points[b * 2 + 1];
      if (dx * dx + dz * dz <= most * most) return -1;
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      let m = mid.get(key);
      if (m == null) { m = points.length / 2; points.push((points[a * 2] + points[b * 2]) / 2, (points[a * 2 + 1] + points[b * 2 + 1]) / 2); mid.set(key, m); }
      split = true;
      return m;
    };
    for (let t = 0; t < tris.length; t += 3) {
      let [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], ab = half(a, b), bc = half(b, c), ca = half(c, a);
      const n = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
      if (!n) { out.push(a, b, c); continue; }
      if (n === 3) { out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      // Turn it so that a-b is split, and with two splits so that b-c is too.
      while (ab < 0 || (n === 2 && bc < 0)) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      if (n === 1) out.push(a, ab, c, ab, b, c); else out.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    tris = out;
    if (!split) break;
  }
  return tris;
}
