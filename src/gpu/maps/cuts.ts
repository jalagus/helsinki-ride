// What years have left in a street: trenches and patches with straight cut edges, the seam where two strips were laid against each other, cracks that the frost opens across, and the iron in it: covers in the lanes and a drain
// at the kerb every forty metres or so. No register of any of it is open, so all of it is placed by rule from the map's lines: the same in every game, more of it the older the surface.
import { laneOf, WAYS } from '../../game/ways';
import type { Edge } from '../../world/data';

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0; };
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

/** Age of the surface, 0 new to 1 old. Main streets are laid anew in stretches, side streets whole: somewhere between two corners one piece ends and another begins. Few are quite new or quite old. */
export function ageOf(e: Pick<Edge, 'n' | 'k' | 'p'>): number {
  const [x, z] = e.p[e.p.length >> 1], piece = /secondary|tertiary|motorway/.test(e.k) ? 260 : 600, one = dice(hash(`${e.n ?? ''}|${Math.floor(x / piece)}|${Math.floor(z / piece)}`)), two = (one() + one()) / 2;
  return WAYS.car.has(e.k) ? two : 0.5 + 0.5 * (two - 0.5); // paths are more alike
}

/** Each piece is eight numbers. `cuts`: ends of its middle line, half its width, its own age, and 1 if it is round; `seams`: ends, and what it is (SEAM); `irons`: covers as `cuts`; `drains`: a line across the street. */
export interface Cuts { cuts: number[]; seams: number[]; covers: number[]; drains: number[] }
/** A seam from 1 to 100 by how open it is, a crack from 101 to 200, one sealed with tar above that. */
export const SEAM = { joint: 0, crack: 100, tar: 230 };
const known = new WeakMap<Edge, Cuts>();

export function cutsOf(e: Edge): Cuts {
  let c = known.get(e); if (c) return c; known.set(e, (c = { cuts: [], seams: [], covers: [], drains: [] })); const street = WAYS.car.has(e.k) && !e.x; if (e.t || (!street && !/cycleway|footway|pedestrian/.test(e.k))) return c;
  const age = ageOf(e), { p } = e, r = dice(hash(`${p[0]}|${p[p.length - 1]}|${p.length}`)), far = [0]; for (let i = 1; i < p.length; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const long = far[far.length - 1], END = street ? 9 : 4, on = (s: number, side: number): [number, number, number, number] => { let i = 1; while (i < p.length - 1 && far[i] < s) i++; const l = far[i] - far[i - 1] || 1, u = (s - far[i - 1]) / l, dx = (p[i][0] - p[i - 1][0]) / l, dz = (p[i][1] - p[i - 1][1]) / l; return [p[i - 1][0] + dx * u * l - dz * side, p[i - 1][1] + dz * u * l + dx * side, dx, dz]; };
  /** Here and there along the way, `each` metres apart in the mean. */
  const along = (each: number, what: (s: number) => void) => { const gap = () => -each * Math.log(1 - r() * 0.999); for (let s = END + gap(); s < long - END; s += gap() + 2) what(s); };
  /** Across the whole way and the kerbs beside it, a little askew. */
  const across = (s: number, lean: number): number[] => { const h = e.w / 2 + 1.5, [x, z, dx, dz] = on(s, 0), k = lean * h; return [x - dz * h + dx * k, z + dx * h + dz * k, x + dz * h - dx * k, z - dx * h - dz * k]; };
  const wear = Math.max(0, age - 0.15) / 0.85; if (!e.d) {
    // Pipes and cables are dug for at any age; what was filled in is newer than what lies round it.
    along(street ? 260 - 150 * wear : 320, (s) => { c!.cuts.push(...across(s, (r() - 0.5) * 0.12), 0.35 + 0.35 * r(), age * r(), 0, 0); });
    if (street) {
      along(420 - 200 * wear, (s) => { const side = (r() - 0.5) * Math.max(0, e.w - 2.6), half = 0.35 + 0.35 * r(), run = Math.min(long - END - s, 8 + 22 * r()), a = age * r(); for (let t = 0; t < run; t += 6) { const [x, z] = on(s + t, side), [u, v] = on(s + Math.min(run, t + 6), side); c!.cuts.push(x, z, u, v, half, a, 0, t ? 1 : 0); } });
      along(300 - 200 * wear, (s) => { const [x, z, dx, dz] = on(s, (r() - 0.5) * Math.max(0, e.w - 2.4)), h = 0.4 + 0.9 * r(); c!.cuts.push(x - dx * h, z - dz * h, x + dx * h, z + dz * h, 0.35 + 0.45 * r(), age * r(), 0, 0); });
      // Where a house has its pipes and cables the street is opened again and again: a few cuts close together, from the kerb to the middle, of different years.
      if (age > 0.4) along(150 - 85 * wear, (s) => {
        const side = r() < 0.5 ? 1 : -1; for (let n = 2 + Math.floor(3 * r()), t = s; n > 0 && t < long - END; n--, t += 1.5 + 4 * r()) {
          if (r() < 0.6) { const [a, b] = on(t, side * (e.w / 2 + 1.5)), [u, v] = on(t + 0.3 * (r() - 0.5), side * e.w * (r() < 0.3 ? -0.2 : 0.04)); c!.cuts.push(a, b, u, v, 0.3 + 0.3 * r(), age * r(), 0, 0); }
          else { const [x, z, dx, dz] = on(t, side * Math.max(0, e.w / 2 - 1.1) * r()), h = 0.4 + 0.7 * r(); c!.cuts.push(x - dx * h, z - dz * h, x + dx * h, z + dz * h, 0.35 + 0.35 * r(), age * r(), 0, 0); }
        }
      });
    }
  }
  if (!street) { if (age > 0.5) along(45, (s) => { c!.seams.push(...across(s, (r() - 0.5) * 0.3), SEAM.crack + 30 + 60 * r(), 0, 0, 0); }); return c; }
  // Half of the street at a time: the seam runs down its middle, and opens first.
  if (!e.o) for (let i = 1; i < p.length; i++) c.seams.push(...p[i - 1], ...p[i], SEAM.joint + 20 + 75 * wear, 0, 0, 0);
  if (age > 0.4) along(70 - 50 * wear, (s) => { c!.seams.push(...across(s, (r() - 0.5) * 0.25), r() < 0.35 ? SEAM.tar : SEAM.crack + 30 + 70 * r() * wear, 0, 0, 0); });
  if (e.d) return c;
  const lanes = (e.o ? [1] as const : [1, -1] as const).map((d) => laneOf(e, d));
  along(48, (s) => { const l = lanes[Math.floor(r() * lanes.length)], i = Math.min(l.length - 1, Math.round((s / long) * (l.length - 1))), [x, z] = l[i], a = r() * 0.7 - 0.35, [, , dx, dz] = on(s, 0); c!.covers.push(x - dz * a, z + dx * a, x - dz * a, z + dx * a, 0.33, r(), 1, 0); });
  for (let s = END + 24 * r(); s < long - END; s += 34 + 14 * r()) c.drains.push(...across(s, 0), 0, 0, 0, 0);
  return c;
}
