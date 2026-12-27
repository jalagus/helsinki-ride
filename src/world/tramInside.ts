// What a tram is inside: floor, ceiling, seats, poles, the driver's cab, and the leaves of its doors; and who sits and stands where.
import * as THREE from 'three';

/** Metres: length of the end parts and the middle one, half the width, floor of the body, its roof, and what people stand on. */
export const END = 9.9, MID = 7.2, HALF = 1.2, SILL = 0.24, ROOF = 3.36, FLOOR = 0.36;
/** Middles of the doors along each part, from its middle towards its own front, half their width and their top. */
export const DOORS = { end: [1.9, -2.6], mid: [0.05] } as const, DOOR = 0.66, LINTEL = 2.62;
/** Doors are on the right of the way it goes: on this side of each part's own x. The last part is an end part turned round. */
export const doorSide = (part: number) => (part === 2 ? 1 : -1);
/** Rows of seats stand this far apart, two seats on each side of the aisle, this far from the middle. */
const ROW = 0.86, SEATS = [0.47, 0.90];
/** Height of the hips over the floor, sitting and standing. */
const SIT = 0.52, STAND = 0.92;

/** The rows of a part, from its middle: where pairs of seats stand on one side, away from the cab and, on the side with `doors`, from those. */
export function rows(end: boolean, doors: boolean): number[] {
  const len = end ? END : MID, out: number[] = [], far = end ? 2.1 : len / 2 - 0.45;
  for (let z = -len / 2 + 0.62; z <= far; z += ROW) if (!doors || (end ? DOORS.end : DOORS.mid).every((d) => Math.abs(z - d) > DOOR + 0.42)) out.push(z);
  return out;
}
/** Poles beside the doors and in the aisle, which those who stand hold on to. */
export const poles = (end: boolean, side: number): [x: number, z: number][] => (end ? DOORS.end : DOORS.mid).flatMap((d) => [-1, 1].map((s) => [side * 0.62, d + s * (DOOR + 0.16)] as [number, number]).filter(([, z]) => !end || z < 2.6));

export type Pose = 'sit' | 'stand' | 'drive';
/** Someone in a tram: the part they are in, the place of their hips there, the way they face, and a number that says who they are. */
export interface Rider { part: number; x: number; y: number; z: number; turn: number; pose: Pose; who: number }
const any = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Who is in a tram. Another `seed`, other people. */
export function ridersOf(seed: number): Rider[] {
  const out: Rider[] = [{ part: 0, x: 0, y: FLOOR + 0.66, z: 3.36, turn: 0, pose: 'drive', who: Math.floor(any(seed) * 997) }], full = 0.26 + 0.3 * any(seed + 0.5); let n = 1;
  for (const part of [0, 1, 2]) for (const side of [-1, 1]) {
    const end = part !== 1, doors = side === doorSide(part);
    for (const z of rows(end, doors)) for (const x of SEATS) { n++; if (any(seed * 3.7 + n) < full * (x > 0.6 ? 1.35 : 0.65)) out.push({ part, x: side * x, y: FLOOR + SIT, z, turn: 0, pose: 'sit', who: Math.floor(any(seed + n * 1.9) * 997) }); }
    if (doors) for (const [x, z] of poles(end, side)) { n++; if (any(seed * 5.3 + n) < 0.4) { const turn = (any(n + seed * 2.1) - 0.5) * 1.6 + (any(n * 3 + seed) < 0.5 ? 0 : Math.PI); const hold = [-0.24 * Math.cos(turn) + 0.27 * Math.sin(turn), 0.24 * Math.sin(turn) + 0.27 * Math.cos(turn)]; out.push({ part, x: x - hold[0], y: FLOOR + STAND, z: z - hold[1], turn, pose: 'stand', who: Math.floor(any(seed + n * 2.3) * 997) }); } }
  }
  // Nobody stands in someone's lap, or where another stands.
  return out.filter((r, i) => Math.abs(r.x) < HALF - 0.24 && !out.some((o, k) => o.part === r.part && r.pose === 'stand' && (o.pose !== 'stand' || k < i) && k !== i && Math.hypot(o.x - r.x, o.z - r.z) < 0.4));
}

/** How far the doors are open, 0 to 1: `wait` seconds are left of a stop of `dwell`. They are shut well before it leaves. */
export function doorsOpen(wait: number, dwell: number): number {
  const ease = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  return wait <= 0 ? 0 : Math.min(ease((dwell - 0.9 - wait) / 1.7), ease((wait - 1.4) / 2.0));
}

/** Kinds of `aPart` beyond the four of the outside: 4 frame of a leaf, 5 its pane, 6 floor, 7 light walls, 8 cloth of seats, 9 poles, 10 lamps, 11 dark things. Only drawn from near by. */
export type Piece = [geometry: THREE.BufferGeometry, kind: number, /** Only where the doors are on this side of x, 0 always. */ only: number, /** Which way it slides as the doors open. */ slide: number];
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const pole = (x: number, z: number, lo: number, hi: number) => new THREE.CylinderGeometry(0.017, 0.017, hi - lo, 8, 1, true).translate(x, (lo + hi) / 2, z);

function seats(x: number, z: number): THREE.BufferGeometry[] {
  const back = new THREE.BoxGeometry(0.41, 0.56, 0.06, 4, 4, 1), p = back.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.205, v = p.getY(i) / 0.28; p.setXYZ(i, p.getX(i) * (1 - 0.14 * Math.max(0, v) ** 3), p.getY(i) * (1 - 0.05 * u * u), p.getZ(i) + 0.035 * u * u); }
  back.computeVertexNormals(); return [back.rotateX(-0.14).translate(x, FLOOR + 0.78, z - 0.235), box(0.41, 0.075, 0.42, x, FLOOR + 0.42, z + 0.0)];
}
export function inside(end: boolean): Piece[] {
  const len = end ? END : MID, out: Piece[] = [], cab = 2.72, from = -len / 2 + 0.05, to = end ? 4.35 : len / 2 - 0.05, mid = (from + to) / 2, add = (g: THREE.BufferGeometry, kind: number, only = 0, slide = 0) => out.push([g, kind, only, slide]);
  add(box(2.3, 0.04, to - from, 0, FLOOR - 0.02, mid), 6); add(box(2.24, 0.03, (end ? cab : to) - from, 0, 2.72, ((end ? cab : to) + from) / 2), 7);
  for (const s of [-1, 1]) {
    add(box(0.13, 0.02, (end ? cab : to) - from - 0.5, s * 0.5, 2.70, ((end ? cab : to) + from) / 2), 10);
    for (const only of [-1, 1]) {
      const doors = only === s;
      for (const z of rows(end, doors)) for (const x of SEATS) { for (const g of seats(s * x, z)) add(g, 8, only); add(box(0.05, 0.38, 0.3, s * x, FLOOR + 0.19, z), 11, only); }
      if (!doors) continue;
      for (const [x, z] of poles(end, s)) add(pole(x, z, FLOOR, 2.71), 9, only);
      for (const d of end ? DOORS.end : DOORS.mid) for (const w of [-1, 1]) {
        // Two leaves that come out a little and slide apart along the side.
        const z = d + w * DOOR / 2, x = s * (HALF - 0.012), h = LINTEL - FLOOR;
        for (const e of [-1, 1]) add(box(0.036, h, 0.052, x, FLOOR + h / 2, z + e * (DOOR / 2 - 0.029)), 4, only, w);
        add(box(0.036, 0.15, DOOR - 0.006, x, FLOOR + 0.075, z), 4, only, w); add(box(0.036, 0.08, DOOR - 0.006, x, LINTEL - 0.04, z), 4, only, w);
        add(pole(s * (HALF - 0.07), z - w * 0.2, FLOOR + 0.75, FLOOR + 1.45), 9, only, w);
        add(box(0.012, h - 0.2, DOOR - 0.1, x, FLOOR + h / 2 + 0.03, z), 5, only, w);
      }
    }
    // Rails under the ceiling.
    const l = (end ? cab : to) - from - 0.4; add(new THREE.CylinderGeometry(0.015, 0.015, l, 8, 1, true).rotateX(Math.PI / 2).translate(s * 0.32, 2.28, ((end ? cab : to) + from) / 2), 9);
  }
  if (end) {
    // The cab: a wall behind it with a door, the desk under the windscreen, and the driver's seat.
    for (const s of [-1, 1]) add(box(0.72, 2.34, 0.05, s * 0.78, FLOOR + 1.17, cab), 7); add(box(0.84, 0.9, 0.04, 0, FLOOR + 0.45, cab), 7); add(box(0.84, 0.3, 0.04, 0, 2.56, cab), 7); add(box(2.2, 0.03, 0.9, 0, 2.72, cab + 0.45), 11);
    add(box(1.7, 0.62, 0.42, 0, FLOOR + 0.46, 4.02), 11); add(box(1.0, 0.05, 0.3, 0, FLOOR + 0.80, 3.92), 11); for (const x of [-0.34, 0.34]) add(box(0.26, 0.18, 0.03, x, FLOOR + 0.92, 4.06), 11);
    add(box(0.5, 0.09, 0.46, 0, FLOOR + 0.54, 3.36), 11); add(box(0.46, 0.68, 0.09, 0, FLOOR + 0.94, 3.08), 11); add(box(0.24, 0.17, 0.07, 0, FLOOR + 1.37, 3.05), 11); add(box(0.2, 0.5, 0.2, 0, FLOOR + 0.25, 3.36), 11);
  }
  return out;
}
