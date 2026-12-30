// Finds a place for everything on the streets of a sheet that the map has only roughly, or not at all: lamps out of the roadway, posts for wires, signs, traffic lights. Run by tools/settle.mjs before tools/map/merge.py, so that the game need not do it at every start, and a block need not know the rest of its sheet.
import { MeshStandardMaterial } from 'three';
import { areaBy } from '../src/areas';
import { placesOf } from '../src/world/held';
import { finish } from '../src/world/parts';
import { scatterBoulders } from '../src/world/boulders';
import { type AreaId } from '../src/world/crossings';
import { parseMap, type Rail } from '../src/world/data';
import { hang, type Hung } from '../src/world/hung';
import { playthings } from '../src/world/playground';
import { settle } from '../src/world/props';
import { heldAt, overhead, tracksOf } from '../src/world/rails';
import { junctions, type Junction } from '../src/world/signals';
import { type Pole, poles } from '../src/world/signs';
import { SeaBed } from '../src/world/seabed';
import { Terrain } from '../src/world/terrain';
import { furnish } from '../src/world/yards';

// Labels are painted on canvases: here nobody looks at them.
const ctx: unknown = new Proxy({}, { get: (t: Record<PropertyKey, unknown>, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 200 }) : k === 'createImageData' || k === 'getImageData' ? (a: number, b: number, c?: number, d?: number) => ({ data: new Uint8ClampedArray(4 * (c ?? a) * (d ?? b)) }) : () => ctx, set: (t, k, v) => { t[k] = v; return true; } });
(globalThis as { document?: unknown }).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }), createElementNS: () => ({ style: {} }) };

export interface Settled {
  /** These replace what the map has. */
  lamps: import('../src/world/data').World['lamps']; bins: number[][]; benches: number[][]; shelters: number[][];
  /** Lamps on wires, wires over tram tracks, traffic lights and signs, each with its posts. */
  hung: Hung[]; masts: Hung[]; lights: Junction[]; signs: Pole[]; /** What the map keeps of each tram track. */ tracks: Pick<Rail, 'y' | 'r' | 'w' | 'h'>[];
  /** Boulders, and what is solid of the things on yards and at places made by hand. */
  stones: number[][]; posts: number[][]; walls: number[][];
  /** Where the makers in `Hand.scenes` have something: x, z, number of the maker. */
  hands: number[][];
}
export function settled(area: AreaId, json: ArrayBuffer, bin: ArrayBuffer): Settled {
  const map = parseMap(json, bin), { world } = map; world.area = area; const t = new Terrain(map), { hand } = areaBy(area); for (const w = SeaBed.make(t, world); !w.next().done;); // as `Land.build` goes about it, in that order
  const stones = scatterBoulders(world, t).map((b) => [b.x, b.z, b.r, b.turn, b.shape]); settle(world, t);
  const hung = hang(world, t), lights = junctions(world, t), signs = poles(world, t, lights.flatMap((j) => j.posts.map((p) => [p.x, p.z]))), masts = world.rails?.length ? overhead(world, t) : [];
  const patches = playthings(t, hand.patches), made = [...(hand.things?.() ?? [])], things = [...made, ...furnish(world, t, patches.flatMap((k) => k.spots))];
  const plain = new MeshStandardMaterial(), hands = (hand.scenes ?? []).flatMap((make, k) => { const s = make({ world, terrain: t, facade: plain, ground: plain, time: { value: 0 } }), made = 'next' in s ? finish(s) : s; return [...placesOf(made.group)].map(([x, z]) => [x, z, k]); });
  return { hands, stones, posts: [...patches, ...things].flatMap((k) => k.solid), walls: things.flatMap((k) => k.lines), lamps: world.lamps, bins: world.bins, benches: world.benches, shelters: world.shelters, hung, masts, lights, signs, tracks: tracksOf(world, t).map((q) => ({ ...q.kept(), h: heldAt(q, masts) })) };
}
/** Metres to the centimetre and angles to a thousandth are plenty. */
export const short = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
