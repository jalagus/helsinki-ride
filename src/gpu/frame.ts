// One frame as a plain list of passes, each with a name, and how long each takes on the card.

const MOST = 48; // passes in a frame

/** Records the passes of a frame and, where the card can tell, their times. */
export class Frames {
  private set?: GPUQuerySet; private resolve?: GPUBuffer; private free: GPUBuffer[] = []; private names: string[] = []; private encoder!: GPUCommandEncoder;
  /** Milliseconds by pass, evened out over some frames. */
  readonly times: Record<string, number> = {};
  constructor(private device: GPUDevice, timed: boolean) {
    if (!timed) return; this.set = device.createQuerySet({ type: 'timestamp', count: MOST * 2 }); this.resolve = device.createBuffer({ label: 'times', size: MOST * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    for (let i = 0; i < 3; i++) this.free.push(device.createBuffer({ size: MOST * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }));
  }
  begin() { this.names.length = 0; this.encoder = this.device.createCommandEncoder({ label: 'frame' }); return this.encoder; }
  private stamps(name: string) { if (!this.set || this.names.length >= MOST) return undefined; const n = this.names.push(name) - 1; return { querySet: this.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 }; }
  draw(name: string, targets: GPURenderPassDescriptor, what: (p: GPURenderPassEncoder) => void) { const p = this.encoder.beginRenderPass({ ...targets, label: name, timestampWrites: this.stamps(name) }); what(p); p.end(); }
  compute(name: string, what: (p: GPUComputePassEncoder) => void) { const p = this.encoder.beginComputePass({ label: name, timestampWrites: this.stamps(name) }); what(p); p.end(); }
  end() {
    const { set, resolve } = this, names = [...this.names], to = names.length ? this.free.pop() : undefined;
    if (set && resolve && to) { this.encoder.resolveQuerySet(set, 0, names.length * 2, resolve, 0); this.encoder.copyBufferToBuffer(resolve, 0, to, 0, names.length * 16); }
    this.device.queue.submit([this.encoder.finish()]);
    if (to) void to.mapAsync(GPUMapMode.READ).then(() => {
      const t = new BigUint64Array(to.getMappedRange()), now: Record<string, number> = {}; names.forEach((n, i) => { now[n] = (now[n] ?? 0) + Number(t[i * 2 + 1] - t[i * 2]) / 1e6; }); to.unmap(); this.free.push(to);
      for (const [n, ms] of Object.entries(now)) if (ms >= 0 && ms < 1e4) this.times[n] = this.times[n] === undefined ? ms : this.times[n] * 0.9 + ms * 0.1;
    }, () => {});
  }
}
