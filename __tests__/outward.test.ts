// The normals of the shared pieces of buildings point out of them. A face the wrong way round looks right, as both sides are drawn and lit, but the shadow of the sun is asked for a step along the normal: inside a wall there is always shade.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { box, Mesher } from '../src/world/buildings';
import { chimney, deck, flagpole, front, look, Plan, plinth, portal, roof } from '../src/world/kit';
import { pierced } from '../src/world/manor';
import { bars, joints, mass, plant, post, roofOver, solar } from '../src/world/north/masses';
import { parkShape } from '../src/world/skateDraw';
import { beam, C, cap, clockwise, FLAT, flight, glass, ledge, lump, type P2, railing, retain, sign, walls } from '../src/world/shapes';
import { STYLE, TEXTURE } from '../src/world/styles';
import type { Terrain } from '../src/world/terrain';
import { wing } from '../src/world/underpass';

const grey = C('#888888'), brick = look('#aa8877', TEXTURE.brick, '#222222', '#ffffff'), slant = new Plan([3, 7], [9, 10]), L: P2[] = clockwise([[0, 0], [10, 0], [10, 4], [4, 4], [4, 9], [0, 9]]);
/** Walls that look all ways, none of them along an axis. */
const sides = slant.sides(0, 8, 0, 5);
interface Face { n: THREE.Vector3; mid: THREE.Vector3; v: THREE.Vector3[] }
function made(work: (m: Mesher) => void): Face[] {
  const m = new Mesher(), out: Face[] = []; m.fine = new Mesher(); work(m);
  for (const q of [m, m.fine]) for (let i = 0; i < q.pos.length; i += 9) { const v = [0, 3, 6].map((k) => new THREE.Vector3().fromArray(q.pos, i + k)); out.push({ n: new THREE.Vector3().fromArray(q.nor, i), mid: v[0].clone().add(v[1]).add(v[2]).divideScalar(3), v }); }
  return out;
}
const name = (f: Face) => `${f.n.toArray().map((x) => x.toFixed(2))} at ${f.mid.toArray().map((x) => x.toFixed(2))}`;
/** Faces whose corners go round the other way than their normal says: Three takes the normal of such a face for its back. */
const twisted = (all: Face[]) => all.filter(({ n, v }) => { const w = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); return w.length() > 1e-9 && w.dot(n) < 0; });
/** Faces told to look another way than they lie: from between the two they are lit as their own back. */
const askew = (all: Face[]) => all.filter(({ n, v }) => { const w = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])); return w.length() > 1e-6 && Math.abs(w.normalize().dot(n)) < 0.99; });
/** Faces that hang together at their corners. */
function hanging(all: Face[]): Face[][] {
  const by = new Map<string, number>(), up = all.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  all.forEach((f, i) => { for (const p of f.v) { const k = p.toArray().map((x) => x.toFixed(4)).join(), j = by.get(k); if (j === undefined) by.set(k, i); else up[root(i)] = root(j); } });
  const out = new Map<number, Face[]>(); all.forEach((f, i) => { const r = root(i); out.set(r, [...(out.get(r) ?? []), f]); }); return [...out.values()];
}
/** How often a ray that leaves a face along its normal goes through the rest of the piece: an odd number of times where the normal points inwards. It starts a hair behind the face, for another may stand against it. */
function through(f: Face, piece: Face[]) {
  const ray = new THREE.Ray(f.mid.clone().addScaledVector(f.n, -1e-5), f.n.clone().addScaledVector(new THREE.Vector3(0.0131, 0.0173, 0.0119), 1).normalize()), hit = new THREE.Vector3(); return piece.filter((q) => q !== f && ray.intersectTriangle(q.v[0], q.v[1], q.v[2], false, hit)).length;
}
/** Closed, or open below only, as what stands on the ground is. */
function isClosed(piece: Face[]) {
  const edges = new Map<string, { n: number; y: number }>(), low = Math.min(...piece.flatMap((f) => f.v.map((p) => p.y)));
  for (const { v } of piece) for (let k = 0; k < 3; k++) { const e = [v[k], v[(k + 1) % 3]], key = e.map((p) => p.toArray().map((x) => x.toFixed(4)).join()).sort().join('|'), was = edges.get(key); edges.set(key, { n: (was?.n ?? 0) + 1, y: Math.max(e[0].y, e[1].y) }); }
  return piece.length > 2 && [...edges.values()].every(({ n, y }) => n % 2 === 0 || y < low + 1e-3);
}
/** Block by block, as they were drawn: 12 triangles, or 10 without the bottom, since blocks run into each other and share corners. What is no block goes by its corners. */
function pieces(all: Face[]): Face[][] {
  const out: Face[][] = [], rest: Face[] = []; for (let i = 0; i < all.length;) { const n = [12, 10].find((k) => { const run = all.slice(i, i + k); return run.length === k && hanging(run).length === 1 && isClosed(run); }); if (n) { out.push(all.slice(i, i + n)); i += n; } else rest.push(all[i++]); }
  return [...out, ...hanging(rest)];
}
/** Open at its ends and thin: a rail. The walls round a court are open too, and rightly look inwards. */
const isTube = (piece: Face[]) => piece.length === 8 && !isClosed(piece) && Math.min(...piece.flatMap(({ v }) => v.map((p, k) => p.distanceTo(v[(k + 1) % 3])))) < 0.1 && piece.reduce((s, f) => s.add(f.n), new THREE.Vector3()).length() < 1e-3;
const inwards = (all: Face[]) => pieces(all).filter(isClosed).flatMap((p) => p.filter((f) => through(f, p) % 2 === 1)).map(name).concat(pieces(all).filter(isTube).flatMap((p) => towards(p, p.reduce((s, f) => s.add(f.mid), new THREE.Vector3()).divideScalar(p.length))));
/** For pieces with an open back: everything looks away from `from`. */
const towards = (all: Face[], from: THREE.Vector3) => all.filter((f) => f.mid.clone().sub(from).dot(f.n) < -1e-6).map(name);

const flat = { side: () => 0, ground: () => 0 } as unknown as Terrain;
const CLOSED: Record<string, (m: Mesher) => void> = {
  box: (m) => box(m, 1, 2, 0.6, 0.8, 2, 1, 0, 3, grey, 0.2),
  beam: (m) => sides.forEach((s) => { beam(m, s, 0.5, 2, 0, 0.3, 1, 2, grey); beam(m, s, 3, 4, -0.2, 0.1, 1, 2, grey, [STYLE.plain, TEXTURE.rock, 0.4]); beam(m, s, 4.1, 4.6, 0, 0.1, 1, 2, grey, [STYLE.plain, TEXTURE.cast, 0.4]); }),
  railing: (m) => railing(m, [0, 1, 0], [3, 2, 4]),
  flight: (m) => flight(m, { a: [0, 0, 0], b: [3, 4, 2], w: 2, n: 8 } as Parameters<typeof flight>[1], [-1, 1]),
  retain: (m) => retain(m, flat, [[0, 0], [5, 1], [9, 6]], [0, 9], grey, FLAT, 1, true),
  chimney: (m) => chimney(m, slant, 2, 2, 0.8, 0.6, 3, 6), flagpole: (m) => flagpole(m, 1, 2, 0), plinth: (m) => sides.forEach((s) => plinth(m, s, 0, 0.5)),
  deck: (m) => sides.forEach((s) => deck(m, s, 0.5, 4, 2, 1, 3.4, 3, grey)), portal: (m) => sides.forEach((s) => portal(m, s, 2, 2, 0)),
  front: (m) => sides.forEach((s) => front(m, s, 0, 3, [[1.2, 1, 1, 2, 3, 2]], brick, [[3.2, 1, 0.1, 2.2]])),
  mass: (m) => mass(m, L, 0, 6, { look: brick, edge: grey, windows: [[5, 0, 1.4, 1, 2.4]], holes: [[[1, 1], [3, 1], [3, 3], [1, 3]]], joint: [1.2, 3, grey] }),
  joints: (m) => sides.forEach((s) => joints(m, s, 0, 3, 1, [1, 2], grey)), bars: (m) => sides.forEach((s) => bars(m, s, 1, 2, 0, 2, 0.1, grey)), plant: (m) => plant(m, slant, 3, [[1, 1, 1, 1, 1]]), post: (m) => post(m, 1, 2, 0.1, 0, 3, grey),
};
it.each(Object.entries(CLOSED))('%s: no face looks into its own piece', (_, work) => { const all = made(work); expect(pieces(all).filter(isClosed).length).toBeGreaterThan(0); expect(inwards(all)).toEqual([]); expect(twisted(all).concat(askew(all)).map(name)).toEqual([]); });

const SQUARE = slant.ring(0, 8, 0, 5), HEART = new THREE.Vector3(...(slant.at(4, 2.5, 1.5) as [number, number, number]));
const ROUND: Record<string, [work: (m: Mesher) => void, heart?: THREE.Vector3]> = {
  walls: [(m) => walls(m, clockwise(SQUARE), 0, 3, grey, STYLE.plain, 0)], lump: [(m) => lump(m, SQUARE, 0, 3, grey)], ledge: [(m) => ledge(m, clockwise(SQUARE), 0.3, 1, 2, grey)], cap: [(m) => cap(m, SQUARE, 3, grey)], underside: [(m) => cap(m, clockwise(SQUARE), 0, grey, STYLE.roof, false)], roofOver: [(m) => roofOver(m, SQUARE, 3)],
  glass: [(m) => sides.forEach((s) => glass(m, s, 1, 2, 0, 3, 0.02, 1, 3))], gable: [(m) => roof(m, slant, 0, 8, 0, 5, 3, { cover: 'tile', c: '#884433', pitch: 0.7, gable: brick }), HEART.clone().setY(4.8)], hipped: [(m) => roof(m, slant, 0, 8, 0, 5, 3, { cover: 'sheet', c: '#884433', pitch: 0.7, hip: [2, 2] }), HEART.clone().setY(4.8)],
  wing: [(m) => wing(m, (o, q, y) => slant.at(1 + o, 2.35 + q, y), (o) => 3 - 0.9 * o, 0), new THREE.Vector3(...(slant.at(2.25, 2.5, 0) as [number, number, number]))],
  solar: [(m) => solar(m, slant, 0, 4, 0, 3, 3), HEART.clone().setY(-50)],
};
it.each(Object.entries(ROUND))('%s: every face looks away from the middle', (_, [work, heart]) => { const all = made(work), solid = pieces(all).filter(isClosed).flat(); expect(all.length).toBeGreaterThan(0); expect(towards(all.filter((f) => !solid.includes(f)), heart ?? HEART)).toEqual([]); expect(inwards(all)).toEqual([]); expect(twisted(all).concat(askew(all)).map(name)).toEqual([]); });

it('letters: every face looks away from the middle of its stroke or out from the wall', () => { for (const p of pieces(made((m) => sign(m, 'I', 0, 0, 0, 0.6, 0.8, 1, grey)))) { const heart = p.reduce((s, f) => s.add(f.mid), new THREE.Vector3()).divideScalar(p.length); expect(towards(p, heart)).toEqual([]); } });
it('openings: the reveals look into the opening, the wall outwards', () => {
  for (const s of sides) { const all = made((m) => pierced(m, s, 0, 3, [{ u0: 1, u1: 2, y0: 1, y1: 2 }], grey, FLAT, 0.3)), out = new THREE.Vector3(-s.dz, 0, s.dx), heart = new THREE.Vector3(...(s.at(1.5, -0.15, 1.5) as [number, number, number])), isWall = (f: Face) => Math.abs(f.n.dot(out)) > 0.99;
    expect(all.filter((f) => isWall(f) && f.n.dot(out) < 0).map(name)).toEqual([]); expect(all.filter((f) => !isWall(f) && heart.clone().sub(f.mid).dot(f.n) < 0).map(name)).toEqual([]); expect(twisted(all).concat(askew(all)).map(name)).toEqual([]); }
});
it.each([SQUARE, [...SQUARE].reverse()].map((o, i) => [i ? 'back' : 'round', o] as const))('slabs of skate places, outline %s: sides and top look outwards', (_, o) => {
  const { pos, nor } = parkShape({ of: 'concrete', flat: true, o, low: [], floor: () => 1, deck: () => 1, rims: [] }, () => 0), all = made((m) => { for (let i = 0; i < pos.length; i += 3) m.vertex(pos.slice(i, i + 3), nor.slice(i, i + 3), grey, [0, 0, 0, 0], FLAT); });
  expect(towards(all, HEART.clone().setY(0.8))).toEqual([]); expect(twisted(all).concat(askew(all)).map(name)).toEqual([]);
});
