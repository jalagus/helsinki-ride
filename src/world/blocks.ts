// The world as blocks of 200 m, of which only those round the player are here. `Blocks` keeps their numbers and answers for the ground at any place, whichever block that is in; where none has come yet, the rough world (sketch.ts) answers.
// A block is told in the metres of its sheet (tools/map/merge.py), because rock takes its shape from its place and models made by hand have theirs in them. `Sheet.at` is where the middle of a sheet lies in the world; nothing outside this file, the drawing of a block and the models by hand needs to know of sheets.
import { STEP } from './seabed';
import { AREA_IDS, type AreaId, DRAFT } from './crossings';
import type { Building, Cuts, Edge, MapData, Stairs, TilePart, World } from './data';
import type { Hung } from './hung';
import { nearWays } from './nearWays';
import { ownerAt } from './plane';
import type { Junction } from './signals';
import type { Pole } from './signs';
import { BEYOND, classAt, heightAt, type Sketch } from './sketch';
import { boxOf, clipped, Squares } from './squares';
import { WATER } from './surfaces';
import { deckNear, onLine, Bore, type Cut, Terrain } from './terrain';

export const BLOCK = 200;
/** Metres around a block that its own ground knows of: normals, kerbs and rock near its side ask there, and slabs, steps and platforms may reach over it. */
export const MARGIN = 64;
const GRID = 4, N = BLOCK / GRID, WIDE = BLOCK + 2 * MARGIN, SIZE = WIDE / GRID + 1, FINE = WIDE + 1;

/** What stands on a block. */
export type Things = { /** Lamps on wires, wires over tram tracks, traffic lights and signs, placed by tools/settle.ts. */ hung?: Hung[]; masts?: Hung[]; lights?: Junction[]; signs?: Pole[]; /** Which of the makers in `Hand.scenes` have something here: x, z, number. */ hands?: [number, number, number][]; /** Boulders: x, z, radius, turn and shape. */ stones?: [number, number, number, number, number][]; /** What is solid of the furniture of yards and of places made by hand: x, z, radius, and low walls by their ends. */ posts?: number[][]; walls?: number[][] } & Partial<Pick<World, 'buildings' | 'trees' | 'lamps' | 'benches' | 'bins' | 'shelters' | 'cars' | 'stacks' | 'doors' | 'venues' | 'rubble' | 'piers' | 'lines' | 'stony' | 'block' | 'drops' | 'flush' | 'barriers' | 'steps' | 'roofs' | 'racks'>>;
export interface SheetHead extends Pick<World, 'half' | 'bridges'>, Partial<Pick<World, 'stairs' | 'floors' | 'under' | 'upper' | 'platforms' | 'yards' | 'turf' | 'ponds' | 'rails' | 'brook'>> {
  area: AreaId;
  /** Its middle, in the world's metres. */
  at: [number, number];
  /** North-west corners of its blocks. */
  blocks: [number, number][];
}
/** What is known of the whole world from the start, in the world's metres but for what is in `sheets`. Bridges are counted sheet by sheet. */
export interface Everywhere extends Pick<World, 'nodes' | 'edges' | 'drives' | 'places' | 'shore' | 'cars' | 'rails' | 'grid' | 'tile' | 'rules'> { stamp: string; sheets: SheetHead[] }

/** A block as it comes from its file. */
export interface BlockData {
  /** Its outlines are large triangles that still have to be cut along the grid of the heights. */
  loose?: boolean;
  things: Things;
  surface: Uint8Array;
  /** Metres, 51 × 51. */
  heights: Float32Array;
  /** Centimetres above those, 201 × 201, and which squares of 4 m they matter in. */
  fine: Int16Array; rough: Uint8Array;
  /** Walls; `cell` counts the square metres of the block. */
  cuts: Cuts;
  /** Outlines of the surfaces, exact and as seen from afar. */
  parts: TilePart[]; mesh: ArrayBuffer; far: TilePart[]; farMesh: ArrayBuffer;
}

export function readBlock(bin: ArrayBuffer): BlockData {
  const n = new DataView(bin).getUint32(0, true), { parts, far, rough: many, walls, bytes, loose, ...things } = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n))) as Things & { parts: TilePart[]; far: TilePart[]; rough: number; walls: number; bytes: number; loose?: number };
  let at = 4 + n; const take = <T>(make: new (b: ArrayBuffer, at: number, n: number) => T, count: number, each: number) => { at += -at & 3; const a = new make(bin, at, count); at += count * each; return a; };
  const surface = take(Uint8Array, BLOCK * BLOCK, 1).slice(), nodes = take(Uint16Array, (N + 1) ** 2, 2), which = take(Uint16Array, many, 2), own = take(Int16Array, many * 25, 2);
  const fine = new Int16Array((BLOCK + 1) ** 2), rough = new Uint8Array(N * N);
  which.forEach((q, k) => { rough[q] = 1; const z = Math.floor(q / N) * GRID, x = (q % N) * GRID; for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) fine[(z + j) * (BLOCK + 1) + x + i] = own[(k * 5 + j) * 5 + i]; });
  const cuts: Cuts = { cell: Uint32Array.from(take(Uint16Array, walls, 2)), line: take(Uint16Array, walls * 2, 2).slice(), far: take(Int16Array, walls * 4, 2).slice() };
  at += -at & 3; const mesh = bin.slice(at, at + bytes); at += bytes; at += -at & 3;
  return { loose: !!loose, things, surface, heights: Float32Array.from(nodes, (v) => v / 500 - 5), fine, rough, cuts, parts, mesh, far, farMesh: bin.slice(at) };
}

/** Height of a block's survey at a place in it, on the usual side of any wall. */
export function heightIn({ heights, fine, rough }: BlockData, x: number, z: number): number {
  const u = Math.min(N - 1e-6, x / GRID), v = Math.min(N - 1e-6, z / GRID), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (N + 1) + i, h = heights;
  const y = a > b ? h[k] + a * (h[k + 1] - h[k]) + b * (h[k + N + 2] - h[k + 1]) : h[k] + b * (h[k + N + 1] - h[k]) + a * (h[k + N + 2] - h[k + N + 1]);
  return rough[j * N + i] ? y + fine[Math.round(z) * (BLOCK + 1) + Math.round(x)] / 100 : y;
}

/** One sheet, with the blocks of it that are here. */
export class Sheet {
  readonly blocks = new Map<string, BlockData>(); readonly plots = new Map<string, Terrain>(); readonly views = new Map<string, Terrain>(); readonly has: Set<string>;
  constructor(readonly head: SheetHead, /** The number of its first bridge in the world. */ readonly first: number) { this.has = new Set(head.blocks.map(([x, z]) => `${x}_${z}`)); }
}
/** A block by its place: its sheet and north-west corner in that. */
export interface Place { sheet: Sheet; x: number; z: number; key: string }

/** Whether an outline comes into a rectangle. */
const reaches = (o: readonly (readonly number[])[], x0: number, z0: number, x1: number, z1: number) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of o) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return a <= x1 && c >= x0 && b <= z1 && d >= z0; };

/** Something of a sheet, in the metres of that. */
interface Of<T> { t: T; h: SheetHead }

export class Blocks {
  readonly sheets: Sheet[]; private byArea = new Map<AreaId, Sheet>();
  constructor(readonly head: Everywhere, private sketch?: Sketch) {
    let first = 0; this.sheets = head.sheets.map((s) => { const q = new Sheet(s, first); first += s.bridges.length; this.byArea.set(s.area, q); return q; }); this.finished = AREA_IDS.filter((id) => this.byArea.has(id));
  }
  /** Ways that may come into a rectangle of the world. */
  waysIn(x0: number, z0: number, x1: number, z1: number): Edge[] { const { edges } = this.head; return nearWays(edges).in(x0, z0, x1, z1).map((i) => edges[i]); }

  /** Whether the draft has a block at a place in the world. */
  readonly drafted = (x: number, z: number): boolean => { const s = this.byArea.get(DRAFT); return !!s && s.has.has(`${Math.floor((x - s.head.at[0]) / BLOCK) * BLOCK}_${Math.floor((z - s.head.at[1]) / BLOCK) * BLOCK}`); };
  /** The finished sheets that this world was put together from. */
  private finished: (typeof AREA_IDS)[number][];
  /** The sheet that a place is taken from, or null beyond the world. */
  ownerAt(x: number, z: number) { return ownerAt(x, z, this.drafted, this.finished); }
  /** Whose a place in the world is. Most squares of 50 m belong to one sheet as a whole. */
  private owners = new Map<number, Sheet | null | undefined>();
  sheetAt(x: number, z: number): Sheet | null {
    const i = Math.floor(x / 50), j = Math.floor(z / 50), k = i * 65536 + j; let s = this.owners.get(k);
    if (s === undefined && !this.owners.has(k)) {
      const own = new Set<AreaId | null>(); for (let a = 0; a <= 10; a++) for (let b = 0; b <= 10; b++) own.add(this.ownerAt(i * 50 + 0.01 + a * 4.998, j * 50 + 0.01 + b * 4.998));
      s = own.size > 1 ? undefined : (this.byArea.get([...own][0]!) ?? null); this.owners.set(k, s);
    }
    if (s !== undefined) return s; const own = this.ownerAt(x, z); return (own && this.byArea.get(own)) || null;
  }
  /** The block a place in the world is on, whether it is here or not; null where there is only sea. */
  placeOf(x: number, z: number): Place | null {
    const sheet = this.sheetAt(x, z); if (!sheet) return null; const bx = Math.floor((x - sheet.head.at[0]) / BLOCK) * BLOCK, bz = Math.floor((z - sheet.head.at[1]) / BLOCK) * BLOCK, key = `${bx}_${bz}`;
    return sheet.has.has(key) ? { sheet, x: bx, z: bz, key } : null;
  }
  /** Every block of the world with its middle in the world's metres. */
  *all(): Generator<Place & { mx: number; mz: number }> { for (const sheet of this.sheets) for (const [x, z] of sheet.head.blocks) yield this.spot(sheet, x, z, `${x}_${z}`); }
  /** The same for those whose numbers are here. */
  *here(): Generator<Place & { mx: number; mz: number }> { for (const sheet of this.sheets) for (const key of sheet.blocks.keys()) { const [x, z] = key.split('_').map(Number); yield this.spot(sheet, x, z, key); } }
  private spot(sheet: Sheet, x: number, z: number, key: string) { return { sheet, x, z, key, mx: x + BLOCK / 2 + sheet.head.at[0], mz: z + BLOCK / 2 + sheet.head.at[1] }; }

  /** The blocks whose numbers one needs to have the ground of a block: itself and what its margin reaches. */
  private wanted = new Map<string, Place[]>();
  needs(p: Place): Place[] {
    const name = `${p.sheet.head.area}_${p.key}`, was = this.wanted.get(name); if (was) return was;
    const out = new Map<string, Place>([[name, p]]), [ox, oz] = p.sheet.head.at;
    for (let x = -MARGIN; x <= BLOCK + MARGIN; x += 8) for (let z = -MARGIN; z <= BLOCK + MARGIN; z += 8) {
      const u = p.x + Math.min(BLOCK + MARGIN - 0.5, x + 0.5), v = p.z + Math.min(BLOCK + MARGIN - 0.5, z + 0.5), q = this.placeOf(u + ox, v + oz); if (q) out.set(`${q.sheet.head.area}_${q.key}`, q);
      const bx = Math.floor(u / BLOCK) * BLOCK, bz = Math.floor(v / BLOCK) * BLOCK, key = `${bx}_${bz}`; if (p.sheet.has.has(key)) out.set(`${p.sheet.head.area}_${key}`, { sheet: p.sheet, x: bx, z: bz, key }); // of its own sheet also what lies beyond a seam: the heights go on there
    }
    const list = [...out.values()]; this.wanted.set(name, list); return list;
  }
  isHere(p: Place) { return p.sheet.blocks.has(p.key); }
  add(p: Place, data: BlockData) { p.sheet.blocks.set(p.key, data); }
  /** Forget a block. Those beside it keep the ground they were made with. */
  remove(p: Place) { p.sheet.blocks.delete(p.key); p.sheet.plots.delete(p.key); p.sheet.views.delete(p.key); this.last = null; }

  /** The numbers of the ground of a block and its margin, as one small map. All of `needs` must be here. */
  window(p: Place): MapData {
    const { sheet: s, x: bx, z: bz } = p, { half } = s.head, [ox, oz] = s.head.at, x0 = bx - MARGIN, z0 = bz - MARGIN, x1 = x0 + WIDE, z1 = z0 + WIDE, M = 2 * half + 1;
    const surface = new Uint8Array(WIDE * WIDE).fill(WATER), heights = new Float32Array(SIZE * SIZE).fill(-5), fine = new Int16Array(FINE * FINE), rough = new Uint8Array((SIZE - 1) ** 2), known = new Uint8Array((SIZE - 1) ** 2);
    const cell: number[] = [], line: number[] = [], far: number[] = [], near: { t: Things; dx: number; dz: number; /** Of the rough sheet. */ rough: boolean }[] = [];
    for (const q of this.needs(p)) {
      const d = q.sheet.blocks.get(q.key); if (!d) throw new Error(`Block ${q.sheet.head.area} ${q.key} is not here`);
      const dx = q.sheet.head.at[0] - ox, dz = q.sheet.head.at[1] - oz; near.push({ t: d.things, dx, dz, rough: q.sheet.head.area === DRAFT }); if (q.sheet !== s) continue;
      const i0 = Math.max(x0, q.x), i1 = Math.min(x1, q.x + BLOCK), j0 = Math.max(z0, q.z), j1 = Math.min(z1, q.z + BLOCK); if (i0 >= i1 || j0 >= j1) continue;
      for (let j = j0; j < j1; j++) surface.set(d.surface.subarray((j - q.z) * BLOCK + i0 - q.x, (j - q.z) * BLOCK + i1 - q.x), (j - z0) * WIDE + i0 - x0);
      for (let j = j0; j <= j1; j += GRID) for (let i = i0; i <= i1; i += GRID) heights[((j - z0) / GRID) * SIZE + (i - x0) / GRID] = d.heights[((j - q.z) / GRID) * (N + 1) + (i - q.x) / GRID];
      for (let j = j0; j < j1; j += GRID) for (let i = i0; i < i1; i += GRID) {
        const k = ((j - z0) / GRID) * (SIZE - 1) + (i - x0) / GRID; known[k] = 1; if (!d.rough[((j - q.z) / GRID) * N + (i - q.x) / GRID]) continue; rough[k] = 1;
        for (let v = 0; v <= GRID; v++) for (let u = 0; u <= GRID; u++) fine[(j - z0 + v) * FINE + i - x0 + u] = d.fine[(j - q.z + v) * (BLOCK + 1) + i - q.x + u];
      }
      d.cuts.cell.forEach((c, k) => { const x = q.x + (c % BLOCK), z = q.z + Math.floor(c / BLOCK); if (x < x0 || z < z0 || x >= x1 || z >= z1) return; cell.push((z + half) * M + x + half); line.push(d.cuts.line[k * 2], d.cuts.line[k * 2 + 1]); for (let e = 0; e < 4; e++) far.push(d.cuts.far[k * 4 + e]); });
    }
    if (this.needs(p).some((q) => q.sheet !== s)) this.beyond(s, x0, z0, surface, heights, fine, rough, known);
    // Things of the blocks around, in the metres of this sheet.
    const rest = s.head, box = (o: readonly (readonly number[])[], r = 0) => reaches(o, x0 - r, z0 - r, x1 + r, z1 + r), moved = <T extends readonly [number, number, ...unknown[]]>(l: readonly T[], dx: number, dz: number) => (dx || dz ? l.map((v) => [v[0] + dx, v[1] + dz, ...v.slice(2)] as unknown as T) : (l as T[]));
    const flush: NonNullable<World['flush']> = [], steps: NonNullable<World['steps']> = [], buildings: Building[] = [], doors: NonNullable<World['doors']> = [], venues: NonNullable<World['venues']> = [];
    for (const { t, dx, dz, rough } of near) {
      if (!rough || s.head.area === DRAFT) for (const o of t.flush ?? []) flush.push(moved(o, dx, dz)); /* a rough block has no kerbs at all, also under the finished ground that takes a part of it */ for (const q of t.steps ?? []) steps.push(dx || dz ? { ...q, p: moved(q.p, dx, dz) } : q); for (const b of t.buildings ?? []) if (!dx && !dz) buildings.push(b);
      doors.push(...moved(t.doors ?? [], dx, dz)); venues.push(...moved(t.venues ?? [], dx, dz));
    }
    const edges = this.waysIn(x0 + ox, z0 + oz, x1 + ox, z1 + oz).map((e) => ({ ...e, p: moved(e.p, -ox, -oz) }));
    const wide = this.wide(), here = { x0: x0 + ox, z0: z0 + oz, x1: x1 + ox, z1: z1 + oz }, all = <T, R>(from: Squares<Of<T>>, turn: (t: T, dx: number, dz: number, h: SheetHead) => R): R[] => from.in(here).map(({ t, h }) => turn(t, h.at[0] - ox, h.at[1] - oz, h));
    const world = {
      ...rest, grid: GRID, tile: BLOCK, edges, flush, steps, buildings, doors, venues, nodes: [], trees: [], piers: [], lamps: [], benches: [], bins: [], shelters: [], barriers: [], stacks: [], places: [], shore: this.shoreIn(x0, z0, x1, z1, ox, oz), tiles: [],
      // Its points are the same ones for every block, so that the beds of two meet.
      sea: { x: Math.floor((x0 + ox) / STEP) * STEP - ox, z: Math.floor((z0 + oz) / STEP) * STEP - oz, wide: Math.ceil(WIDE / STEP + 1) * STEP },
      bridges: all(wide.bridges, (b, dx, dz) => (dx || dz ? { ...b, o: moved(b.o, dx, dz), p: moved(b.p, dx, dz), m: Object.fromEntries(Object.entries(b.m).map(([k, m]) => [k, m.map((v, i) => v + (i % 2 ? dz : dx))])) } : b)),
      rails: all(wide.rails, (r, dx, dz) => ({ ...r, p: moved(r.p, dx, dz) })),
      // A lake may be kilometres long: of those of the draft, what lies in the window.
      ponds: all(wide.ponds, (q, dx, dz, h) => { const o = moved(q.o, dx, dz), i = q.i?.map((g) => moved(g, dx, dz)); if (h.area !== DRAFT) return { ...q, o, ...(i && { i }) }; const at = { x0, z0, x1, z1 }; return { ...q, part: true, o: clipped(o, at), i: (i ?? []).map((g) => clipped(g, at)).filter((g) => g.length > 2) }; }).filter((q) => q.o.length > 2),
      platforms: (s.head.platforms ?? []).filter((q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1), yards: (s.head.yards ?? []).filter((y) => box(y.o)), turf: (s.head.turf ?? []).filter((o) => box(o)),
    } as unknown as World;
    return { world, window: { x: x0, z: z0, wide: WIDE }, heights, size: SIZE, fine, rough, cuts: { cell: Uint32Array.from(cell), line: Uint16Array.from(line), far: Int16Array.from(far) }, surface, mesh: new ArrayBuffer(0) };
  }
  /** What is long or wide, by square: there are hundreds of bridges and lakes, and a block needs one or two. */
  private wide() { const each = <T>(pick: (h: SheetHead) => T[] | undefined, line: (t: T) => readonly (readonly [number, number, ...unknown[]])[]) => new Squares<Of<T>>(this.sheets.flatMap(({ head: h }) => (pick(h) ?? []).map((t) => ({ t, h }))), ({ t, h }) => { const b = boxOf(line(t) as [number, number][]), [x, z] = h.at; return { x0: b.x0 + x, z0: b.z0 + z, x1: b.x1 + x, z1: b.z1 + z }; });
    return (this.known ??= { bridges: each((h) => h.bridges, (b) => b.o), rails: each((h) => h.rails, (r) => r.p), ponds: each((h) => h.ponds, (q) => q.o) }); }
  private known?: { bridges: Squares<Of<World['bridges'][number]>>; rails: Squares<Of<NonNullable<World['rails']>[number]>>; ponds: Squares<Of<NonNullable<World['ponds']>[number]>> };
  /** The outlines of the land as far as they run through a rectangle, in a sheet's metres: closed ones as a whole, others as lines whose ends lie outside. */
  private outlines: { p: [number, number][]; x0: number; z0: number; x1: number; z1: number }[] | null = null;
  private shoreIn(x0: number, z0: number, x1: number, z1: number, ox: number, oz: number): [number, number][][] {
    // Long straight pieces in parts of 20 of the steps in which the shore is built, so that its points stay where they are.
    this.outlines ??= this.head.shore.map((ring) => {
      const p: [number, number][] = []; ring.forEach(([x, z], i) => { if (i) { const [u, v] = ring[i - 1], n = Math.ceil(Math.hypot(x - u, z - v) / 1.2); for (let k = 20; k < n; k += 20) p.push([u + ((x - u) * k) / n, v + ((z - v) * k) / n]); } p.push([x, z]); });
      const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), least = (l: number[]) => l.reduce((a, b) => Math.min(a, b)), most = (l: number[]) => l.reduce((a, b) => Math.max(a, b)); return { p, x0: least(xs), z0: least(zs), x1: most(xs), z1: most(zs) };
    });
    const a = x0 + ox, b = z0 + oz, c = x1 + ox, d = z1 + oz, out: [number, number][][] = [], put = (l: [number, number][]) => out.push(l.map(([x, z]) => [x - ox, z - oz]));
    for (const o of this.outlines) {
      if (o.x1 < a || o.x0 > c || o.z1 < b || o.z0 > d) continue; const { p } = o; if (o.x0 >= a && o.x1 <= c && o.z0 >= b && o.z1 <= d) { put(p); continue; }
      const touches = (i: number) => { const [u, v] = p[i], [x, z] = p[i + 1]; return Math.max(u, x) >= a && Math.min(u, x) <= c && Math.max(v, z) >= b && Math.min(v, z) <= d; }, runs: [number, number][][] = []; let run: [number, number][] | null = null;
      for (let i = 0; i < p.length - 1; i++) { if (!touches(i)) { run = null; continue; } if (!run) runs.push((run = [p[i]])); run.push(p[i + 1]); }
      // The point where a ring begins is no end.
      if (runs.length > 1 && touches(0) && touches(p.length - 2)) runs[0] = [...runs.pop()!, ...runs[0].slice(1)];
      runs.forEach(put);
    }
    return out;
  }
  /** What lies beyond a seam is the neighbour's: its surfaces, and its heights where this sheet has none. */
  private beyond(s: Sheet, x0: number, z0: number, surface: Uint8Array, heights: Float32Array, fine: Int16Array, rough: Uint8Array, known: Uint8Array) {
    const [ox, oz] = s.head.at, raw = (x: number, z: number): { d: BlockData; x: number; z: number } | null => { const q = this.placeOf(x, z), d = q && q.sheet.blocks.get(q.key); return d ? { d, x: x - q!.sheet.head.at[0] - q!.x, z: z - q!.sheet.head.at[1] - q!.z } : null; };
    for (let j = 0; j < WIDE; j++) for (let i = 0; i < WIDE; i++) { const x = x0 + i + 0.5 + ox, z = z0 + j + 0.5 + oz; if (this.sheetAt(x, z) === s) continue; const r = raw(x, z); if (r) surface[j * WIDE + i] = r.d.surface[Math.floor(r.z) * BLOCK + Math.floor(r.x)]; }
    const high = (i: number, j: number) => { const r = raw(x0 + i + ox + 0.001, z0 + j + oz + 0.001); return r ? heightIn(r.d, r.x, r.z) : -5; };
    for (let v = 0; v < SIZE - 1; v++) for (let u = 0; u < SIZE - 1; u++) {
      const k = v * (SIZE - 1) + u; if (known[k] || !raw(x0 + u * GRID + 2 + ox, z0 + v * GRID + 2 + oz)) continue; rough[k] = 1; const at = (a: number, b: number) => (v + b) * SIZE + u + a;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (heights[at(a, b)] === -5) heights[at(a, b)] = high((u + a) * GRID, (v + b) * GRID);
      const [p, q, r, w] = [heights[at(0, 0)], heights[at(1, 0)], heights[at(0, 1)], heights[at(1, 1)]];
      for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) { const a = i / GRID, b = j / GRID, y = a > b ? p + a * (q - p) + b * (w - q) : p + b * (r - p) + a * (w - r); fine[(v * GRID + j) * FINE + u * GRID + i] = Math.round((high(u * GRID + i, v * GRID + j) - y) * 100); }
    }
  }

  /** Can the ground of a block be made? */
  ready(p: Place) { return this.isHere(p) && this.needs(p).every((q) => this.isHere(q)); } // itself first: what a block needs takes a while to find
  /** The ground of a block with its margin, in the metres of its sheet; made at the first call. */
  plot(p: Place): Terrain | null {
    const was = p.sheet.plots.get(p.key); if (was) return was; if (!this.ready(p)) return null;
    const t = new Terrain(this.window(p)); p.sheet.plots.set(p.key, t); this.last = null; return t;
  }
  private last: { x0: number; z0: number; t: Terrain; dx: number; dz: number; whole: boolean; sheet: Sheet } | null = null;
  /** Who answers for a place in the world, and what to add to have it in their metres. */
  at(x: number, z: number): Answer {
    const l = this.last; if (l && x >= l.x0 && z >= l.z0 && x < l.x0 + BLOCK && z < l.z0 + BLOCK && (l.whole || this.sheetAt(x, z) === l.sheet)) return l;
    const p = this.placeOf(x, z), t = p && p.sheet.plots.get(p.key); if (!p || !t) return this.faint;
    const [dx, dz] = p.sheet.head.at; const found: NonNullable<Blocks['last']> = { x0: p.x + dx, z0: p.z + dz, t, dx: -dx, dz: -dz, sheet: p.sheet, whole: this.needs(p).every((q) => q.sheet === p.sheet) }; this.last = found; return found;
  }
  /** The rough world, as ground to stand on until the real one is there. */
  readonly faint: Answer = (() => {
    const surface = (x: number, z: number) => { const c = this.sketch ? classAt(this.sketch, x, z) : WATER; return c === BEYOND ? WATER : c; }, ground = (x: number, z: number) => (this.sketch ? heightAt(this.sketch, x, z) : 0), none = () => undefined;
    const t: Pick<Terrain, Asked> = {
      surface, ground, street: ground, side: ground, ride: ground, stand: ground, foot: ground, rise: () => 0, sunk: () => 0, level: () => 0, stepped: () => false, cut: none, bore: none, walled: () => false, isRough: () => false, deck: () => null, pond: () => null, onDeck: () => false,
      slope: (x, z, _, w) => [(ground(x + w, z) - ground(x - w, z)) / (2 * w), (ground(x, z + w) - ground(x, z - w)) / (2 * w)],
      normal: (x, z, out) => { const a = (ground(x + 5, z) - ground(x - 5, z)) / 10, b = (ground(x, z + 5) - ground(x, z - 5)) / 10, l = Math.hypot(a, 1, b); out.x = -a / l; out.y = 1 / l; out.z = -b / l; },
      drop: (x, z) => (surface(x, z) === WATER ? Math.min(0, ground(x, z)) : ground(x, z)), below: (_x, _z, y) => y, wet: (x, z) => surface(x, z) === WATER,
    };
    return { t, dx: 0, dz: 0 };
  })();
  /** The ground of the world in its own metres, for whoever moves about. */
  readonly ground: Terrain = new View(this, 0, 0);
  /** A block as a little world of its own, in the metres of its sheet, for all that builds from a `World`: what stands on it, and of what is long or wide (ways, bridges, tracks, courts) all that comes near. */
  worldOf(p: Place): World {
    const own = p.sheet.blocks.get(p.key); if (!own) throw new Error(`Block ${p.key} is not here`);
    const w = this.window(p).world, inside = <T extends { x: number; z: number }>(l: T[] = []) => l.filter((q) => q.x >= p.x && q.x < p.x + BLOCK && q.z >= p.z && q.z < p.z + BLOCK), none = { trees: [], piers: [], lamps: [], benches: [], bins: [], shelters: [], barriers: [], stacks: [], buildings: [], doors: [], venues: [], steps: [], flush: [], cars: [], racks: [], roofs: [], hung: undefined };
    return { ...w, ...none, ...own.things, hung: own.things.hung?.map((h) => [h.x, h.z] as [number, number]), yards: inside(w.yards), platforms: inside(w.platforms) } as World;
  }
  /** The ground for those who build a block, in the metres of its sheet: it goes on into the blocks around, and its lists are those of the block and its margin. */
  of(p: Place): Terrain { const own = this.plot(p); if (!own) throw new Error(`The ground of ${p.key} is not here`); const { views } = p.sheet; let v = views.get(p.key); if (!v) views.set(p.key, (v = new View(this, p.sheet.head.at[0], p.sheet.head.at[1], own, p))); return v; }
}

/** What is asked at a place. */
type Asked = 'surface' | 'ground' | 'street' | 'side' | 'ride' | 'stand' | 'foot' | 'rise' | 'sunk' | 'level' | 'stepped' | 'cut' | 'walled' | 'slope' | 'isRough' | 'bore' | 'normal' | 'deck' | 'pond' | 'onDeck' | 'drop' | 'below' | 'wet';
interface Answer { t: Pick<Terrain, Asked>; dx: number; dz: number }
type Lists = Omit<Terrain, Asked | 'ownDeck'>;
const EMPTY: Lists = { half: Infinity, x0: -Infinity, z0: -Infinity, wide: Infinity, doors: [], venues: [], cuts: new Map(), bores: [], flights: [], laid: [], parks: [], floors: [], stepCovers: () => [], rails: () => [], deckCovers: () => [], holds: () => true, forget() {} };

/** The ground of all blocks as one, seen from a sheet's middle or the world's. */
class View implements Terrain {
  readonly half; readonly x0; readonly z0; readonly wide; readonly doors; readonly venues; readonly cuts; readonly bores; readonly flights: Stairs[]; readonly laid; readonly parks; readonly floors; readonly perch;
  constructor(private blocks: Blocks, private ox: number, private oz: number, private own: Lists | Terrain = EMPTY, private place?: Place) {
    ({ half: this.half, x0: this.x0, z0: this.z0, wide: this.wide, doors: this.doors, venues: this.venues, cuts: this.cuts, bores: this.bores, flights: this.flights, laid: this.laid, parks: this.parks, floors: this.floors, perch: this.perch } = own);
  }
  stepCovers() { return this.own.stepCovers(); } rails() { return this.own.rails(); } deckCovers() { return this.own.deckCovers(); } forget() { this.own.forget(); }
  /** Whether what stands here belongs to this block. */
  holds(x: number, z: number) { const p = this.place; if (!p) return true; const q = this.blocks.placeOf(x + this.ox, z + this.oz); return q ? q.key === p.key && q.sheet === p.sheet : Math.floor(x / BLOCK) * BLOCK === p.x && Math.floor(z / BLOCK) * BLOCK === p.z; }
  private ask<T>(x: number, z: number, f: (t: Pick<Terrain, Asked>, x: number, z: number, dx: number, dz: number) => T): T { const u = x + this.ox, v = z + this.oz, a = this.blocks.at(u, v), { place: p, own } = this;
    // Where the block beside is not here yet, its own margin serves.
    if (p && a === this.blocks.faint && x >= own.x0 && z >= own.z0 && x < own.x0 + own.wide && z < own.z0 + own.wide) return f(own as Terrain, x, z, 0, 0); return f(a.t, u + a.dx, v + a.dz, this.ox + a.dx, this.oz + a.dz); }
  surface(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.surface(u, v)); }
  ground(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.ground(u, v)); }
  street(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.street(u, v)); }
  side(x: number, z: number, level: 0 | 1 | 2) { return this.ask(x, z, (t, u, v) => t.side(u, v, level)); }
  ride(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.ride(u, v, y)); }
  stand(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.stand(u, v, y)); }
  foot(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.foot(u, v, y)); }
  rise(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.rise(u, v)); }
  sunk(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.sunk(u, v)); }
  level(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.level(u, v)); }
  stepped(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.stepped(u, v)); }
  walled(ax: number, az: number, bx: number, bz: number) { return this.ask(ax, az, (t, u, v, dx, dz) => t.walled(u, v, bx + dx, bz + dz)); }
  slope(x: number, z: number, level: 0 | 1 | 2, w: number) { return this.ask(x, z, (t, u, v) => t.slope(u, v, level, w)); }
  isRough(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.isRough(u, v)); }
  normal(x: number, z: number, out: { x: number; y: number; z: number }, level?: 0 | 1 | 2) { this.ask(x, z, (t, u, v) => t.normal(u, v, out, level)); }
  deck(x: number, z: number, y?: number) { return this.ask(x, z, (t, u, v) => t.deck(u, v, y)); }
  ownDeck(x: number, z: number, d: number) {
    // A block has only the bridges near it, numbered anew: the number of a way's bridge is that of the whole world.
    const s = this.blocks.sheets.find((q) => d >= q.first && d < q.first + q.head.bridges.length); return s ? deckNear(this, x, z, onLine(s.head.bridges[d - s.first], x + this.ox - s.head.at[0], z + this.oz - s.head.at[1])) : null;
  }
  pond(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.pond(u, v)); }
  onDeck(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.onDeck(u, v, y)); }
  drop(x: number, z: number) { return this.ask(x, z, (t, u, v) => t.drop(u, v)); }
  below(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.below(u, v, y)); }
  wet(x: number, z: number, y: number) { return this.ask(x, z, (t, u, v) => t.wet(u, v, y)); }
  cut(x: number, z: number): Cut | undefined { return this.ask(x, z, (t, u, v, dx, dz) => { const c = t.cut(u, v); return c && (dx || dz) ? { ...c, ax: c.ax - dx, az: c.az - dz, bx: c.bx - dx, bz: c.bz - dz } : c; }); }
  bore(x: number, z: number, y: number): Bore | undefined { return this.ask(x, z, (t, u, v, dx, dz) => { const b = t.bore(u, v, y); return b && (dx || dz) ? shifted(b, dx, dz) : b; }); }
}
/** The same passage in other metres; the same object every time, as people compare them. */
const SHIFTED = new WeakMap<Bore['u'], Map<string, Bore>>();
function shifted(b: Bore, dx: number, dz: number): Bore {
  let by = SHIFTED.get(b.u); if (!by) SHIFTED.set(b.u, (by = new Map())); const k = `${dx} ${dz}`; let s = by.get(k);
  if (!s) by.set(k, (s = new Bore({ ...b.u, a: [b.u.a[0] - dx, b.u.a[1] - dz, b.u.a[2]], b: [b.u.b[0] - dx, b.u.b[1] - dz, b.u.b[2]] }))); return s;
}
