// A rough drawing of the whole world: one small file (`tools/sketch.mjs` makes it from the finished sheets) that is here long before any block is.
// The map screen is painted from it, and `sketchDraw.ts` makes of it what one sees until the real ground, houses and trees of a place have been built. All in the world's metres (`plane.ts`).
import { BASE } from './base';
import { unpacked } from './tileFile';

/** Classes of ground as in surfaces.ts, WATER and SOLID included; and beyond all maps: */
export const BEYOND = 254;
/** A flat list of numbers in the file: where it begins and how many there are. */
type Part = [from: number, count: number];
export interface SketchHead {
  /** Goes up when the format changes. */
  v: 1;
  /** North-west corner of the world, and metres each way. */
  x: number; z: number; wide: number; high: number;
  /** Metres between two classes of ground, and between two heights. */
  fine: number; coarse: number;
  /** The land round about: north-west corner, metres between points, points each way. */
  far: { x: number; z: number; step: number; w: number; h: number };
  /** Bridges: the outline of the deck and its middle line with heights. */
  bridges: { o: [number, number][]; p: [number, number, number][] }[];
  streets: { n: string; big: 0 | 1; p: [number, number][] }[];
  places: { n: string; k: string; x: number; z: number }[];
  /** Colours of houses. */
  paints: string[];
  parts: Record<'ground' | 'heights' | 'far' | 'cover' | 'houses' | 'corners' | 'trees', Part>;
}
export interface Sketch extends Omit<SketchHead, 'parts' | 'v'> {
  /** Class of ground every `fine` metres, row by row from the north-west. */
  ground: Uint8Array; gw: number; gh: number;
  /** Tenths of a metre every `coarse` metres, points on both edges; under 0 in the sea. */
  heights: Int16Array; hw: number; hh: number;
  /** Land beyond the maps: metres above the sea (0 is sea) and what grows there, as in farShore.ts. */
  farHeights: Uint8Array; cover: Uint8Array;
  /** Six numbers a house: foot and eaves in tenths of a metre, colour of the walls, twice the colour of the roof and 1 more for a pitched one, first corner, corners. The corners are in steps from the north-west, `STEPS` to a metre. */
  houses: Uint32Array; corners: Uint16Array;
  /** Four numbers a tree: x and z in steps from the north-west, height in tenths, 1 for a conifer. */
  trees: Uint16Array;
}

export const HOUSE = 6, TREE = 4;
/** Steps to a metre in the places of houses and trees. They are kept in 16 bits: five to a metre reach 13 km, ten only 6.5 km, which is less than the world is long. */
export const STEPS = 5;
/** Numbers for 16 bits. One that does not fit would come back somewhere else without a word, so it stops the build. */
export function short(a: readonly number[]): Uint16Array { for (const v of a) if (!(v >= 0 && v <= 65535)) throw new Error(`${v} does not fit into 16 bits: the world has outgrown STEPS`); return Uint16Array.from(a); }

/** Pack as a list of heads and numbers. Numbers of 16 bits are kept as differences from one to the next, low bytes first: that halves the file. */
export function writeSketch(s: Sketch): Uint8Array {
  const { ground, heights, farHeights, cover, houses, corners, trees, ...more } = s, blocks: Uint8Array[] = [], parts = {} as SketchHead['parts']; let at = 0;
  const rest: Partial<typeof more> = { ...more }; delete rest.gw; delete rest.gh; delete rest.hw; delete rest.hh; // they follow from the others
  const put = (name: keyof SketchHead['parts'], b: Uint8Array, count: number) => { parts[name] = [at, count]; blocks.push(b); at += b.length; };
  put('ground', ground, ground.length); put('heights', packed(heights, 1), heights.length); put('far', farHeights, farHeights.length); put('cover', cover, cover.length);
  put('houses', new Uint8Array(houses.buffer, houses.byteOffset, houses.byteLength), houses.length); put('corners', packed(corners, 2), corners.length); put('trees', packed(trees, TREE), trees.length);
  const head: SketchHead = { v: 1, ...(rest as Omit<SketchHead, 'v' | 'parts'>), parts }, text = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + text.length + at);
  new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4); let to = 4 + text.length; for (const b of blocks) { out.set(b, to); to += b.length; }
  return out;
}
/** `lanes`: how many numbers belong together, each told from the same one before. */
function packed(a: Int16Array | Uint16Array, lanes: number): Uint8Array {
  const n = a.length, out = new Uint8Array(n * 2); for (let k = 0; k < n; k++) { const d = (a[k] - (k >= lanes ? a[k - lanes] : 0)) & 0xffff, z = ((d << 1) ^ (d & 0x8000 ? 0xffff : 0)) & 0xffff; out[k] = z & 255; out[n + k] = z >> 8; } return out;
}
function unpack<T extends Int16Array | Uint16Array>(b: Uint8Array, n: number, lanes: number, to: T): T {
  for (let k = 0; k < n; k++) { const z = b[k] | (b[n + k] << 8), d = (z >> 1) ^ (z & 1 ? 0xffff : 0); to[k] = d + (k >= lanes ? to[k - lanes] : 0); } return to;
}

export function readSketch(file: ArrayBuffer): Sketch {
  const size = new DataView(file).getUint32(0, true), { v, parts, ...rest } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))) as SketchHead; if (v !== 1) throw new Error('Could not load the sketch: another version');
  const bytes = (name: keyof typeof parts, each: number) => new Uint8Array(file, 4 + size + parts[name][0], parts[name][1] * each), n = (name: keyof typeof parts) => parts[name][1];
  return {
    ...rest, gw: rest.wide / rest.fine, gh: rest.high / rest.fine, hw: rest.wide / rest.coarse + 1, hh: rest.high / rest.coarse + 1, ground: bytes('ground', 1), farHeights: bytes('far', 1), cover: bytes('cover', 1),
    heights: unpack(bytes('heights', 2), n('heights'), 1, new Int16Array(n('heights'))), corners: unpack(bytes('corners', 2), n('corners'), 2, new Uint16Array(n('corners'))), trees: unpack(bytes('trees', 2), n('trees'), TREE, new Uint16Array(n('trees'))),
    houses: new Uint32Array(bytes('houses', 4).slice().buffer),
  };
}

let coming: Promise<Sketch> | null = null;
/** The same file for everyone who asks. After a failure the next one to ask tries again. */
export function loadSketch(): Promise<Sketch> {
  return (coming ??= fetch(`${BASE}map/sketch.bin.gz`).then(async (res) => { if (!res.ok) throw new Error(`Could not load the sketch (${res.status})`); return readSketch(await unpacked(await res.blob())); }).catch((e) => { coming = null; throw e; }));
}

/** Class of the ground at a place, or BEYOND. */
export function classAt(s: Sketch, x: number, z: number): number {
  const i = Math.floor((x - s.x) / s.fine), j = Math.floor((z - s.z) / s.fine); return i < 0 || j < 0 || i >= s.gw || j >= s.gh ? BEYOND : s.ground[j * s.gw + i];
}
/** Height of the ground in metres; beyond the maps that of the land round about. */
export function heightAt(s: Sketch, x: number, z: number): number {
  const u = (x - s.x) / s.coarse, v = (z - s.z) / s.coarse, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= s.hw - 1 || j >= s.hh - 1) return farAt(s, x, z);
  const f = u - i, g = v - j, h = (a: number, b: number) => s.heights[b * s.hw + a]; return ((h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g) / 10;
}
export function farAt({ far, farHeights }: Pick<Sketch, 'far' | 'farHeights'>, x: number, z: number): number {
  const u = (x - far.x) / far.step, v = (z - far.z) / far.step, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= far.w - 1 || j >= far.h - 1) return 0;
  const f = u - i, g = v - j, h = (a: number, b: number) => farHeights[b * far.w + a]; return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g;
}
