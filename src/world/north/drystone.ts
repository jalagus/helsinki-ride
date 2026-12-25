// Low walls of blasted granite laid without mortar: angular blocks of every size wedged into one another, dark gaps between them, no two faces in one plane.
import type { Mesher } from '../buildings';
import { beam, C, chance, type P2, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

const ROUGH = [STYLE.plain, TEXTURE.rock, 1.4], TONES = ['#7f746c', '#8d837b', '#6a6764', '#94705f', '#85695c', '#9a938b', '#75706c', '#a07c6b'].map(C), GAP = C('#2f2b27');

/** What is left of polygon `p` on the near side of the line halfway to another stone. */
function nearer(p: P2[], a: P2, b: P2, gap: number): P2[] {
  const n: P2 = [b[0] - a[0], (b[1] - a[1]) * 2.4], l = Math.hypot(...n), d = (n[0] * (a[0] + b[0]) + n[1] * (a[1] + b[1])) / 2 - gap * l, f = (q: P2) => n[0] * q[0] + n[1] * q[1] - d, out: P2[] = [];
  p.forEach((q, i) => { const r = p[(i + 1) % p.length], u = f(q), v = f(r); if (u <= 0) out.push(q); if (u * v < 0) { const k = u / (u - v); out.push([q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k]); } });
  return out;
}

/** The wall along a line, `h` high over the ground of its higher side and level on top from bend to bend. */
export function dryWall(m: Mesher, t: Terrain, line: P2[], h: number, thick: number) {
  const f = m.fine ?? m, T = thick / 2;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], s = side(a, b, [a[0] - (b[1] - a[1]), a[1] + (b[0] - a[0])]), g = (u: number, o: number) => { const p = s.at(u, o, 0); return t.ground(p[0], p[2]); };
    const steps = Array.from({ length: Math.ceil(s.len / 1.2) + 1 }, (_, k, n = Math.ceil(s.len / 1.2)) => (s.len * k) / n), top = Math.max(...steps.map((u) => Math.min(g(u, T), g(u, -T)))) + h, low = Math.min(...steps.flatMap((u) => [g(u, T), g(u, -T)])) - 0.25;
    beam(m, s, 0.08, s.len - 0.08, -T + 0.13, T - 0.13, low, top - 0.12, GAP, ROUGH);
    const rows = Math.max(2, Math.round((top - low) / 0.27)), high = (top - low) / rows, cols = Math.round(s.len / 0.46), wide = s.len / cols;
    for (const o of [1, -1]) {
      const key = i * 53 + o * 7 + Math.round(a[0]), seeds = new Map<number, P2>(), id = (r: number, c: number) => r * 1000 + c;
      for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) { const k = key + r * 91 + c * 3.7; seeds.set(id(r, c), [(c + 0.5 + (r % 2) * 0.5 + 0.95 * (chance(k, 1) - 0.5)) * wide, low + (r + 0.5 + 0.75 * (chance(k, 2) - 0.5)) * high]); }
      for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
        const k = key + r * 91 + c * 3.7, at = seeds.get(id(r, c))!, lid = top + (r === rows - 1 ? 0.09 * (chance(k, 3) - 0.6) : 0); let p: P2[] = [[Math.max(-0.05, at[0] - 0.8), low], [Math.min(s.len + 0.05, at[0] + 0.8), low], [Math.min(s.len + 0.05, at[0] + 0.8), lid - 0.05 * chance(k, 4)], [Math.max(-0.05, at[0] - 0.8), lid]]; if (p[1][0] - p[0][0] < 0.1) continue;
        for (let q = -2; q <= 2; q++) for (let e = -3; e <= 3; e++) { const other = (q || e) && seeds.get(id(r + q, c + e)); if (other && p.length > 2) p = nearer(p, at, other, 0.006 + 0.012 * chance(k, 5)); }
        const area = p.reduce((v, q, j) => { const n = p[(j + 1) % p.length]; return v + q[0] * n[1] - n[0] * q[1]; }, 0) / 2; if (p.length < 3 || area < 0.008) continue;
        // The face leans its own way and is broken into flakes round a point off its middle.
        const mid: P2 = [p.reduce((v, q) => v + q[0], 0) / p.length, p.reduce((v, q) => v + q[1], 0) / p.length], tilt = [0.36 * (chance(k, 6) - 0.5), 0.5 * (chance(k, 7) - 0.5)], out = T - 0.06 + 0.11 * chance(k, 8), worn = 0.80 + 0.12 * chance(k, 9), tone = TONES[Math.floor(chance(k, 10) * TONES.length)], light = 0.86 + 0.26 * chance(k, 11);
        const put = (l: [number, number, number][], c = 1) => { const v = l.map(([u, y, d]) => s.at(u, o * d, y)); f.face(o > 0 ? v : v.reverse(), tone.clone().multiplyScalar(light * c), ROUGH, false); }, back = p.map(([u, y]): [number, number, number] => [u, y, T - 0.16]);
        const rim = p.map(([u, y], j): [number, number, number] => { const x = (u - mid[0]) * worn, z = (y - mid[1]) * worn; return [mid[0] + x, mid[1] + z, out + tilt[0] * x + tilt[1] * z - 0.035 * chance(k, 20 + j)]; }), peak: [number, number, number] = [mid[0] + 0.08 * (chance(k, 12) - 0.5), mid[1] + 0.05 * (chance(k, 13) - 0.5), out + 0.028 * chance(k, 14)];
        p.forEach((_, j) => { const n = (j + 1) % p.length; put([back[j], back[n], rim[n], rim[j]], 0.94); put([rim[j], rim[n], peak], 0.94 + 0.12 * chance(k, 30 + j)); });
      }
    }
    // Broad stones across the top, uneven, with chinks between.
    for (let u = -0.04, k = 0; u < s.len; k++) {
      const l = Math.min(s.len + 0.04 - u, 0.3 + 0.42 * chance(i * 7 + k, 40)); if (l < 0.12) break; const y = top - 0.05 + 0.06 * chance(i * 7 + k, 41), w = [0, 1, 2, 3].map((q) => T - 0.02 - 0.1 * chance(i * 7 + k, 42 + q)), e = 0.03, tone = TONES[Math.floor(chance(k + i, 47) * TONES.length)], dy = (q: number) => 0.045 * (chance(i * 7 + k, 50 + q) - 0.5);
      const up = [s.at(u + e, -w[0] + e, y + dy(0)), s.at(u + l - e, -w[1] + e, y + dy(1)), s.at(u + l - e, w[2] - e, y + dy(2)), s.at(u + e, w[3] - e, y + dy(3))], down = [s.at(u, -w[0], y - 0.2), s.at(u + l - 0.015, -w[1], y - 0.2), s.at(u + l - 0.015, w[2], y - 0.2), s.at(u, w[3], y - 0.2)];
      f.face(up, tone, ROUGH); for (let q = 0; q < 4; q++) { const n = (q + 1) % 4; f.face([down[n], down[q], up[q], up[n]], tone.clone().multiplyScalar(0.92), ROUGH, false); } u += l;
    }
  }
}
