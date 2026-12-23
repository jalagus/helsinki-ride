// Minimal protobuf wire-format decoder. It's enough for the small messages
// Zwift controllers send, so we don't need a protobuf runtime.

export type PbValue = number | Uint8Array;
export type PbFields = Map<number, PbValue[]>;

export function decodeProtobuf(bytes: Uint8Array): PbFields {
  const fields: PbFields = new Map();
  let i = 0;
  const varint = (): number => {
    let result = 0;
    let shift = 0;
    while (i < bytes.length) {
      const b = bytes[i++];
      // Avoid 32-bit overflow of bitwise ops for large values.
      result += (b & 0x7f) * 2 ** shift;
      if ((b & 0x80) === 0) return result;
      shift += 7;
    }
    throw new Error('truncated varint');
  };
  while (i < bytes.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const wire = key & 7;
    let value: PbValue;
    if (wire === 0) value = varint();
    else if (wire === 2) {
      const len = varint();
      value = bytes.subarray(i, i + len);
      i += len;
    } else if (wire === 5) { i += 4; continue; }
    else if (wire === 1) { i += 8; continue; }
    else throw new Error(`unsupported wire type ${wire}`);
    const list = fields.get(field) ?? [];
    list.push(value);
    fields.set(field, list);
  }
  return fields;
}

export const zigzag = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

export function firstInt(fields: PbFields, field: number): number | undefined {
  const v = fields.get(field)?.[0];
  return typeof v === 'number' ? v : undefined;
}
