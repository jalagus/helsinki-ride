// Cuts a shape into clusters of up to 128 triangles and packs its corners. Knows only lists of numbers: it runs in a worker (`pack.worker.ts`), and tests run it as it is.

/** How the corners of a shape find their place: `still` as they are, `skin` by bones, `twig` by a table of places in the tree, `picture` a tree's picture that turns to the viewer. */
export const FAMILIES = ['still', 'skin', 'twig', 'picture'] as const;
export type Family = typeof FAMILIES[number];
/** The most triangles and corners of a cluster: a corner's number in it takes a byte. */
export const TRIANGLES = 128, CORNERS = 256;
/** Words of 32 bits that say what a cluster is, as `clusterOf` in lib/heap.wgsl reads them: where its corners count from (3) and the step of their grid; middle (3) and radius; where its corners and its triangles begin, counted from the shape; triangles + 256 × words a corner + 65536 × what a corner has; none. */
export const HEAD = 12;
/** What a corner has besides place, direction and colour (3 words): `uv` as shares of 1 or, if some lie outside, as half floats; then `aWall` and `aStyle` of a facade (6 words), or `aBed` and the class of ground (1); then
 * for trees what it is made of, how far along and how thick the wood is (3: way round as a share of 1, `BARK`, trunk, leaf; metres; radius), or for reeds how far it lies beside its stem (1); a finer direction for what is smooth and seen close by: people, varnish (1); then what its family needs, and last the lists of `MINE`. */
export const HAS = { uv: 1, half: 2, wall: 4, bed: 8, bark: 16, side: 32, fine: 64 } as const;
const BESIDE: Record<Family, number> = { still: 0, skin: 2, twig: 6, picture: 0 };
/** Lists that only their own kind reads, in the order in which a corner has them. How they are kept: `whole` 32 bits each, `half` 16, `byte` as aStuff needs it: two shares of 1 and a small number. `alpha` is the fourth number of a colour. */
export const MINE = { aPart: 'whole', aMoved: 'whole', aLook: 'whole', aHub: 'whole', aPlain: 'whole', aMark: 'whole', aDoor: 'whole', aStuff: 'byte', aThin: 'half', aHome: 'whole', aMore: 'whole', aAt: 'whole', aEdge: 'whole', aRut: 'whole', aGlow: 'whole', aPower: 'whole', aYard: 'half', aKin: 'half', aRow: 'half', aHouse: 'half', aHung: 'half', alpha: 'half' } as const;

/** One list: numbers, how many lie between two corners, where the first is, and by what to multiply them. */
export interface List { a: ArrayLike<number>; step: number; from: number; k: number; /** How many of them belong to a corner; `step`, if left out. */ n?: number }
export interface Raw { family: Family; count: number; lists: Partial<Record<string, List>>; index: ArrayLike<number> | null; /** The part of the index, or of the corners, that is drawn. */ from: number; many: number; /** Colours of the classes of ground, linear. */ paint?: readonly (readonly number[])[] }
export interface Pack { words: Uint32Array<ArrayBuffer>; clusters: number; triangles: number; /** Triangles of the fullest cluster. */ most: number; /** Of a twig: where its places begin in the table and how many there are; none if its corners do not agree. */ rows: [number, number]; /** At which word of a corner each list of `MINE` begins. */ mine: Partial<Record<string, number>>; /** Middle and radius of it all. */ ball: [number, number, number, number] }

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const bits = (v: number) => { f32[0] = v; return u32[0]; };
/** As a half float. */
export function half(v: number): number {
  const b = bits(v), s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112, m = b & 0x7fffff; if (e >= 31) return s | 0x7bff; if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) + 0x1000) >> 13; return s | Math.min(0x7bff, ((e << 10) | (m >> 13)) + ((m >> 12) & 1));
}
/** A direction folded onto a square, 8 bits each way, or 16 with `to` 32767. */
function folded(x: number, y: number, z: number, to = 127): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l; if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; }
  const mask = to * 2 + 1; return ((Math.round(u * to) & mask) | ((Math.round(v * to) & mask) << (to > 127 ? 16 : 8))) >>> 0;
}
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v)) * 255)));

export function pack(r: Raw): Pack {
  const { family, lists } = r, get = (l: List, i: number, j: number) => l.a[l.from + i * l.step + j] * l.k, at = lists.position!, normal = lists.normal, colour = lists.color, kind = lists.aClass, bark = lists.aBark, uv = lists.uv;
  // What each corner is but for its place, once: equal corners become one.
  const wall = lists.aWall, style = lists.aStyle, bed = lists.aBed, soft = lists.aSoft, side = lists.aSide, n = r.count, wood = family === 'still' && !!bark && !!soft, has = (uv ? HAS.uv : 0) | (wall && style ? HAS.wall : 0) | (kind ? HAS.bed : 0) | (wood ? HAS.bark : 0) | (side ? HAS.side : 0) | (normal && (family === 'skin' || lists.aPlain || lists.aDoor) ? HAS.fine : 0); let wide = 0; if (uv) for (let i = 0; i < n && !wide; i++) if (!(get(uv, i, 0) >= 0 && get(uv, i, 0) <= 1 && get(uv, i, 1) >= 0 && get(uv, i, 1) <= 1)) wide = HAS.half;
  let rest = 1 + (uv ? 1 : 0) + (has & HAS.wall ? 6 : 0) + (kind ? 1 : 0) + (wood ? 3 : 0) + (side ? 1 : 0) + (has & HAS.fine ? 1 : 0) + BESIDE[family]; const mine: Pack['mine'] = {}, more = Object.entries(MINE).flatMap(([k, how]) => { const l = lists[k], many = l && (l.n ?? l.step); return l && many ? [{ l, many, how, k, words: how === 'whole' ? many : how === 'half' ? Math.ceil(many / 2) : 1 }] : []; });
  for (const m of more) { mine[m.k] = rest + 2; rest += m.words; } const own = rest + 1, stride = 2 + rest, corner = new Uint32Array(n * own);
  for (let i = 0; i < n; i++) {
    let o = i * own; corner[o++] = normal ? folded(get(normal, i, 0), get(normal, i, 1), get(normal, i, 2)) : 127 << 8;
    const c = kind && r.paint ? r.paint[Math.round(get(kind, i, 0))] ?? r.paint[1] : colour ? [get(colour, i, 0), get(colour, i, 1), get(colour, i, 2)] : [1, 1, 1];
    // The last byte marks what brings its own colour, whatever the tint of the tree it belongs to: bark.
    const plain = !!bark && family === 'twig' && get(bark, i, 0) > 0.5; corner[o++] = (byte(c[0]) | (byte(c[1]) << 8) | (byte(c[2]) << 16) | (plain ? 0xff000000 : 0)) >>> 0;
    if (uv) corner[o++] = (wide ? half(get(uv, i, 0)) | (half(get(uv, i, 1)) << 16) : Math.round(get(uv, i, 0) * 65535) | (Math.round(get(uv, i, 1) * 65535) << 16)) >>> 0;
    if (wall && style) { for (let j = 0; j < 4; j++) corner[o++] = bits(get(wall, i, j)); corner[o++] = (Math.round(get(style, i, 0)) | (Math.round(get(style, i, 1)) << 16)) >>> 0; corner[o++] = bits(get(style, i, 2)); }
    if (kind) { let w = Math.round(get(kind, i, 0)) << 24; if (bed) for (let j = 0; j < 3; j++) w |= Math.max(0, Math.min(255, Math.round(get(bed, i, j) * 255))) << (8 * j); corner[o++] = w >>> 0; }
    if (wood) { const thick = get(bark, i, 3); corner[o++] = Math.round(Math.max(0, Math.min(1, get(bark, i, 0))) * 65535) | (Math.round(get(bark, i, 2)) << 16) | (thick < 0 ? 1 << 19 : 0) | (get(soft, i, 0) > 0.5 ? 1 << 20 : 0); corner[o++] = bits(get(bark, i, 1)); corner[o++] = bits(Math.abs(thick)); }
    if (side) corner[o++] = (half(get(side, i, 0)) | (half(get(side, i, 1)) << 16)) >>> 0;
    if (has & HAS.fine) corner[o++] = folded(get(normal!, i, 0), get(normal!, i, 1), get(normal!, i, 2), 32767);
    if (family === 'skin') {
      const s = lists.skinIndex!, w = lists.skinWeight!; let left = 255, a = 0, b = 0; for (let j = 3; j >= 0; j--) { const v = j ? Math.min(left, Math.round(get(w, i, j) * 255)) : left; left -= v; a |= get(s, i, j) << (8 * j); b |= v << (8 * j); } corner[o++] = a >>> 0; corner[o++] = b >>> 0;
    } else if (family === 'twig') { for (let j = 0; j < 4; j++) corner[o++] = bits(get(lists.aFoot!, i, j)); for (let j = 0; j < 2; j++) corner[o++] = bits(get(lists.aRows!, i, j)); }
    for (const { l, many, how } of more) {
      if (how === 'whole') for (let j = 0; j < many; j++) corner[o++] = bits(get(l, i, j)); else if (how === 'half') for (let j = 0; j < many; j += 2) corner[o++] = (half(get(l, i, j)) | (j + 1 < many ? half(get(l, i, j + 1)) << 16 : 0)) >>> 0;
      else { const share = (j: number) => Math.round(Math.max(0, Math.min(1, get(l, i, j))) * 255); corner[o++] = share(0) | (share(1) << 8) | (Math.round(get(l, i, 2)) << 16); }
    }
  }
  const tris = Math.floor(r.many / 3), id = new Uint32Array(tris * 3), same = weld(n, at, corner, own); for (let i = 0; i < id.length; i++) id[i] = same[r.index ? r.index[r.from + i] : r.from + i];

  // Triangles that lie close together go into one cluster: they are taken along a curve that fills space.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const i of id) for (let j = 0; j < 3; j++) { const v = get(at, i, j); if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; }
  const order = new Uint32Array(tris); let real = 0; for (let t = 0; t < tris; t++) if (id[t * 3] !== id[t * 3 + 1] && id[t * 3 + 1] !== id[t * 3 + 2] && id[t * 3] !== id[t * 3 + 2]) order[real++] = t;
  if (real > TRIANGLES) {
    const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, key = new Uint32Array(tris); for (let k = 0; k < real; k++) { const t = order[k]; let v = 0; for (let j = 0; j < 3; j++) v |= spread(Math.min(1023, Math.floor((((get(at, id[t * 3], j) + get(at, id[t * 3 + 1], j) + get(at, id[t * 3 + 2], j)) / 3 - lo[j]) / span) * 1023))) << j; key[t] = v; }
    order.subarray(0, real).sort((a, b) => key[a] - key[b] || a - b);
  }
  const clusters: { tris: number[]; corners: number[] }[] = [], place = new Int32Array(n).fill(-1); let now: { tris: number[]; corners: number[] } | null = null;
  for (let k = 0; k < real; k++) {
    const t = order[k]; let fresh = 0; for (let j = 0; j < 3; j++) if (place[id[t * 3 + j]] < 0) fresh++;
    if (!now || now.tris.length >= TRIANGLES * 3 || now.corners.length + fresh > CORNERS) { if (now) for (const c of now.corners) place[c] = -1; clusters.push(now = { tris: [], corners: [] }); }
    for (let j = 0; j < 3; j++) { const i = id[t * 3 + j]; if (place[i] < 0) { place[i] = now.corners.length; now.corners.push(i); } now.tris.push(place[i]); }
  }

  // One grid for the whole shape, so that clusters meet without a gap: as fine as its largest cluster allows, and a millimetre for what is as large as a block, whose neighbours have to fit.
  const boxes = clusters.map(({ corners }) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const i of corners) for (let j = 0; j < 3; j++) { const v = get(at, i, j); b[j] = Math.min(b[j], v); b[j + 3] = Math.max(b[j + 3], v); } return b; });
  const extent = boxes.reduce((m, b) => Math.max(m, b[3] - b[0], b[4] - b[1], b[5] - b[2]), 0), size = real ? Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0, step = 2 ** Math.max(size > 50 ? -10 : -40, Math.ceil(Math.log2(Math.max(extent, 1e-6) / 65533)));
  const words = new Uint32Array(clusters.reduce((s, c) => s + HEAD + c.corners.length * stride + Math.ceil(c.tris.length / 4), 0)); let o = clusters.length * HEAD, most = 0;
  clusters.forEach((c, k) => {
    const b = boxes[k], from = [0, 1, 2].map((j) => Math.floor(b[j] / step) * step), mid = [0, 1, 2].map((j) => (b[j] + b[j + 3]) / 2); let far = 0; for (const i of c.corners) far = Math.max(far, Math.hypot(get(at, i, 0) - mid[0], get(at, i, 1) - mid[1], get(at, i, 2) - mid[2]));
    const h = k * HEAD, many = c.tris.length / 3; most = Math.max(most, many); for (let j = 0; j < 3; j++) { words[h + j] = bits(from[j]); words[h + 4 + j] = bits(mid[j]); } words[h + 3] = bits(step); words[h + 7] = bits(far + step); words[h + 8] = o;
    for (const i of c.corners) {
      const [x, y, z] = [0, 1, 2].map((j) => Math.max(0, Math.min(65535, Math.round((get(at, i, j) - from[j]) / step)))); words[o] = (x | (y << 16)) >>> 0; words[o + 1] = (z | (corner[i * own] << 16)) >>> 0; for (let j = 0; j < rest; j++) words[o + 2 + j] = corner[i * own + 1 + j]; o += stride;
    }
    words[h + 9] = o; words[h + 10] = (many | (stride << 8) | ((has | wide) << 16)) >>> 0; c.tris.forEach((v, i) => { words[o + (i >> 2)] |= v << (8 * (i & 3)); }); o += Math.ceil(c.tris.length / 4);
  });
  const mid = real ? [0, 1, 2].map((j) => (lo[j] + hi[j]) / 2) : [0, 0, 0]; let far = 0; for (const i of id) far = Math.max(far, Math.hypot(get(at, i, 0) - mid[0], get(at, i, 1) - mid[1], get(at, i, 2) - mid[2]));
  const w = family === 'twig' ? lists.aRows! : null, rows: [number, number] = w && n ? [get(w, 0, 0), get(w, 0, 1)] : [0, 0]; if (w) for (let i = 1; i < n; i++) if (get(w, i, 0) !== rows[0] || get(w, i, 1) !== rows[1]) { rows[0] = rows[1] = 0; break; }
  return { words, clusters: clusters.length, triangles: real, most, rows, mine, ball: [mid[0], mid[1], mid[2], far + step] };
}

const spread = (v: number) => { v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; };
/** For each corner the first one equal to it. */
function weld(n: number, at: List, corner: Uint32Array, own: number): Uint32Array {
  const size = 1 << (33 - Math.clz32(Math.max(1, n))), table = new Int32Array(size).fill(-1), out = new Uint32Array(n), place = new Uint32Array(n * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) place[i * 3 + j] = bits(at.a[at.from + i * at.step + j] * at.k + 0); // + 0: no zero below zero
  for (let i = 0; i < n; i++) {
    let h = 2166136261; for (let j = 0; j < 3; j++) h = Math.imul(h ^ place[i * 3 + j], 16777619) ^ (h >>> 13); for (let j = 0; j < own; j++) h = Math.imul(h ^ corner[i * own + j], 16777619) ^ (h >>> 15);
    for (let k = h & (size - 1); ; k = (k + 1) & (size - 1)) {
      const q = table[k]; if (q < 0) { table[k] = out[i] = i; break; } let same = true; for (let j = 0; j < 3 && same; j++) same = place[q * 3 + j] === place[i * 3 + j]; for (let j = 0; j < own && same; j++) same = corner[q * own + j] === corner[i * own + j]; if (same) { out[i] = q; break; }
    }
  } return out;
}
