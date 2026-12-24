// Loads the map files made by tools/map/build.py.

export interface Building {
  /** Outline and holes, [x, z] in metres. */
  p: [number, number][]; i?: [number, number][][];
  /** Height to the eaves, floors, use, roof shape, year built, facade material. */
  h: number; f: number; u: 'home' | 'house' | 'cabin' | 'shed' | 'work'; r: 'flat' | 'gabled' | 'hipped'; y: number; m: string;
  c?: string; n?: string;
  /** Metres off the ground where this part starts; roof cover and balcony fronts as [material, colour]. */
  lo?: number; k?: [string, string | null]; b?: [string, string | null];
}
export interface Edge {
  a: number; b: number; p: [number, number][];
  /** OSM road kind, width, street name, bridge index, one-way for cars. */
  k: string; w: number; n?: string; d?: number; o?: 1;
  /** Runs through an underpass. */
  t?: 1;
}
export interface Bridge {
  o: [number, number][]; p: [number, number, number][]; m: Record<string, number[]>; big: 0 | 1;
}
/** Outdoor stairs: middle of the foot and of the top as [x, z, height], width, number of steps. */
export interface Stairs { a: [number, number, number]; b: [number, number, number]; w: number; n: number }
/**
 * A straight passage below an embankment: middle of the floor at both mouths as [x, z, height], clear width, height of the ceiling,
 * floor surfaces as [class, from, to] across it, and heights of the ground above by node of the 1 m grid.
 */
export interface Underpass { a: [number, number, number]; b: [number, number, number]; w: number; c: number; s: [number, number, number][]; h: [number, number][] }
export interface World {
  half: number; grid: number; tile: number;
  tiles: [number, number, [number, number, number, number, 0 | 1, Level][]][];
  buildings: Building[]; bridges: Bridge[]; nodes: [number, number][]; edges: Edge[];
  trees: [number, number, 'pine' | 'spruce' | 'birch' | 'leaf' | 'bush', number][];
  piers: [number, number][][]; lamps: [number, number, number][]; benches: [number, number, number][];
  bins: [number, number][]; shelters: [number, number, number][];
  barriers: { k: 'fence' | 'hedge' | 'wall' | 'rail'; p: [number, number][]; h?: number }[];
  stacks: [number, number, number, number, 'chimney' | 'storage_tank' | 'tower'][];
  places: { n: string; x: number; z: number; k: string }[];
  /** Parked cars: place, heading, and a number from 0 to 999 that decides make and colour. */
  cars?: [number, number, number, number][];
  shore: [number, number][][];
  /** Stretches of shore strewn with stones. */
  stony?: [number, number][][];
  /** Ground that ends at a drop: outlines, and heights that replace those of `heights` inside them, as [index, metres]. */
  upper?: { o: [number, number][][]; h: [number, number][] };
  stairs?: Stairs[];
  under?: Underpass[];
  /** Low walls and drops that stop people, as lines. */
  block?: [number, number][][];
}
/** Which ground, where there are two: the usual one, the upper side of a drop, or what covers an underpass. */
export type Level = 0 | 1 | 2;
export interface MapData {
  world: World;
  /** Terrain heights in metres on the grid, row by row from north-west. */
  heights: Float32Array; size: number;
  /** What to add to those, in centimetres, on a grid of one metre. 0 wherever the coarse grid will do. */
  fine?: Int16Array;
  /** Per cell of the coarse grid: does the fine one matter in it? */
  rough?: Uint8Array;
  /** Surface class per square metre; WATER, or with SOLID set under buildings. */
  surface: Uint8Array;
  /** Mesh data that `world.tiles` points into. */
  mesh: ArrayBuffer;
}

async function load(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  const blob = new Blob(chunks);
  // Some servers unpack .gz files on the way; look at the content instead of guessing.
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.arrayBuffer();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const TOTAL_BYTES = 23_500_000; // about; only for the progress bar

export async function loadMap(onProgress: (fraction: number) => void): Promise<MapData> {
  let got = 0;
  const bytes = (n: number) => { got += n; onProgress(Math.min(1, got / TOTAL_BYTES)); };
  const base = import.meta.env.BASE_URL;
  const [json, bin] = await Promise.all([load(`${base}map/world.json.gz`, bytes), load(`${base}map/ground.bin.gz`, bytes)]);
  return parseMap(json, bin);
}

export function parseMap(json: ArrayBuffer, bin: ArrayBuffer): MapData {
  const world = JSON.parse(new TextDecoder().decode(json)) as World;
  const [size] = new Uint32Array(bin, 0, 1);
  const raw = new Uint16Array(bin, 8, size * size);
  const heights = Float32Array.from(raw, (v) => v / 500 - 5);
  let at = 8 + raw.byteLength;
  at += (4 - (at % 4)) % 4;
  const cells = (2 * world.half) ** 2;
  const surface = new Uint8Array(bin, at, cells);
  at += cells;
  // Cells with fine heights: their numbers, then sixteen heights for each.
  const [many] = new Uint32Array(bin, at, 1), which = new Uint32Array(bin, at + 4, many), grid = world.grid, wide = size - 1, n = wide * grid + 1;
  const parts = new Int16Array(bin, at + 4 + many * 4, many * grid * grid), fine = new Int16Array(n * n), rough = new Uint8Array(wide * wide);
  for (let k = 0; k < many; k++) {
    const x = (which[k] % wide) * grid, z = Math.floor(which[k] / wide) * grid;
    rough[which[k]] = 1;
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) fine[(z + j) * n + x + i] = parts[(k * grid + j) * grid + i];
  }
  return { world, heights, size, fine, rough, surface, mesh: bin.slice(at + 4 + many * 4 + parts.byteLength) };
}
