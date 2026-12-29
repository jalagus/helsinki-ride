// Loads the map files made by tools/map/build.py.
import { finish, type Parts } from './parts';
import { type AreaId, bridged } from './crossings';
import type { Far } from './farShore';
import { type TileSource, unpacked } from './tileFile';

export type RoofLine = [number, number, number, number, number, number];
/** A straight way through a house: its ends at the outer walls, width, and the clear height above the higher end. */
export type Passage = [ax: number, az: number, bx: number, bz: number, width: number, clear: number];
export interface Building {
  /** Outline and holes, [x, z] in metres. */
  p: [number, number][]; i?: [number, number][][];
  /** Height to the eaves, floors, use, roof shape, year built, facade material. */
  h: number; f: number; u: 'home' | 'house' | 'cabin' | 'shed' | 'work'; r: 'flat' | 'gabled' | 'hipped'; y: number; m: string;
  c?: string; n?: string;
  /** Metres off the ground where this part starts; roof cover and balcony fronts as [material, colour]. */
  lo?: number; k?: [string, string | null]; b?: [string, string | null];
  /** Number shared by the parts of one building. Edge of a pitched roof, where it is not the smallest rectangle round the walls. */
  g?: number; e?: [number, number][];
  /** Heading from a house in a garden to its street: such houses are drawn by `villa.ts` if their roof is flat. */
  v?: number;
  /** A pitched roof over an outline made of wings, as wings.py lays it: faces (x, z, metres above `h`), the walls between the eaves and the roof, and the edge of the roof (x, z, height, x, z, height). Draw these instead of a roof over the smallest rectangle. */
  o?: { t: [number, number, number][][]; g: RoofLine[]; e: RoofLine[] };
  /** Places on its walls where the front doors are, each with a path that leads to it. */
  w?: [number, number][];
  /** Number shared by neighbouring houses built alike. */
  s?: number;
  /** Ways through it. */
  t?: Passage[];
}
export interface Edge {
  a: number; b: number; p: [number, number][];
  /** OSM road kind, width, street name, bridge index, one-way for cars. */
  k: string; w: number; n?: string; d?: number; o?: 1;
  /** One-way for cars only: bikes may go both ways. */
  c?: 1;
  /** Runs through an underpass. */
  t?: 1;
  /** No street for cars, whatever its kind: closed to those who pass through, or really a walkway. */
  x?: 1;
  /** Where the lanes lie: centimetres to the right of the line at even steps along it, for cars going its way and against it, then for cyclists. */
  l?: [number[], number[], number[], number[]];
}
export interface Bridge {
  o: [number, number][]; p: [number, number, number][]; m: Record<string, number[]>; big: 0 | 1; /** Drawn by hand elsewhere (`brook.ts`), railings and all. */ own?: 1; /** Openings in its railings where ways join it from the side: place and half the width. Found by `Terrain`. */ gaps?: [number, number, number][];
}
/** Outdoor stairs: middle of the foot and of the top as [x, z, height], width, number of steps. */
export interface Stairs { a: [number, number, number]; b: [number, number, number]; w: number; n: number }
export interface Floor { o: [number, number][]; y: number; holes: [number, number, number][]; /** Stands on posts: the ground beneath keeps its own shape. */ up?: 1; /** The flights up to it, if `terraces.ts` draws it and them. */ f?: Stairs[] }
/**
 * A straight passage below an embankment: middle of the floor at both mouths as [x, z, height], clear width, height of the ceiling,
 * floor surfaces as [class, from, to] across it, and heights of the ground above by node of the 1 m grid.
 */
export interface Underpass { a: [number, number, number]; b: [number, number, number]; w: number; c: number; s: [number, number, number][]; h: [number, number][] }
/** One surface of one tile: class, points, corners, where its numbers begin, whether they need 32 bits, and level. */
export type TilePart = [number, number, number, number, 0 | 1, Level];
export interface World {
  /** Goes up by one when the build gets rules that tests or the game must know of; none in older maps. */
  rules?: number;
  /** Which area this is; none means Lauttasaari. */
  area?: string;
  half: number; grid: number; tile: number;
  /** Corner of each tile and what is drawn of it from afar. */
  tiles: [number, number, TilePart[]][];
  /** Changes with the files of the tiles (`tileFile.ts`). A map without it has its exact outlines in `tiles`. */
  stamp?: string;
  buildings: Building[]; bridges: Bridge[]; nodes: [number, number][]; edges: Edge[];
  /** Roads for cars only, as motorways and what is signed so: like `edges` and on the same nodes, but nobody rides there. */
  drives?: Edge[];
  /** x, z, kind, height (length of a fallen `log`), and the radius of the crown where it is known. */
  trees: [number, number, 'pine' | 'spruce' | 'birch' | 'alder' | 'leaf' | 'apple' | 'bush' | 'log' | 'snag', number, number?][];
  /** Where ways lead into houses: x, z and 0 for the end of a path, 1 for a main entrance, 2 for another the map marks, 3 for a drive (tools/map/entries.py, drawn by `entrances.ts`). */
  doors?: [number, number, 0 | 1 | 2 | 3][];
  /** Raised platforms of trams between ways that cross them (tools/map/stops.py): middle, heading, length, width, on which sides the track is (1 right, -1 left, seen along the heading), name, Swedish name, shelters (metres along and length) and railings along the back. */
  platforms?: { x: number; z: number; a: number; l: number; w: number; t: (1 | -1)[]; n: string; o?: string; s: [number, number][]; r?: [number, number][] }[];
  /** Rows of bicycle parking (tools/map/racks.py): middle, heading of the bicycles, places, metres between them, 0 for hoops that hold two or 1 for slots, in `c` what a roof covers (from, to along the row, from, to across it; one for all rows beneath), and 1 in `g` where slabs are laid on grass for it. */
  racks?: { x: number; z: number; a: number; n: number; d: number; k: 0 | 1; c?: number[]; g?: 1 }[];
  /** Restaurants, shops, gyms and libraries: x, z, sort of room, storey from the ground, name. */
  venues?: [number, number, 'food' | 'shop' | 'gym' | 'study', number, string][];
  piers: [number, number][][]; /** x, z, heading, and 1 for a tall mast with several heads on a square, 2 for a bollard. */ lamps: [number, number, number, (1 | 2)?][]; /** Lamps on wires over the street. */ hung?: [number, number][]; benches: [number, number, number][];
  bins: [number, number][]; shelters: [number, number, number][];
  /** `m` is what a wall or the posts of a gate are made of, none for concrete; `o` the side on which an open gate's leaves stand (1 or -1, seen along `p`), 0 when shut, ±2 or ±3 when it is slid aside past its second or first post, ±4 when half to each; `y` the year of the house a gate belongs to. */
  barriers: { k: 'fence' | 'hedge' | 'wall' | 'rail' | 'gate'; p: [number, number][]; h?: number; m?: 'stone' | 'render' | 'brick'; o?: number; y?: number }[];
  /** Outlines within which streets have no kerbs. */
  flush?: [number, number][][];
  /** Playgrounds, courts and gyms: kind, middle, turn that points +z along the longer side, both sides in metres, and the outline. */
  /** Roofs without walls: outline, height of the eaves above the ground, shape, kind (as the map names it) and posts. See tools/map/roofs.py. */
  roofs?: { p: [number, number][]; h: number; r: 'gabled' | 'flat'; k: string; s: [number, number][] }[];
  yards?: { k: string; x: number; z: number; a: number; l: number; w: number; o: [number, number][]; /** The outline is that of the playing lines. */ m?: 1 }[];
  stacks: [number, number, number, number, 'chimney' | 'storage_tank' | 'tower'][];
  places: { n: string; x: number; z: number; k: string }[];
  /** Parked cars: place, heading, and a number from 0 to 999 that decides make and colour. */
  cars?: [number, number, number, number][];
  shore: [number, number][][];
  /** Stretches of shore strewn with stones. */
  stony?: [number, number][][];
  /** Banks of blasted stone: outlines within which stone lies upon stone. */
  rubble?: [number, number][][];
  /** The stream at Kasinonranta, from its spring to the sea: x, z and the level of the water. */
  brook?: [number, number, number][];
  /** Ponds, pools and slow streams above the sea: outline and islands, half a metre wider than the water so that the banks cut it off, the level of the water, and the name. The ground below is the bed; `surface` says WATER there. */
  ponds?: { o: [number, number][]; i?: [number, number][][]; y: number; k: 'pond' | 'stream' | 'pool'; n?: string; /** outer edge of the paving round a pool */ r?: [number, number][]; /** beds of reeds in the water, each its outline and the gaps in it */ w?: [number, number][][][] }[];
  /** Ground that ends at a drop: outlines, and heights that replace those of `heights` inside them, as [index, metres]. */
  upper?: { o: [number, number][][]; h: [number, number][] };
  stairs?: Stairs[];
  /** Other outdoor steps, as lines: width, what they are made of, how many there are if known, and whether they have a rail (see `steps.ts`). */
  steps?: { p: [number, number][]; w: number; m: 'wood' | 'stone' | 'concrete'; n?: number; r?: 1 }[];
  /** Outlines of artificial turf, and the white lines of tracks and football fields (see `mats.ts`). */
  turf?: [number, number][][]; lines?: [number, number][][];
  /** Tram tracks, each a line in the direction it is run, with its stops as metres along it and their names (see `rails.ts`). */
  rails?: { p: [number, number][]; s: [number, string][] }[];
  /** Traffic lights as mapped: x, z, kind (0 before a junction, 1 a crossing, 2 where the roads meet), where the road leads, and 1 or -1 if only for one way along it (see `signals.ts`). */
  signals?: [number, number, number, number, number, number][];
  /** Boarded terraces: outline, height, and round openings for trunks as [x, z, radius]. */
  floors?: Floor[];
  under?: Underpass[];
  /** Low walls and drops that stop people, as lines. */
  block?: [number, number][][];
  /** The land across the water, outside the mapped area. */
  far?: Far;
  /** Tops of retaining walls (see `Cuts`), as lines: they stop people, but not a look. */
  drops?: [number, number][][];
}
/** Which ground, where there are two: the usual one, the upper side of a drop, or what covers an underpass. */
export type Level = 0 | 1 | 2;
/**
 * Square metres of ground that a retaining wall runs through, along one straight line each (tools/map/walls.py). The ground ends at the line on both sides.
 * `cell` is the number of the square metre. `line` has two places where the wall crosses its border, UNIT a metre from the north-west corner clockwise; the highest bit
 * of the first tells that the map has a wall here, drawn with the fences. `far` has the height of each corner, clockwise from the north-west, as the ground on the
 * other side of the line would have it, in centimetres above the coarse grid like `fine`.
 */
export interface Cuts { cell: Uint32Array; line: Uint16Array; far: Int16Array }
export const UNIT = 8000;
export interface MapData {
  world: World;
  /** Terrain heights in metres on the grid, row by row from north-west. */
  heights: Float32Array; size: number;
  /** What to add to those, in centimetres, on a grid of one metre. 0 wherever the coarse grid will do. */
  fine?: Int16Array;
  /** Per cell of the coarse grid: does the fine one matter in it? */
  rough?: Uint8Array;
  cuts?: Cuts;
  /** Surface class per square metre; WATER, or with SOLID set under buildings. */
  surface: Uint8Array;
  /** Mesh data that `world.tiles` points into. */
  mesh: ArrayBuffer;
  /** Where to fetch the exact outlines of a tile. */
  source?: TileSource;
}

async function load(url: string, onSize: (n: number) => void, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
  onSize(Number(res.headers.get('content-length')));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return unpacked(new Blob(chunks));
}

const TOTAL_BYTES = 5_000_000; // where the server does not tell; only for the progress bar

/** Files on their way or already here, by address. Only the ones asked for last are kept, until they are used. */
let ahead: { path: string; got: number; sizes: number[]; heard: () => void; files: Promise<[ArrayBuffer, ArrayBuffer]>; world: Promise<ArrayBuffer> } | null = null;
/** Start fetching a map before it is needed. `path` is its folder under `map/`. */
export function fetchAhead(path: string) {
  if (ahead?.path === path) return ahead;
  const base = `${import.meta.env.BASE_URL}map/${path}`, a: NonNullable<typeof ahead> = { path, got: 0, sizes: [], heard: () => {}, files: null!, world: null! }, size = (n: number) => { a.sizes.push(n); }, bytes = (n: number) => { a.got += n; a.heard(); };
  a.world = load(`${base}world.json.gz`, size, bytes); a.files = Promise.all([a.world, load(`${base}ground.bin.gz`, size, bytes)]);
  a.files.catch(() => { if (ahead === a) ahead = null; }); // so that the next one to ask tries again
  return (ahead = a);
}

/** The same for someone who only might go there: after a failure it waits before asking again. */
export function askAhead(path: string) {
  if (ahead?.path === path || performance.now() < rest) return;
  fetchAhead(path).files.catch(() => { rest = performance.now() + REST_MS; });
}
const REST_MS = 20_000; let rest = 0;
/** They turned back: a map takes some 30 MB once unpacked, and the browser still has the files if they come again. */
export function dropAhead() { ahead = null; }

/** `onWorld` gets the drawing of the place first; the ground is a much longer download. */
export async function loadMap({ id, path }: { id: AreaId; path: string }, onProgress: (fraction: number) => void, onWorld: (w: World) => void = () => {}): Promise<MapData> {
  const a = fetchAhead(path), tell = () => { if (a.sizes.length < 2) return; onProgress(Math.min(1, a.got / (a.sizes.every((n) => n > 0) ? a.sizes.reduce((n, m) => n + m) : TOTAL_BYTES))); }; a.heard = tell; tell();
  const world = JSON.parse(new TextDecoder().decode(await a.world)) as World; world.area = id; onWorld(world);
  const [, bin] = await a.files; a.heard = () => {}; if (ahead === a) ahead = null;
  const work = parseGround(world, bin); for (;;) { const r = work.next(); if (r.done) return world.stamp ? { ...r.value, source: { folder: new URL(`${import.meta.env.BASE_URL}map/${path}tiles/`, location.href).href, stamp: world.stamp } } : r.value; await breath(); }
}
/** Let the page draw a picture. */
const breath = () => new Promise((r) => setTimeout(r, 0));

export function parseMap(json: ArrayBuffer, bin: ArrayBuffer): MapData {
  return finish(parseGround(JSON.parse(new TextDecoder().decode(json)) as World, bin));
}

function* parseGround(world: World, bin: ArrayBuffer): Parts<MapData> {
  yield; bridged(world); yield;
  const [size] = new Uint32Array(bin, 0, 1);
  const raw = new Uint16Array(bin, 8, size * size);
  const heights = Float32Array.from(raw, (v) => v / 500 - 5);
  yield; let at = 8 + raw.byteLength;
  at += (4 - (at % 4)) % 4;
  const cells = (2 * world.half) ** 2;
  const surface = new Uint8Array(bin, at, cells).slice(); // so that the rest of the file can go
  at += cells;
  // Cells with fine heights: their numbers, then sixteen heights for each.
  const [many] = new Uint32Array(bin, at, 1), which = new Uint32Array(bin, at + 4, many), grid = world.grid, wide = size - 1, n = wide * grid + 1;
  const parts = new Int16Array(bin, at + 4 + many * 4, many * grid * grid), fine = new Int16Array(n * n), rough = new Uint8Array(wide * wide);
  for (let k = 0; k < many; k++) {
    const x = (which[k] % wide) * grid, z = Math.floor(which[k] / wide) * grid;
    rough[which[k]] = 1;
    for (let j = 0; j < grid; j++) for (let i = 0; i < grid; i++) fine[(z + j) * n + x + i] = parts[(k * grid + j) * grid + i];
  }
  yield; at += 4 + many * 4 + parts.byteLength;
  const [walls] = new Uint32Array(bin, at, 1), cuts: Cuts = { cell: new Uint32Array(bin, at + 4, walls).slice(), line: new Uint16Array(bin, at + 4 + walls * 4, walls * 2).slice(), far: new Int16Array(bin, at + 4 + walls * 8, walls * 4).slice() };
  return { world, heights, size, fine, rough, cuts, surface, mesh: bin.slice(at + 4 + walls * 16) };
}
