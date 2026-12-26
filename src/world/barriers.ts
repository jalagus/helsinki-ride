// Where fences, walls, hedges and gates stand: shared by what draws them and what keeps people out of them.
import type { World } from './data';

export type Barrier = World['barriers'][number];
export type Gate = Barrier & { k: 'gate' };
export const isGate = (b: Barrier): b is Gate => b.k === 'gate';

/** Half the thickness of a post. */
export const POST = 0.21;
/** A number from 0 to 1 that is always the same for the same gate. */
export const lot = (b: Barrier, k: number) => { const v = Math.sin(b.p[0][0] * 12.9898 + b.p[0][1] * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/** Its leaves as lines on the map, from the hinge to the free end, and the middles of its posts. Leaves that stand open are swung into the garden. */
export function leaves(b: Barrier): { lines: [number, number, number, number][]; posts: [number, number][] } {
  const [ax, az] = b.p[0], [bx, bz] = b.p[b.p.length - 1], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l, s = b.o ?? 0, w = l > 2.9 ? l / 2 : l;
  const posts: [number, number][] = [[ax - ux * POST, az - uz * POST], [bx + ux * POST, bz + uz * POST]];
  // Slid aside: one leaf along the inside of the wall, past the second post (2) or the first (3), or half to each side (4).
  if (Math.abs(s) > 1) {
    const how = Math.abs(s), nx = -uz * Math.sign(s) * 0.36, nz = ux * Math.sign(s) * 0.36, long = how === 4 ? l / 2 : l;
    const past = (k: number): [number, number, number, number] => { const [px, pz] = k > 0 ? [bx, bz] : [ax, az]; return [px + nx + ux * k * 0.05, pz + nz + uz * k * 0.05, px + nx + ux * k * (long + 0.1), pz + nz + uz * k * (long + 0.1)]; };
    return { lines: how === 2 ? [past(1)] : how === 3 ? [past(-1)] : [past(1), past(-1)], posts };
  }
  // A little past square, so that a car's mirrors clear them, and hung clear of the post: rough stone stands out, and the leaf would show through it.
  const swing = (x: number, z: number, way: number): [number, number, number, number] => (s ? [x + ux * way * 0.09, z + uz * way * 0.09, x + ux * way * 0.09 + (-uz * s * 0.995 - ux * way * 0.1) * w, z + uz * way * 0.09 + (ux * s * 0.995 - uz * way * 0.1) * w] : [x, z, x + ux * way * (w - 0.02), z + uz * way * (w - 0.02)]);
  return { lines: l > 2.9 ? [swing(ax, az, 1), swing(bx, bz, -1)] : [swing(ax, az, 1)], posts };
}
/** What of barriers stops people: a gate only where its leaves are. */
export const barrierLines = (b: Barrier): [number, number, number, number][] => (isGate(b) ? leaves(b).lines : b.p.slice(1).map((q, i) => [...b.p[i], ...q] as [number, number, number, number]));
