// Keeps the world loaded round the player: blocks within REACH come, the nearest first, and are built one after the other; far ones go when there are more than may stay.
// A ride and a jump to the other end of the world are the same thing here: only the place changes.
import { BLOCK, type Blocks, type BlockData, type Place } from './blocks';
import type { Parts } from './parts';
import { Squares } from './squares';

/** How far out blocks are wanted, and how far one must be to be let go of, in metres from its nearest edge. */
export const REACH = 1000, SPARE = 1300;
/** With little memory for shapes (`tight`): blocks go when it is fuller than the first share, and come back below the second. What lies this near, or this far straight ahead, always stays, in metres. */
const FULL = 0.95, EASY = 0.8, KEEP = 200, AHEAD = 400;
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
  private all: Squares<Spot>; private byName: Map<string, Spot>; private coming = new Set<string>(); private failed = new Map<string, { times: number; at: number }>(); private going: { p: Spot; work: Parts<T> } | null = null;
  private x = 0; private z = 0; private now = 0;
  /** How full the memory for shapes is, 1 being all of it; whoever draws sets it, if there is a limit. The furthest blocks then go before their time, and those behind the traveller count as further. */
  tight?: () => number;
  /** How far out blocks are wanted while memory is short, counted as `weight` does; and the way one has travelled over the last few dozen metres, so a turn of the head changes nothing. */
  private reach = Infinity; private dx = 0; private dz = 0; private told = false;
  /** `REACH` and `SPARE`, or less where a light picture is wanted: the rough world then begins sooner. */ private out = REACH; private gone = SPARE;
  spread(out: number, most: number, spare = SPARE - REACH) { this.out = Math.min(REACH, out); this.gone = this.out + spare; this.most = most; }
  /** `most` built blocks may stay beyond SPARE, for whoever turns round. */
  constructor(private blocks: Blocks, private make: Makers<T>, public most = 60) { this.all = new Squares([...blocks.all()].map((p) => ({ ...p, name: nameOf(p) })), ({ mx, mz }) => ({ x0: mx - BLOCK / 2, z0: mz - BLOCK / 2, x1: mx + BLOCK / 2, z1: mz + BLOCK / 2 }), 400); this.byName = new Map(this.all.all.map((p) => [p.name, p])); }

  private within(x: number, z: number, r: number) { return this.all.in({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }); }
  /** Metres from the viewer to the nearest edge of a block. */
  private far(p: Spot) { return Math.hypot(Math.max(0, Math.abs(p.mx - this.x) - BLOCK / 2), Math.max(0, Math.abs(p.mz - this.z) - BLOCK / 2)); }

  /** Metres to a block, half as much again if it lies straight behind. */
  private weight(p: Spot) { const x = p.mx - this.x, z = p.mz - this.z, l = Math.hypot(x, z) || 1; return this.far(p) * (1 + 0.5 * Math.max(0, -(x * this.dx + z * this.dz) / l)); }
  private kept(p: Spot) { const d = this.far(p), x = p.mx - this.x, z = p.mz - this.z; return d < KEEP || (d < AHEAD && x * this.dx + z * this.dz > 0.7 * Math.hypot(x, z)); }
  private wanted(p: Spot) { return this.reach === Infinity || this.weight(p) < this.reach || this.kept(p); }
  private travel(x: number, z: number) {
    const mx = x - this.x, mz = z - this.z, l = Math.hypot(mx, mz); if (l > BLOCK) { this.dx = this.dz = 0; this.reach = Infinity; return; } // a jump
    if (l > 0) { const k = Math.min(1, l / 40); this.dx += (mx / l - this.dx) * k; this.dz += (mz / l - this.dz) * k; }
  }
  /** One block at a time goes, and the reach with it; it grows again, slowly, only once all within it is there. */
  private squeeze(full: number, dt: number, near: readonly { p: Spot }[]) {
    if (full >= FULL) {
      let worst: Spot | null = null, w = 0; for (const { p } of this.built.values()) if (!this.kept(p)) { const v = this.weight(p); if (v > w) { w = v; worst = p; } }
      if (worst) { this.reach = Math.min(this.reach, w); this.let(worst.name); } else if (!this.told) { this.told = true; console.warn('There is not enough memory even for what lies close by: the limit is passed.'); }
    } else if (full < EASY && this.reach < Infinity && !this.going && near.every(({ p }) => this.built.has(p.name))) { this.reach += 20 * dt; if (this.reach > this.out * 1.5) this.reach = Infinity; }
  }
  private let(name: string) { const { p, t } = this.built.get(name)!; this.built.delete(name); this.make.onGo?.(p, t); t.dispose(); }

  /** Before each picture: where the viewer is, the seconds on the clock, and how many milliseconds may be spent. */
  update(x: number, z: number, now: number, budget: number) {
    if (this.over) return;
    if (this.tight) this.travel(x, z); const dt = now - this.now; this.x = x; this.z = z; this.now = now; const near = this.within(x, z, this.out).map((p) => ({ p, d: this.far(p) })).filter((q) => q.d < this.out && this.wanted(q.p)).sort((a, b) => a.d - b.d);
    this.load(near.map((q) => q.p)); this.make.ahead?.(near.filter((q) => !this.built.has(q.p.name) && this.going?.p !== q.p).map((q) => q.p));
    // What is being built for a place that was left behind is given up.
    if (this.going && this.far(this.going.p) > this.gone) this.going = null;
    const until = performance.now() + budget;
    do {
      this.going ??= this.next(near.map((q) => q.p)); if (!this.going) break;
      const { p, work } = this.going; let s: IteratorResult<unknown, T>;
      // A generator that has thrown says next time that it is done, with nothing in its hands: taken for a block, that would stop the world for good.
      try { s = work.next(); } catch (e) { console.error(`Block ${p.name} could not be built and is tried again.`, e); this.going = null; this.put(p.name); break; }
      if (!s.done) continue;
      this.going = null; this.failed.delete(p.name); this.built.set(p.name, { p, t: s.value }); this.make.onCome?.(p, s.value);
    } while (performance.now() < until);
    this.drop(near); if (this.tight) this.squeeze(this.tight(), dt, near);
  }
  private next(near: Spot[]) { const p = near.find((q) => !this.built.has(q.name) && !(this.now < (this.failed.get(q.name)?.at ?? 0)) && this.blocks.ready(q) && (this.make.ready?.(q) ?? true)); return p ? { p, work: this.make.build(p) } : null; }

  /** Blocks are fetched with those their margins reach into, in the order in which they are needed. */
  private load(near: Spot[]) {
    for (const p of near) { if (this.coming.size >= AT_ONCE) return; if (this.built.has(p.name)) continue; for (const q of this.blocks.needs(p)) { if (this.coming.size >= AT_ONCE) return; this.get(q); } }
  }
  private get(p: Place) {
    const name = nameOf(p), bad = this.failed.get(name); if (this.blocks.isHere(p) || this.coming.has(name) || (bad && this.now < bad.at)) return;
    this.coming.add(name);
    this.make.fetch(p).then((d) => { this.failed.delete(name); this.blocks.add(p, d); }, () => this.put(name)).finally(() => this.coming.delete(name));
  }
  /** Puts off what failed, longer each time. */
  private put(name: string) { const times = (this.failed.get(name)?.times ?? 0) + 1; this.failed.set(name, { times, at: this.now + AGAIN[Math.min(times, AGAIN.length) - 1] }); }
  private drop(near: readonly { p: Spot }[]) {
    const left = [...this.built].map(([name, q]) => ({ name, ...q, d: this.far(q.p) })).filter((q) => q.d > this.gone).sort((a, b) => b.d - a.d);
    // One at a time: the graphics card takes a while to forget a block.
    for (const { name } of left.slice(0, Math.min(1, Math.max(0, left.length - this.most)))) this.let(name);
    // Numbers nobody needs any more. A block at the edge of what is wanted needs some from beyond `gone`: they stay for the one being built, or it breaks off half way, and for those still to come, or they are fetched for ever.
    if (left.length <= this.most) return; const need = new Set([...this.built.values(), ...near, ...(this.going ? [this.going] : [])].flatMap(({ p }) => this.blocks.needs(p).map(nameOf)));
    for (const q of [...this.blocks.here()]) { const p = this.byName.get(nameOf(q))!; if (!need.has(p.name) && this.far(p) > this.gone) this.blocks.remove(p); }
  }

  /** Nothing more is wanted. */
  dismiss() { this.over = true; }
  private over = false;
  /** Is all there within so many metres? What memory has no room for is not waited for. */
  settled(within = this.out) { return this.within(this.x, this.z, within).every((p) => this.built.has(p.name) || this.far(p) >= within || !this.wanted(p)); }
  /** The same for another place than the viewer's. */
  settledAt(x: number, z: number, within: number) { return this.within(x, z, within).every((p) => this.built.has(p.name) || Math.hypot(Math.max(0, Math.abs(p.mx - x) - BLOCK / 2), Math.max(0, Math.abs(p.mz - z) - BLOCK / 2)) >= within || !this.wanted(p)); }
  /** Something near keeps failing to come, so the player should know. */
  get stuck() { return [...this.failed].some(([name, f]) => f.times >= 2 && this.far(this.byName.get(name)!) < this.out); }
}
export const nameOf = (p: Place) => `${p.sheet.head.area}_${p.key}`;
