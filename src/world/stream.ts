// Keeps the world loaded round the player: blocks within REACH come, the nearest first, and are built one after the other; far ones go when there are more than may stay.
// A ride and a jump to the other end of the world are the same thing here: only the place changes.
import { BLOCK, type Blocks, type BlockData, type Place } from './blocks';
import type { Parts } from './parts';

/** How far out blocks are wanted, and how far one must be to be let go of, in metres from its nearest edge. */
export const REACH = 1000, SPARE = 1300;
const AT_ONCE = 6, AGAIN = [2, 5, 15, 30]; // downloads side by side, and seconds until one that failed is tried again

/** What is made of a block: it is worked on in parts, and freed with the block. */
export interface Built { dispose(): void }
export interface Makers<T extends Built> {
  fetch(p: Place): Promise<BlockData>;
  /** Hears which blocks are wanted and not begun yet, the nearest first: some of their work can be done elsewhere meanwhile. `ready` says when that is done. */
  ahead?(near: readonly Place[]): void; ready?(p: Place): boolean;
  /** All its neighbours' numbers are here when this is called. */
  build(p: Place): Parts<T>;
  /** It is there, or about to go. */
  onCome?(p: Spot, t: T): void; onGo?(p: Spot, t: T): void;
}
/** With its middle in the world. */
export type Spot = Place & { mx: number; mz: number; name: string };

export class Stream<T extends Built> {
  readonly built = new Map<string, { p: Spot; t: T }>();
  private all: Spot[]; private byName: Map<string, Spot>; private coming = new Set<string>(); private failed = new Map<string, { times: number; at: number }>(); private going: { p: Spot; work: Parts<T> } | null = null;
  private x = 0; private z = 0; private now = 0;
  /** `most` built blocks may stay beyond SPARE, for whoever turns round. */
  constructor(private blocks: Blocks, private make: Makers<T>, public most = 60) { this.all = [...blocks.all()].map((p) => ({ ...p, name: nameOf(p) })); this.byName = new Map(this.all.map((p) => [p.name, p])); }

  /** Metres from the viewer to the nearest edge of a block. */
  private far(p: Spot) { return Math.hypot(Math.max(0, Math.abs(p.mx - this.x) - BLOCK / 2), Math.max(0, Math.abs(p.mz - this.z) - BLOCK / 2)); }

  /** Before each picture: where the viewer is, the seconds on the clock, and how many milliseconds may be spent. */
  update(x: number, z: number, now: number, budget: number) {
    if (this.over) return;
    this.x = x; this.z = z; this.now = now; const near = this.all.map((p) => ({ p, d: this.far(p) })).filter((q) => q.d < REACH).sort((a, b) => a.d - b.d);
    this.load(near.map((q) => q.p)); this.make.ahead?.(near.filter((q) => !this.built.has(q.p.name) && this.going?.p !== q.p).map((q) => q.p));
    // What is being built for a place that was left behind is given up.
    if (this.going && this.far(this.going.p) > SPARE) this.going = null;
    const until = performance.now() + budget;
    do {
      this.going ??= this.next(near.map((q) => q.p)); if (!this.going) break;
      const { p, work } = this.going, s = work.next(); if (!s.done) continue;
      this.going = null; this.built.set(p.name, { p, t: s.value }); this.make.onCome?.(p, s.value);
    } while (performance.now() < until);
    this.drop();
  }
  private next(near: Spot[]) { const p = near.find((q) => !this.built.has(q.name) && this.blocks.ready(q) && (this.make.ready?.(q) ?? true)); return p ? { p, work: this.make.build(p) } : null; }

  /** Blocks are fetched with those their margins reach into, in the order in which they are needed. */
  private load(near: Spot[]) {
    for (const p of near) { if (this.coming.size >= AT_ONCE) return; if (this.built.has(p.name)) continue; for (const q of this.blocks.needs(p)) { if (this.coming.size >= AT_ONCE) return; this.get(q); } }
  }
  private get(p: Place) {
    const name = nameOf(p), bad = this.failed.get(name); if (this.blocks.isHere(p) || this.coming.has(name) || (bad && this.now < bad.at)) return;
    this.coming.add(name);
    this.make.fetch(p).then((d) => { this.failed.delete(name); this.blocks.add(p, d); }, () => { const times = (bad?.times ?? 0) + 1; this.failed.set(name, { times, at: this.now + AGAIN[Math.min(times, AGAIN.length) - 1] }); }).finally(() => this.coming.delete(name));
  }
  private drop() {
    const left = [...this.built].map(([name, q]) => ({ name, ...q, d: this.far(q.p) })).filter((q) => q.d > SPARE).sort((a, b) => b.d - a.d);
    // One at a time: the graphics card takes a while to forget a block.
    for (const { name, p, t } of left.slice(0, Math.min(1, Math.max(0, left.length - this.most)))) { this.built.delete(name); this.make.onGo?.(p, t); t.dispose(); }
    // Numbers nobody needs any more.
    if (left.length <= this.most) return; const need = new Set([...this.built.values()].flatMap(({ p }) => this.blocks.needs(p).map(nameOf)));
    for (const p of this.all) if (this.blocks.isHere(p) && !need.has(p.name) && this.far(p) > SPARE) this.blocks.remove(p);
  }

  /** Nothing more is wanted. */
  dismiss() { this.over = true; }
  private over = false;
  /** Is all there within so many metres? */
  settled(within = REACH) { return this.all.every((p) => this.built.has(p.name) || this.far(p) >= within); }
  /** The same for another place than the viewer's. */
  settledAt(x: number, z: number, within: number) { return this.all.every((p) => this.built.has(p.name) || Math.hypot(Math.max(0, Math.abs(p.mx - x) - BLOCK / 2), Math.max(0, Math.abs(p.mz - z) - BLOCK / 2)) >= within); }
  /** Something near keeps failing to come, so the player should know. */
  get stuck() { return [...this.failed].some(([name, f]) => f.times >= 2 && this.far(this.byName.get(name)!) < REACH); }
}
export const nameOf = (p: Place) => `${p.sheet.head.area}_${p.key}`;
