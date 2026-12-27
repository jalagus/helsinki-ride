// The shape of a line that is ridden: how far it swings one way and back, and whether it turns right about. The graph judges turns by it before they are taken, and the tests afterwards.

/** Metres within which a swing one way and back belong together, and within which a turn right about is a loop. */
export const SWING_IN = 18, ABOUT_IN = 25;
const EVEN = 1; // degrees: on a straight that drifts by less, the swing begins at its near end
export const wrapDeg = (a: number) => a - 360 * Math.round(a / 360);

/** The largest swing one way and then the other within `span` metres, both in degrees, and at which points it begins, turns over and ends. `h` are headings in degrees that run on over 360, `s` metres along the line. Swings that end before point `from` are left out. */
export function swing(h: ArrayLike<number>, s: ArrayLike<number>, span = SWING_IN, from = 0): { least: number; first: number; then: number; at: [number, number, number] } {
  const best = { least: 0, first: 0, then: 0, at: [0, 0, 0] as [number, number, number] };
  for (let j = 1; j < h.length - 1; j++) for (const g of [1, -1]) {
    let a = 0, ia = j, b = 0, ib = j; for (let i = j - 1; i >= 0 && s[j] - s[i] <= span; i--) { const v = g * (h[j] - h[i]); if (v > a + EVEN) { a = v; ia = i; } }
    if (a <= best.least) continue; for (let k = j + 1; k < h.length && s[k] - s[ia] <= span; k++) { const v = g * (h[j] - h[k]); if (k >= from && v > b + EVEN) { b = v; ib = k; } }
    if (Math.min(a, b) > best.least) Object.assign(best, { least: Math.min(a, b), first: g * a, then: -g * b, at: [ia, j, ib] });
  }
  return best;
}
/** The most that the heading changes within `span` metres, in degrees, and where. */
export function about(h: ArrayLike<number>, s: ArrayLike<number>, span = ABOUT_IN, from = 0): { most: number; at: number } {
  let most = 0, at = 0, j = 0; for (let i = 0; i < h.length; i++) { while (s[i] - s[j] > span) j++; if (i >= from) for (let k = j; k < i; k++) { const v = Math.abs(h[i] - h[k]); if (v > most) { most = v; at = k; } } } return { most, at };
}
/** Headings along a line that run on over 360 degrees, with the metres ridden and the points that they belong to. */
export function bearings(l: [number, number][], every = 0.5): { h: number[]; s: number[]; i: number[] } {
  const h: number[] = [], s: number[] = [], i: number[] = []; let was = 0, d = 0, a = 0;
  for (let k = 1; k < l.length; k++) { const dx = l[k][0] - l[a][0], dz = l[k][1] - l[a][1], n = Math.hypot(dx, dz); if (n < every) continue; d += n; const g = (Math.atan2(dz, dx) * 180) / Math.PI; was = h.length ? was + wrapDeg(g - was) : g; h.push(was); s.push(d); i.push(k); a = k; }
  return { h, s, i };
}
