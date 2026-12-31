// Reads `ways.bin.gz`: the network of ways and the other long lists of numbers of the world, as tools/map/ways_file.py packs them. Change both together.
import type { Everywhere, SheetHead } from './blocks';
import type { Bridge, Edge } from './data';

const DECK = 16, LANES = 32, NAMED = 64;
type Part = 'nodes' | 'ways' | 'points' | 'lanes' | 'cars' | 'shore' | 'bridges';
interface Head { stamp: string; names: string[]; kinds: string[]; nodes: number; edges: number; drives: number; cars: number; shore: number; parts: Record<Part, [from: number, bytes: number]> }
type P2 = [number, number];

/** One of the files is from before the world was last made. */
export class OtherWorld extends Error {}

/** What is known of the whole world, from its two files. */
export function readEverywhere(json: ArrayBuffer, ways: ArrayBuffer): Everywhere {
  const text = new TextDecoder(), rest = JSON.parse(text.decode(json)) as Omit<Everywhere, 'sheets'> & { sheets: (Omit<SheetHead, 'bridges'> & { bridges: Omit<Bridge, 'o' | 'p' | 'm'>[] })[] }, size = new DataView(ways).getUint32(0, true), h = JSON.parse(text.decode(new Uint8Array(ways, 4, size))) as Head, all = new Uint8Array(ways, 4 + size);
  if (h.stamp !== rest.stamp) throw new OtherWorld('The two files of the world do not belong together');
  let at = 0; const from = (p: Part) => { at = h.parts[p][0]; };
  /** The next number: seven bits at a time, the lowest first; the lowest bit of all is the sign. */
  const next = () => { let b = all[at++]; if (b < 128) return b & 1 ? -(b >> 1) - 1 : b >> 1; let v = b & 127, by = 128; do { b = all[at++]; v += (b & 127) * by; by *= 128; } while (b > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  /** So many places, each told from the one before. In whole centimetres until they are handed out, or errors would add up. */
  let x = 0, z = 0; const places = (n: number): P2[] => { const out: P2[] = []; for (let i = 0; i < n; i++) { x += next(); z += next(); out.push([x / 100, z / 100]); } return out; };
  from('nodes'); const nodes = places(h.nodes);

  const n = h.edges + h.drives, many = new Int32Array(n), list: Edge[] = []; from('ways');
  for (let i = 0, was = 0; i < n; i++) {
    const bits = next(), a = (was += next()), b = a + next(), k = h.kinds[next()], w = next() / 100; many[i] = next(); const e: Edge = { a, b, p: [], k, w };
    if (bits & NAMED) e.n = h.names[next()]; if (bits & DECK) e.d = next(); if (bits & 1) e.o = 1; if (bits & 2) e.c = 1; if (bits & 4) e.t = 1; if (bits & 8) e.x = 1; if (bits & LANES) e.l = [[], [], [], []]; list.push(e);
  }
  from('points'); list.forEach((e, i) => { const [u, v] = nodes[e.a]; x = Math.round(u * 100); z = Math.round(v * 100); e.p = places(many[i]); });
  from('lanes'); for (const { l } of list) if (l) for (const lane of l) { const long = next(); for (let k = 0, v = 0; k < long; k++) lane.push((v += next())); }
  const cars: NonNullable<Everywhere['cars']> = []; from('cars'); x = z = 0; for (let i = 0; i < h.cars; i++) { const [[u, v]] = places(1); cars.push([u, v, next() / 1000, next()]); }
  const shore: P2[][] = []; from('shore'); for (let i = 0; i < h.shore; i++) { const long = next(); x = z = 0; shore.push(places(long)); }
  from('bridges'); const sheets = rest.sheets.map((s): SheetHead => ({ ...s, bridges: s.bridges.map((b): Bridge => {
    x = z = 0; const o = places(next()), ex = x, ez = z, flat = places(next()); let y = 0; const p = flat.map(([u, v]): [number, number, number] => [u, v, (y += next()) / 100]), m: Bridge['m'] = {};
    for (let k = next(); k > 0; k--) { const kind = next(), long = next(); x = ex; z = ez; m[kind] = places(long).flat(); } return { ...b, o, p, m };
  }) }));
  return { ...rest, nodes, edges: list.slice(0, h.edges), drives: list.slice(h.edges), cars, shore, sheets };
}
