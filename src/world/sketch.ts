// A rough drawing of the world, here long before any block is (`tools/sketch.mjs` makes it from the blocks). One small file has all of it, coarsely: what is seen from kilometres away. Squares of 1200 m, a file each, have it finely
// round the player: `loadTile` puts them into `Sketch.near`, and whoever asks for a place gets the best there is.
// The map screen is painted from it, and `sketchDraw.ts` makes of it what one sees until the real ground, houses and trees of a place have been built. All in the world's metres (`plane.ts`).
import { BASE } from './base';
import { squareOf } from './nearWays';
import { unpacked } from './tileFile';

/** Classes of ground as in surfaces.ts, WATER and SOLID included; and beyond all maps: */
export const BEYOND = 254;
/** A flat list of numbers in the file: where it begins and how many there are. */
type Part = [from: number, count: number];
export interface SketchHead {
  /** Goes up when the format changes. */
  v: 2;
  /** Which world it belongs to. */
  stamp?: string;
  /** North-west corner of the world, and metres each way. */
  x: number; z: number; wide: number; high: number;
  /** Metres between two classes of ground, and between two heights. */
  fine: number; coarse: number;
  /** Steps to a metre in the places of houses and trees, which are kept in 16 bits and counted from `MARGIN` beyond the north-west corner. */
  steps: number;
  /** The fine squares there are, by their number eastwards and southwards. Only the whole knows of them. */
  tiles?: [number, number][];
  /** The land round about: north-west corner, metres between points, points each way; no points in a fine square. */
  far: { x: number; z: number; step: number; w: number; h: number };
  /** Bridges: the outline of the deck and its middle line with heights. */
  bridges: { o: [number, number][]; p: [number, number, number][] }[];
  /** Colours of houses. */
  paints: string[];
  parts: Record<'ground' | 'heights' | 'canopy' | 'far' | 'cover' | 'houses' | 'corners' | 'trees', Part> & { /** Not in files from before 2027. */ hung?: Part };
}
export interface Sketch extends Omit<SketchHead, 'parts' | 'v'> {
  /** The fine squares that are here, by `squareOf` their numbers. */
  near: Map<number, Sketch>;
  /** Class of ground every `fine` metres, row by row from the north-west. */
  ground: Uint8Array; gw: number; gh: number;
  /** Tenths of a metre every `coarse` metres, points on both edges; under 0 in the sea. */
  heights: Int16Array; hw: number; hh: number;
  /** Metres of wood that stand on each of those points, where single trees are not told. */
  canopy: Uint8Array;
  /** Land beyond the maps: metres above the sea (0 is sea) and what grows there, as in farShore.ts. */
  farHeights: Uint8Array; cover: Uint8Array;
  /** Six numbers a house: foot and eaves in tenths of a metre, colour of the walls, twice the colour of the roof and 1 more for a pitched one, first corner, corners. The corners are in steps from the north-west, `STEPS` to a metre. */
  houses: Uint32Array; corners: Uint16Array; /** Walls with balconies, `HUNG` numbers each: house, which of its sides, paint of the parapets, and `hungAs`. */ hung: Uint16Array;
  /** Four numbers a tree: x and z in steps from the north-west, height in tenths, 1 for a conifer. */
  trees: Uint16Array;
}

export const HOUSE = 6, TREE = 4, HUNG = 4;
/** How balconies hang on a wall, in one number below 2048, which a half float holds exactly: every second or third bay, the lowest storey with one (1 to 4), how much of a bay each fills, the share of places that have one, the share of those behind glass, and whether the parapets are glass, too. `roughHouse.wgsl` takes it apart. */
export const hungAs = (every: number, from: number, wide: number, there: number, shut: number, glass: boolean) => { const q = (v: number, lo: number, hi: number, n: number) => Math.round(Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * n); return (every > 2 ? 1 : 0) + 2 * q(from, 1, 4, 3) + 8 * q(wide, 0.6, 0.96, 3) + 32 * q(there, 0.25, 1, 3) + 128 * q(shut, 0, 1, 7) + (glass ? 1024 : 0); };
/** Metres in a fine square, and how far houses may stand out over the edge of what is drawn. */
export const TILE = 1200, MARGIN = 400;
/** A place in numbers of 16 bits, and back. */
export const stepped = (s: Pick<Sketch, 'x' | 'z' | 'steps'>, x: number, z: number): [number, number] => [Math.round((x - s.x + MARGIN) * s.steps), Math.round((z - s.z + MARGIN) * s.steps)];
export const placeAt = (s: Pick<Sketch, 'x' | 'z' | 'steps'>, a: number, b: number): [number, number] => [s.x - MARGIN + a / s.steps, s.z - MARGIN + b / s.steps];
/** Numbers for 16 bits. One that does not fit would come back somewhere else without a word, so it stops the build. */
export function short(a: readonly number[]): Uint16Array { for (const v of a) if (!(v >= 0 && v <= 65535)) throw new Error(`${v} does not fit into 16 bits: the world has outgrown the steps of the sketch`); return Uint16Array.from(a); }

/** Pack as a list of heads and numbers. Numbers of 16 bits are kept as differences from one to the next, low bytes first: that halves the file. */
export function writeSketch(s: Sketch): Uint8Array {
  const { ground, heights, canopy, farHeights, cover, houses, corners, trees, hung, ...more } = s, blocks: Uint8Array[] = [], parts = {} as SketchHead['parts']; let at = 0;
  const rest: Partial<typeof more> = { ...more }; delete rest.near; delete rest.gw; delete rest.gh; delete rest.hw; delete rest.hh; // they follow from the others
  const put = (name: keyof SketchHead['parts'], b: Uint8Array, count: number) => { parts[name] = [at, count]; blocks.push(b); at += b.length; };
  put('ground', ground, ground.length); put('heights', packed(heights, 1), heights.length); put('canopy', canopy, canopy.length); put('far', farHeights, farHeights.length); put('cover', cover, cover.length);
  put('houses', new Uint8Array(houses.buffer, houses.byteOffset, houses.byteLength), houses.length); put('corners', packed(corners, 2), corners.length); put('trees', packed(trees, TREE), trees.length); put('hung', packed(hung, HUNG), hung.length);
  const head: SketchHead = { v: 2, ...(rest as Omit<SketchHead, 'v' | 'parts'>), parts }, text = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + text.length + at);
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
  const size = new DataView(file).getUint32(0, true), { v, parts, ...rest } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, size))) as SketchHead; if (v !== 2) throw new Error('Could not load the sketch: another version');
  const bytes = (name: keyof typeof parts, each: number) => new Uint8Array(file, 4 + size + (parts[name]?.[0] ?? 0), n(name) * each), n = (name: keyof typeof parts) => parts[name]?.[1] ?? 0;
  return {
    ...rest, gw: rest.wide / rest.fine, gh: rest.high / rest.fine, hw: rest.wide / rest.coarse + 1, hh: rest.high / rest.coarse + 1, near: new Map(), ground: bytes('ground', 1), canopy: bytes('canopy', 1), farHeights: bytes('far', 1), cover: bytes('cover', 1),
    heights: unpack(bytes('heights', 2), n('heights'), 1, new Int16Array(n('heights'))), corners: unpack(bytes('corners', 2), n('corners'), 2, new Uint16Array(n('corners'))), trees: unpack(bytes('trees', 2), n('trees'), TREE, new Uint16Array(n('trees'))),
    hung: unpack(bytes('hung', 2), n('hung'), HUNG, new Uint16Array(n('hung'))),
    houses: new Uint32Array(bytes('houses', 4).slice().buffer),
  };
}

const FOLDER = `${BASE}world/`;
const get = async (file: string, cache: RequestCache = 'default') => { const res = await fetch(`${FOLDER}${file}`, { cache }); if (!res.ok) throw new Error(`Could not load the sketch (${res.status})`); return readSketch(await unpacked(await res.blob())); };
let coming: Promise<Sketch> | null = null;
/** The whole, the same for everyone who asks. After a failure the next one to ask tries again. */
export function loadSketch(): Promise<Sketch> { return (coming ??= get('sketch.bin.gz').catch((e) => { coming = null; throw e; })); }
export const tileName = (i: number, j: number) => `${i * TILE}_${j * TILE}`;
/** One fine square, for whoever only wants to look at it. */
export const fetchTile = (s: Sketch, i: number, j: number): Promise<Sketch> => get(`sketch/${tileName(i, j)}.bin.gz?v=${s.stamp}`);
/** One fine square. It counts for `classAt` and `heightAt` as soon as it is here. */
export async function loadTile(s: Sketch, i: number, j: number): Promise<Sketch> { const t = await fetchTile(s, i, j); s.near.set(squareOf(i, j), t); return t; }
const lists = new WeakMap<Sketch, Map<number, [number, number]>>();
const listed = (s: Sketch) => { let l = lists.get(s); if (!l) lists.set(s, (l = new Map((s.tiles ?? []).map((t) => [squareOf(...t), t])))); return l; };
/** The fine squares there are within so many metres of a place, the nearest first. */
export function tilesRound(s: Sketch, x: number, z: number, r: number): { i: number; j: number; d: number }[] {
  const all = listed(s), out: { i: number; j: number; d: number }[] = [], f = (v: number) => Math.floor(v / TILE), over = (v: number, i: number) => Math.max(0, i * TILE - v, v - (i + 1) * TILE);
  for (let i = f(x - r); i <= f(x + r); i++) for (let j = f(z - r); j <= f(z + r); j++) { const d = Math.hypot(over(x, i), over(z, j)); if (d < r && all.has(squareOf(i, j))) out.push({ i, j, d }); } return out.sort((a, b) => a.d - b.d);
}
/** The best drawing there is of a place. */
const bestAt = (s: Sketch, x: number, z: number): Sketch => s.near.get(squareOf(Math.floor(x / TILE), Math.floor(z / TILE))) ?? s;

/** Class of the ground at a place, or BEYOND. */
export function classAt(whole: Sketch, x: number, z: number): number {
  const s = whole.near.size ? bestAt(whole, x, z) : whole, i = Math.floor((x - s.x) / s.fine), j = Math.floor((z - s.z) / s.fine); return i < 0 || j < 0 || i >= s.gw || j >= s.gh ? BEYOND : s.ground[j * s.gw + i];
}
/** Height of the ground in metres; beyond the world that of the land round about. */
export function heightAt(whole: Sketch, x: number, z: number): number {
  const s = whole.near.size ? bestAt(whole, x, z) : whole, u = (x - s.x) / s.coarse, v = (z - s.z) / s.coarse, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= s.hw - 1 || j >= s.hh - 1) return farAt(whole, x, z);
  const f = u - i, g = v - j, h = (a: number, b: number) => s.heights[b * s.hw + a]; return ((h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g) / 10;
}
export function farAt({ far, farHeights }: Pick<Sketch, 'far' | 'farHeights'>, x: number, z: number): number {
  const u = (x - far.x) / far.step, v = (z - far.z) / far.step, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= far.w - 1 || j >= far.h - 1) return 0;
  const f = u - i, g = v - j, h = (a: number, b: number) => farHeights[b * far.w + a]; return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g;
}
