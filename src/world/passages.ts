// Ways through a house: the gateway to a courtyard, a street under an upper storey. The house keeps its shape and has openings, `t` in the map (tools/map/passages.py).
import * as THREE from 'three';
import type { Mesher } from './buildings';
import type { Building, Passage } from './data';
import { STYLE } from './styles';

interface Line { ax: number; az: number; dx: number; dz: number; len: number }
const REACH = 1.6; // metres: how far from the end of a passage the wall it opens in may be, since walls stand askew to it

/** Its direction and length. */
const course = ([ax, az, bx, bz]: Passage) => { const len = Math.hypot(bx - ax, bz - az) || 1e-6; return { ux: (bx - ax) / len, uz: (bz - az) / len, len }; };
/** Height of the ceiling: level, and high enough above the highest end of all stretches of the passage. */
export const ceilingOf = (t: Passage, all: Passage[], ground: (x: number, z: number) => number, top: number) => Math.min(top - 0.4, Math.max(...along(all, t).map((q) => Math.max(ground(q[0], q[1]), ground(q[2], q[3])))) + t[5]);

/** Where the side of a passage, `o` metres from its middle, crosses a wall: metres along the passage and along the wall. */
function meet(t: Passage, o: number, w: Line): [number, number] | null {
  const { ux, uz } = course(t), d = ux * w.dz - uz * w.dx; if (Math.abs(d) < 0.25) return null;
  const x = w.ax - (t[0] - uz * o), z = w.az - (t[1] + ux * o); return [(x * w.dz - z * w.dx) / d, (x * uz - z * ux) / d];
}

/** All stretches of the passage that this one belongs to. */
function along(all: Passage[], t: Passage): Passage[] {
  const out = [t], joined = (p: Passage, q: Passage) => Math.hypot(p[2] - q[0], p[3] - q[1]) < 0.02;
  for (const p of out) for (const q of all) if (!out.includes(q) && (joined(p, q) || joined(q, p))) out.push(q);
  return out;
}

/** The openings a wall has for them: from, to (metres along it), and which passage. */
export function openings(passages: Passage[] | undefined, w: Line): [number, number, Passage][] {
  return (passages ?? []).flatMap((t): [number, number, Passage][] => {
    const { len } = course(t), at = [-t[4] / 2, t[4] / 2].map((o) => meet(t, o, w)); if (!at[0] || !at[1]) return [];
    const s = (at[0][0] + at[1][0]) / 2; if (Math.min(Math.abs(s), Math.abs(s - len)) > REACH) return [];
    const u0 = Math.max(0, Math.min(at[0][1], at[1][1])), u1 = Math.min(w.len, Math.max(at[0][1], at[1][1])); return u1 - u0 > 0.3 ? [[u0, u1, t]] : [];
  });
}

/** Its two side walls, from the outer wall at one end to that at the other: ax, az, bx, bz. Where a passage bends, `all` has the next stretch, and the walls of both meet in the corner. */
export function sides(t: Passage, rings: [number, number][][], all: Passage[] = []): [number, number, number, number][] {
  const { ux, uz, len } = course(t), next = all.find((q) => q !== t && Math.hypot(q[0] - t[2], q[1] - t[3]) < 0.02), last = all.find((q) => q !== t && Math.hypot(q[2] - t[0], q[3] - t[1]) < 0.02);
  /** Half the turn from one stretch to the next, as its tangent: the walls meet that much sooner or later, times their distance from the middle. */
  const turn = (p: Passage, q: Passage) => { const u = course(p), v = course(q); return Math.tan(Math.atan2(u.ux * v.uz - u.uz * v.ux, u.ux * v.ux + u.uz * v.uz) / 2); };
  return [-t[4] / 2, t[4] / 2].map((o) => {
    let s0 = 0, s1 = len, d0 = REACH, d1 = REACH;
    for (const r of rings) r.forEach(([ax, az], i) => {
      const [bx, bz] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return;
      const at = meet(t, o, { ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, len: l }); if (!at || at[1] < -0.01 || at[1] > l + 0.01) return;
      if (Math.abs(at[0]) < d0) { d0 = Math.abs(at[0]); s0 = at[0]; } if (Math.abs(at[0] - len) < d1) { d1 = Math.abs(at[0] - len); s1 = at[0]; }
    });
    if (last) s0 = o * turn(last, t); if (next) s1 = len - o * turn(t, next);
    const on = (s: number): [number, number] => [t[0] + ux * s - uz * o, t[1] + uz * s + ux * o]; return [...on(s0), ...on(s1)];
  });
}

/** Is this place in one of them? */
export const inPassage = (passages: Passage[] | undefined, x: number, z: number) => (passages ?? []).some((t) => {
  const { ux, uz, len } = course(t), dx = x - t[0], dz = z - t[1], s = dx * ux + dz * uz; return s > -REACH && s < len + REACH && Math.abs(-dx * uz + dz * ux) < t[4] / 2;
});

/** What one sees inside: two walls and a ceiling. The openings in the outer walls are cut by `addBuilding`. */
export function lining(m: Mesher, b: Building, rings: [number, number][][], ground: (x: number, z: number) => number, top: number, colour: THREE.Color, texture: number, seed: number) {
  for (const t of b.t ?? []) {
    const lid = ceilingOf(t, b.t!, ground, top), [p, q] = sides(t, rings, b.t), { ux, uz } = course(t), wall = colour.clone().lerp(new THREE.Color('#cfccc4'), 0.25), pale = new THREE.Color('#c9c7c1');
    for (const [[ax, az, bx, bz], o] of [[p, 1], [q, -1]] as const) {
      const l = Math.hypot(bx - ax, bz - az), low = Math.min(ground(ax, az), ground(bx, bz)) - 0.6, n = [-uz * o, 0, ux * o], c = [[ax, low, az], [ax, lid, az], [bx, lid, bz], [bx, low, bz]], w = [[0, 0, 0, 3], [0, lid - low, 0, 3], [l, lid - low, 0, 3], [l, 0, 0, 3]];
      // Seen from inside, whichever way it was laid.
      const turn = o > 0; m.quad(turn ? c : [...c].reverse(), n, wall, turn ? w : [...w].reverse(), [STYLE.plain, texture + 128, seed]);
    }
    const c = [[p[0], lid, p[1]], [p[2], lid, p[3]], [q[2], lid, q[3]], [q[0], lid, q[1]]], e1 = [c[1][0] - c[0][0], c[1][2] - c[0][2]], e2 = [c[3][0] - c[0][0], c[3][2] - c[0][2]], down = e1[1] * e2[0] - e1[0] * e2[1] < 0, w = c.map(([x, , z]) => [x * ux + z * uz, -x * uz + z * ux, 0, 3]);
    m.quad(down ? c : [...c].reverse(), [0, -1, 0], pale, down ? w : [...w].reverse(), [STYLE.plain, 0, seed]);
  }
}
