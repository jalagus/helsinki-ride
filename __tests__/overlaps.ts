// Finds faces that lie in one plane and cover each other, whatever their corners: a narrow strip in the plane of a large wall flickers as much as the same face drawn twice.
export interface Overlap { at: [number, number, number]; area: number; /** How far apart their colours are. */ by: number; opposite: boolean; /** The two faces by number. */ of: [number, number] }
type V = [number, number, number];
/** `pos` and `col` three numbers a corner, three corners a face. Planes closer than `gap` metres count as one; overlaps below `least` square metres do not count. */
export function overlaps(pos: ArrayLike<number>, col: ArrayLike<number>, gap = 0.002, least = 0.004): Overlap[] {
  const out: Overlap[] = [], cells = new Map<string, number[]>(), n = pos.length / 9, nor = new Float64Array(n * 4), at = (t: number, k: number): V => [pos[t * 9 + k * 3], pos[t * 9 + k * 3 + 1], pos[t * 9 + k * 3 + 2]], CELL = 2;
  for (let t = 0; t < n; t++) {
    const a = at(t, 0), b = at(t, 1), c = at(t, 2), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...m); if (l < 2 * least) continue;
    nor.set([m[0] / l, m[1] / l, m[2] / l, 1], t * 4); const lo = [0, 1, 2].map((k) => Math.floor((Math.min(a[k], b[k], c[k]) - gap) / CELL)), hi = [0, 1, 2].map((k) => Math.floor((Math.max(a[k], b[k], c[k]) + gap) / CELL));
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), big = Math.abs(nor[t * 4]) + Math.abs(nor[t * 4 + 1]) + Math.abs(nor[t * 4 + 2]);
    // Only the cells its plane goes through.
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const d = nor[t * 4] * ((x + 0.5) * CELL - mid[0]) + nor[t * 4 + 1] * ((y + 0.5) * CELL - mid[1]) + nor[t * 4 + 2] * ((z + 0.5) * CELL - mid[2]); if (Math.abs(d) > (CELL / 2) * big + gap) continue;
      const key = `${x},${y},${z}`, l = cells.get(key); if (l) l.push(t); else cells.set(key, [t]);
    }
  }
  // From a point straight out: whoever first meets a face from behind stands inside a closed shape, where nobody looks.
  const buried = (p: V, d: V) => {
    let first = 1.9, behind = false; const lo = [0, 1, 2].map((k) => Math.floor(Math.min(p[k], p[k] + d[k] * 1.9) / CELL)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(p[k], p[k] + d[k] * 1.9) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (const t of cells.get(`${x},${y},${z}`) ?? []) {
      const o = t * 4, f = d[0] * nor[o] + d[1] * nor[o + 1] + d[2] * nor[o + 2]; if (Math.abs(f) < 0.01) continue; const a = at(t, 0), h = ((a[0] - p[0]) * nor[o] + (a[1] - p[1]) * nor[o + 1] + (a[2] - p[2]) * nor[o + 2]) / f; if (h < gap || h >= first) continue;
      const q = [0, 1, 2].map((k) => p[k] + d[k] * h), m = [Math.abs(nor[o]), Math.abs(nor[o + 1]), Math.abs(nor[o + 2])], drop = m.indexOf(Math.max(...m)), w = [0, 1, 2].filter((e) => e !== drop); let plus = 0, minus = 0;
      for (let k = 0; k < 3; k++) { const a = at(t, k), b = at(t, (k + 1) % 3), s = (b[w[0]] - a[w[0]]) * (q[w[1]] - a[w[1]]) - (b[w[1]] - a[w[1]]) * (q[w[0]] - a[w[0]]); if (s > 0) plus++; else if (s < 0) minus++; } if (plus && minus) continue; first = h; behind = f > 0;
    } return behind;
  };
  const done = new Set<number>();
  for (const l of cells.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const s = l[i], t = l[j], o = s * 4, p = t * 4, dot = nor[o] * nor[p] + nor[o + 1] * nor[p + 1] + nor[o + 2] * nor[p + 2]; if (Math.abs(dot) < 0.99999) continue;
    const a = at(s, 0); if ([0, 1, 2].some((k) => { const q = at(t, k); return Math.abs((q[0] - a[0]) * nor[o] + (q[1] - a[1]) * nor[o + 1] + (q[2] - a[2]) * nor[o + 2]) > gap; })) continue;
    const id = s * n + t; if (done.has(id)) continue; done.add(id);
    // Both seen straight along the axis the plane looks along most.
    const m = [Math.abs(nor[o]), Math.abs(nor[o + 1]), Math.abs(nor[o + 2])], drop = m.indexOf(Math.max(...m)), w = [0, 1, 2].filter((e) => e !== drop), flat = (q: number) => [0, 1, 2].map((k) => { const v = at(q, k); return [v[w[0]], v[w[1]]] as Q; }), cut = common(flat(s), flat(t)), area = cut.area / m[drop]; if (area < least) continue;
    const by = Math.max(...[0, 1, 2].map((k) => Math.abs(col[s * 9 + k] - col[t * 9 + k]))), where: V = [0, 0, 0]; where[w[0]] = cut.mid[0]; where[w[1]] = cut.mid[1]; where[drop] = a[drop] - ((where[w[0]] - a[w[0]]) * nor[o + w[0]] + (where[w[1]] - a[w[1]]) * nor[o + w[1]]) / nor[o + drop]; if (dot > 0 && buried(where, [nor[o], nor[o + 1], nor[o + 2]])) continue; out.push({ at: where, area, by, opposite: dot < 0, of: [s, t] });
  }
  return out;
}
type Q = [number, number];
/** What two triangles have in common. */
function common(a: Q[], b: Q[]): { area: number; mid: Q } {
  const turn = (r: Q[]) => ((r[1][0] - r[0][0]) * (r[2][1] - r[0][1]) - (r[1][1] - r[0][1]) * (r[2][0] - r[0][0]) < 0 ? [...r].reverse() : r); let p = turn(a); const c = turn(b);
  for (let i = 0; i < 3 && p.length; i++) {
    const q = c[i], r = c[(i + 1) % 3], side = (v: Q) => (r[0] - q[0]) * (v[1] - q[1]) - (r[1] - q[1]) * (v[0] - q[0]), next: Q[] = [];
    p.forEach((v, k) => { const w = p[(k + 1) % p.length], d = side(v), e = side(w); if (d >= 0) next.push(v); if (d >= 0 !== e >= 0) { const f = d / (d - e); next.push([v[0] + (w[0] - v[0]) * f, v[1] + (w[1] - v[1]) * f]); } }); p = next;
  }
  let area = 0; const mid: Q = [0, 0]; p.forEach((v, k) => { const w = p[(k + 1) % p.length]; area += (v[0] * w[1] - v[1] * w[0]) / 2; mid[0] += v[0] / p.length; mid[1] += v[1] / p.length; }); return { area, mid };
}
