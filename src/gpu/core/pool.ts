/** Equal pieces of one buffer that grows, with a copy here from which changed stretches are sent. */
export class Pool {
  data: Float32Array<ArrayBuffer>; whole: Uint32Array<ArrayBuffer>; buffer: GPUBuffer; private free = new Map<number, number[]>(); private top = 0; private dirty: [at: number, n: number][] = [];
  constructor(private device: GPUDevice, private label: string, readonly step: number, room: number, private grown: () => void) { this.data = new Float32Array(room * step); this.whole = new Uint32Array(this.data.buffer); this.buffer = this.make(); }
  private make() { return this.device.createBuffer({ label: this.label, size: this.data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); }
  static room(n: number) { return 1 << (32 - Math.clz32(Math.max(1, n) - 1)); }
  /** The first of `n` pieces in a row. */
  take(n: number): number {
    const size = Pool.room(n), old = this.free.get(size)?.pop(); if (old !== undefined) return old; const at = this.top; this.top += size;
    if (this.top * this.step > this.data.length) { const more = new Float32Array(Math.max(this.data.length + Math.min(this.data.length, 2 ** 22) /* at most 16 MB at a time */, this.top * this.step)); more.set(this.data); this.data = more; this.whole = new Uint32Array(more.buffer); this.buffer.destroy(); this.buffer = this.make(); this.dirty = [[0, at]]; this.grown(); }
    return at;
  }
  give(at: number, n: number) { const size = Pool.room(n); let l = this.free.get(size); if (!l) this.free.set(size, l = []); l.push(at); }
  changed(at: number, n: number) { this.dirty.push([at, n]); }
  /** Changes that lie close together go as one. */
  send() {
    const { dirty, step } = this; if (!dirty.length) return; dirty.sort((a, b) => a[0] - b[0]); let [from, n] = dirty[0], to = from + n; const near = 4096 / step, go = () => this.device.queue.writeBuffer(this.buffer, from * step * 4, this.data, from * step, (to - from) * step);
    for (let i = 1; i < dirty.length; i++) { [, n] = dirty[i]; const at = dirty[i][0]; if (at > to + near) { go(); from = at; to = at + n; } else to = Math.max(to, at + n); } go(); dirty.length = 0;
  }
  dispose() { this.buffer.destroy(); }
}
