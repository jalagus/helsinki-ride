// Byte helpers shared by the BLE protocol modules.

export function toHex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

/** Expand a 16-bit SIG UUID to the full lowercase 128-bit form. */
export function fullUuid(uuid: string): string {
  const u = uuid.toLowerCase();
  if (u.length === 4) return `0000${u}-0000-1000-8000-00805f9b34fb`;
  if (u.length === 8) return `${u}-0000-1000-8000-00805f9b34fb`;
  return u;
}

export function sameUuid(a: string, b: string): boolean {
  return fullUuid(a) === fullUuid(b);
}

/** Little-endian sequential reader. */
export class Reader {
  private view: DataView;
  offset = 0;
  constructor(public bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get remaining() {
    return this.bytes.length - this.offset;
  }
  u8() { const v = this.view.getUint8(this.offset); this.offset += 1; return v; }
  u16() { const v = this.view.getUint16(this.offset, true); this.offset += 2; return v; }
  s16() { const v = this.view.getInt16(this.offset, true); this.offset += 2; return v; }
  u24() { const v = this.u16(); return v | (this.u8() << 16); }
  u32() { const v = this.view.getUint32(this.offset, true); this.offset += 4; return v; }
  skip(n: number) { this.offset += n; }
}
