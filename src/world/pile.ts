// Long lists of numbers, packed small as they grow. Plain lists take eight bytes a number and leave old copies behind each time they grow: hundreds of megabytes for the fences or the shore of a map.

export class Pile {
  private now: number[] = []; private packed: Float32Array[] = []; private before = 0;
  get length() { return this.before + this.now.length; }
  /** Where to add. Ask again for each piece: what was added before may have been packed. */
  open() { if (this.now.length > 6000) { this.packed.push(Float32Array.from(this.now)); this.before += this.now.length; this.now = []; } return this.now; }
  /** Everything, in the order it was added. */
  all() { return joined([...this.packed, this.now], new Float32Array(this.length)); }
}

/** Several lists after one another in one that has room for them all. */
export function joined<T extends Float32Array | Int8Array | Uint8Array>(parts: ArrayLike<number>[], out: T): T { let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }

/** The same buffer with room for more, or less: what it had before is given back at once, not whenever the browser next tidies up. Views of the old one become empty. */
export function resized(b: ArrayBuffer, bytes: number): ArrayBuffer {
  const own = b as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer }; if (own.transfer) return own.transfer(bytes);
  const to = new ArrayBuffer(bytes); new Uint8Array(to).set(new Uint8Array(b, 0, Math.min(bytes, b.byteLength))); return to;
}
