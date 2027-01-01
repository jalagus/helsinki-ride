// The world's shapes in large buffers. A draw reads from one of them only, so there may be as many as the budget allows, however little one binding may hold.
/** Words of 32 bits handed out at a time. */
const GRAIN = 64;
/** Words of a heap of 64 MB. */
const LEAST = 2 ** 24;

/** Stretches of a row of `size`, handed out and given back; neighbours that are free again join. */
export class Room {
  private free: [at: number, n: number][]; used = 0;
  constructor(readonly size: number) { this.free = [[0, size]]; }
  take(n: number): number | null {
    // The smallest gap that will do keeps the large ones whole.
    let best = -1; for (let i = 0; i < this.free.length; i++) if (this.free[i][1] >= n && (best < 0 || this.free[i][1] < this.free[best][1])) best = i; if (best < 0) return null;
    const f = this.free[best], at = f[0]; if (f[1] === n) this.free.splice(best, 1); else { f[0] += n; f[1] -= n; } this.used += n; return at;
  }
  give(at: number, n: number) {
    let lo = 0, hi = this.free.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.free[m][0] < at) lo = m + 1; else hi = m; }
    this.used -= n; const before = this.free[lo - 1], after = this.free[lo], joins = before && before[0] + before[1] === at, meets = after && at + n === after[0];
    if (joins && meets) { before[1] += n + after[1]; this.free.splice(lo, 1); } else if (joins) before[1] += n; else if (meets) { after[0] = at; after[1] += n; } else this.free.splice(lo, 0, [at, n]);
  }
  get gaps() { return this.free.length; }
}

/** Where a shape lies: which heap, and the word it begins at. */
export interface Spot { heap: number; at: number }

export class Heap {
  readonly buffers: (GPUBuffer | null)[] = []; private rooms: (Room | null)[] = []; private words: number; private most: number; private full = false; /** Bytes in use. */ used = 0;
  /** `most`: bytes of one heap. `budget`: what all of them should not go beyond. Blocks are let go of before that; what comes all the same still finds room in one more heap, for a hole in the world is worse. */
  constructor(private device: GPUDevice, most: number, public budget: number, private grown: () => void) { this.words = this.most = Math.floor(most / 4 / GRAIN) * GRAIN; }
  /** Bytes of the first two heaps, and the most of those after them: small ones leave less of the last one empty, but every one more takes draws of its own. */
  set page(bytes: number) { this.words = Math.min(this.most, Math.floor(bytes / 4 / GRAIN) * GRAIN); }
  static size(words: number) { return Math.ceil(words / GRAIN) * GRAIN; }
  take(words: number): Spot | null {
    const n = Heap.size(words); if (n > this.most) { console.error(`A shape of ${(n * 4) / 1e6} MB is larger than a heap.`); return null; }
    const spot = (heap: number): Spot | null => { const at = this.rooms[heap]?.take(n) ?? null; if (at === null) return null; this.used += n * 4; return { heap, at }; };
    for (let i = 0; i < this.rooms.length; i++) { const s = spot(i); if (s) return s; }
    // What does not fit any more is often a few MB, and a whole page of 256 MB for it lay almost empty: from the third on a heap is an eighth of what there is, but no less than 64 MB, since each takes draws of its own. Where pages are of 128 MB or less they stay: smaller ones gained nothing there.
    const size = Math.max(n, this.held < this.words * 8 || this.words <= LEAST * 2 ? this.words : Math.min(this.words, Math.max(LEAST, Heap.size(this.held / 32)))), most = (Math.ceil((this.budget * 1.25) / (size * 4)) + 1) * size * 4, { held } = this; if (held >= most) { if (!this.full) { this.full = true; console.error(`The memory for shapes is full (${Math.round(held / 1e6)} MB): some things will be missing.`); } return null; }
    let i = this.rooms.indexOf(null); if (i < 0) i = this.rooms.length; this.buffers[i] = this.device.createBuffer({ label: `heap ${i}`, size: size * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.rooms[i] = new Room(size); this.grown(); return spot(i);
  }
  /** A heap that is empty goes back to the card, but for one kept for what comes next. */
  give({ heap, at }: Spot, words: number) {
    const n = Heap.size(words), r = this.rooms[heap]!; r.give(at, n); this.used -= n * 4; this.full = false; if (r.used || !this.rooms.some((q, i) => q && i !== heap && q.used < q.size * 0.9)) return; this.buffers[heap]!.destroy(); this.buffers[heap] = null; this.rooms[heap] = null; this.grown();
  }
  /** Put `n` of the words, from the one at `from`, to their place. */
  write({ heap, at }: Spot, words: Uint32Array<ArrayBuffer>, from: number, n: number) { this.device.queue.writeBuffer(this.buffers[heap]!, at * 4, words, from, n); }
  /** Bytes the card has given for them. */
  get held() { return this.rooms.reduce((sum, r) => sum + (r ? r.size * 4 : 0), 0); }
  dispose() { for (const b of this.buffers) b?.destroy(); }
}
