// One frame as a plain list of passes, each with a name, and what each costs on the card.

const MOST = 96; // passes in a frame: some 50, and 22 more when both maps of the ground are drawn
/** Frames that may be measured at once: each keeps its stamps until they are read. */
const SETS = 4;

/** What the passes of a frame cost, in milliseconds. The card works on several at a time, and the stamps of a pass span its waiting for others: added up they came to four or five times the length of the frame.
 *  So each is given only what it adds after the end of all that ended before it, and `card` is their sum: the time in which the card was busy with the frame. A pass that draws nothing may get no stamps, and what an earlier frame left there is no time of its own. */
export function shares(names: readonly string[], t: ArrayLike<bigint>, /** The last stamp of the frame that used this set before. */ after = 0n): { times: Record<string, number>; last: bigint } {
  const l = names.map((name, i) => ({ name, from: t[i * 2], to: t[i * 2 + 1] })).filter((p) => p.from > after && p.to >= p.from).sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  const times: Record<string, number> = { card: 0 }; let last = after;
  for (const p of l) { const from = p.from > last ? p.from : last, ms = Number(p.to - from) / 1e6; times[p.name] = (times[p.name] ?? 0) + ms; times.card += ms; last = p.to; }
  return { times, last };
}

interface Clock { set: GPUQuerySet; resolve: GPUBuffer; read: GPUBuffer; last: bigint }
/** After these passes what there is so far goes to the card, and the frame goes on in an order of its own. It costs nothing, and a card that stands still ("The card hangs" in docs/webgpu.md) then names a part and not a whole frame. */
const PARTS = /^(choose|lists|ring \d|mirror|matter|mirror of the water)$/;
/** Records the passes of a frame and, where the card can tell, their times. */
export class Frames {
  private free: Clock[] = []; private clock: Clock | undefined; private names: string[] = []; /** What is being written just now: another one after each of `PARTS`. */ encoder!: GPUCommandEncoder;
  /** Milliseconds by pass (`shares`), evened out over the frames in which it ran: a pass that runs now and then keeps its last number. */
  readonly times: Record<string, number> = {};
  constructor(private device: GPUDevice, timed: boolean) {
    if (timed) for (let i = 0; i < SETS; i++) this.free.push({ set: device.createQuerySet({ type: 'timestamp', count: MOST * 2 }), resolve: device.createBuffer({ label: 'times', size: MOST * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), read: device.createBuffer({ label: 'times to read', size: MOST * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), last: 0n });
  }
  begin() { this.names = []; this.clock = this.free.pop(); this.encoder = this.device.createCommandEncoder({ label: 'frame' }); return this.encoder; }
  private stamps(name: string) { if (!this.clock || this.names.length >= MOST) return undefined; const n = this.names.push(name) - 1; return { querySet: this.clock.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 }; }
  draw(name: string, targets: GPURenderPassDescriptor, what: (p: GPURenderPassEncoder) => void) { const p = this.encoder.beginRenderPass({ ...targets, label: name, timestampWrites: this.stamps(name) }); what(p); p.end(); this.part(name); }
  private part(name: string) { if (!PARTS.test(name)) return; this.device.queue.submit([this.encoder.finish()]); this.encoder = this.device.createCommandEncoder({ label: `after ${name}` }); }
  /** All of one picture into another of its kind, after whatever this frame has drawn so far. */
  copy(from: GPUTexture, to: GPUTexture, size: GPUExtent3D) { this.encoder.copyTextureToTexture({ texture: from }, { texture: to }, size); }
  /** What was drawn into a square picture of four bytes a point, as plain numbers for shaders that have no room for one more picture. `side` is a multiple of 64. */
  keep(from: GPUTexture, buffer: GPUBuffer, offset: number, side: number) { this.encoder.copyTextureToBuffer({ texture: from }, { buffer, offset, bytesPerRow: side * 4 }, [side, side]); }
  compute(name: string, what: (p: GPUComputePassEncoder) => void) { const p = this.encoder.beginComputePass({ label: name, timestampWrites: this.stamps(name) }); what(p); p.end(); this.part(name); }
  end() {
    const { clock: c, names } = this, size = names.length * 16; if (c && size) { this.encoder.resolveQuerySet(c.set, 0, names.length * 2, c.resolve, 0); this.encoder.copyBufferToBuffer(c.resolve, 0, c.read, 0, size); }
    this.device.queue.submit([this.encoder.finish()]); if (!c) return; if (!size) { this.free.push(c); return; }
    void c.read.mapAsync(GPUMapMode.READ).then(() => {
      const s = shares(names, new BigUint64Array(c.read.getMappedRange()), c.last); c.read.unmap(); c.last = s.last; this.free.push(c);
      for (const [n, ms] of Object.entries(s.times)) this.times[n] = this.times[n] === undefined ? ms : this.times[n] * 0.9 + ms * 0.1;
    }, () => {}); // the card is gone
  }
}
