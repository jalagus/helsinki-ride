// The world of a folder for tools and tests: each block is read when somebody asks about a place on it, and those not asked about for the longest are let go again.
// So a tool may look at any part of a world that is far too large to be held at once. Go through it place by place, or the same blocks are read again and again.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { areaBy } from '../src/areas';
import { type BlockData, Blocks, type Everywhere, type Place, readBlock } from '../src/world/blocks';
import { DRAFT } from '../src/world/crossings';
import { squareOf } from '../src/world/nearWays';
import { Walls } from '../src/world/obstacles';
import { obstaclesOf } from '../src/world/standing';
import { nameOf } from '../src/world/stream';
import { readEverywhere } from '../src/world/waysFile';

export const bytesOf = (file: string) => { const b = gunzipSync(readFileSync(file)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
/** Numbers of blocks, their ground, and what stands on them, that are kept at once. */
const MOST = { blocks: 700, plots: 500, walls: 500 };

export class FolderBlocks extends Blocks {
  /** Blocks in the order in which they were last asked for, by name. */
  private kept = new Map<string, Place>(); private ground_ = new Map<string, Place>(); readonly walls: FolderWalls;
  constructor(readonly folder: string, head: Everywhere = readEverywhere(bytesOf(`${folder}/world.json.gz`), bytesOf(`${folder}/ways.bin.gz`))) { super(head); this.walls = new FolderWalls(this); }
  read(p: Place): BlockData { return readBlock(bytesOf(`${this.folder}/blocks/${nameOf(p)}.bin.gz`)); }
  /** The numbers of a block. */
  data(p: Place): BlockData {
    const name = nameOf(p); let d = p.sheet.blocks.get(p.key); if (!d) this.add(p, (d = this.read(p))); this.kept.delete(name); this.kept.set(name, p);
    if (this.kept.size > MOST.blocks) for (const [k, q] of [...this.kept].slice(0, MOST.blocks / 5)) { this.kept.delete(k); this.ground_.delete(k); this.remove(q); this.laid.clear(); } return d;
  }
  override plot(p: Place) {
    const name = nameOf(p); if (!p.sheet.plots.has(p.key)) for (const q of this.needs(p)) this.data(q); this.ground_.delete(name); this.ground_.set(name, p);
    if (this.ground_.size > MOST.plots) for (const [k, q] of [...this.ground_].slice(0, MOST.plots / 5)) { this.ground_.delete(k); q.sheet.plots.delete(q.key); q.sheet.views.delete(q.key); this.laid.clear(); } return super.plot(p);
  }
  /** The blocks round this one may have been let go while its ground was kept. */
  override worldOf(p: Place) { for (const q of this.needs(p)) this.data(q); return super.worldOf(p); }
  /** Squares of 50 m whose ground is here, until some is let go. */
  private laid = new Set<number>();
  override at(x: number, z: number) {
    const i = Math.floor(x / 50), j = Math.floor(z / 50), k = squareOf(i, j);
    if (!this.laid.has(k)) { for (const [a, b] of [[1, 1], [49, 1], [1, 49], [49, 49], [25, 25]]) { const p = this.placeOf(i * 50 + a, j * 50 + b); if (p) this.plot(p); } this.laid.add(k); } return super.at(x, z);
  }
  /** Goes through all blocks once, without keeping them. */
  *each(): Generator<{ p: Place; d: BlockData }> { for (const p of this.all()) yield { p, d: p.sheet.blocks.get(p.key) ?? this.read(p) }; }
  /** Is a place taken from the rough sheet of Espoo? */
  rough(x: number, z: number) { return this.sheetAt(x, z)?.head.area === DRAFT; }
}

/** What stops people, made for each square when somebody comes near. */
export class FolderWalls extends Walls {
  private made = new Map<string, true>(); constructor(private blocks: FolderBlocks) { super(); }
  /** Squares of 50 m round which everything has come, until something is let go. */
  private sure = new Set<number>();
  /** What stands on a block may reach over its edge. */
  protected override near(x0: number, z0: number, x1 = x0, z1 = z0) {
    for (let i = Math.floor(x0 / 50); i <= Math.floor(x1 / 50); i++) for (let j = Math.floor(z0 / 50); j <= Math.floor(z1 / 50); j++) {
      const k = squareOf(i, j); if (this.sure.has(k)) continue; const all = new Map<string, Place>(); for (let a = -45; a <= 95; a += 35) for (let b = -45; b <= 95; b += 35) { const p = this.blocks.placeOf(i * 50 + a, j * 50 + b); if (p) all.set(nameOf(p), p); }
      for (const [name, p] of all) this.come(p, name); this.sure.add(k);
    }
    return super.near(x0, z0, x1, z1);
  }
  private come(p: Place, name: string) {
    if (this.made.has(name)) { this.made.delete(name); this.made.set(name, true); return; }
    this.made.set(name, true); const d = this.blocks.data(p), t = this.blocks.of(p); this.add(name, obstaclesOf(this.blocks.worldOf(p), d.things, t, areaBy(p.sheet.head.area).hand), ...p.sheet.head.at);
    if (this.made.size > MOST.walls) for (const k of [...this.made.keys()].slice(0, MOST.walls / 5)) { this.made.delete(k); this.remove(k); this.sure.clear(); }
  }
}
