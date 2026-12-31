// Every shape of the world on its way from Three's lists to the heaps of the card: asked for once, packed by a worker, and handed over a few milliseconds a frame.
import * as THREE from 'three';
import { originOf } from '../world/shared';
import { SURFACE_COLOURS } from '../world/surfaces';
import { type Family, HEAD, type List, MINE, type Pack, type Raw } from './cluster';
import { alone } from './core/alone';
import { Heap, type Spot } from './core/heap';
import { Pool } from './core/pool';
import { Packers } from './packers';

/** Clusters are drawn with as many corners as the fullest of their class has: small ones apart, or a twig would cost as much as a wall. */
export const CLASSES = [16, 40, 80, 128] as const;
/** `spot`: where its corners lie in the heaps; `head`: its first cluster in the table; `split`: how many clusters it has of each class. */
export interface Shape { /** Its room has been given to others: ask `keep` again. */ gone: boolean; family: Family; spot: Spot; words: number; head: number; clusters: number; split: number[]; triangles: number; ball: Pack['ball']; rows: Pack['rows']; mine: Pack['mine'] }
interface Held { shape: Shape | null; /** Its lists as they were last found, and what tells that they are others now. */ lists: { version: number }[]; at: unknown; index: unknown; version: number; start: number; count: number; busy: boolean; gone: boolean }

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const base = (a: Attr) => ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : a as THREE.BufferAttribute);
/** A list of numbers whichever way it lies, and by what to multiply it. */
function list(a: Attr | undefined): List | null {
  if (!a) return null; const i = a as THREE.InterleavedBufferAttribute, { array } = base(a); if (!array.length) return null;
  const k = !a.normalized ? 1 : array instanceof Uint8Array ? 1 / 255 : array instanceof Int8Array ? 1 / 127 : array instanceof Uint16Array ? 1 / 65535 : array instanceof Int16Array ? 1 / 32767 : 1;
  return i.isInterleavedBufferAttribute ? { a: array, step: i.data.stride, from: i.offset, k, n: a.itemSize } : { a: array, step: a.itemSize, from: 0, k, n: a.itemSize };
}
const paint = SURFACE_COLOURS.map((c) => new THREE.Color(c).toArray());
/** Lists are written to again now and then: this changes when they are. */
const listsOf = (g: THREE.BufferGeometry) => [...(g.index ? [g.index] : []), ...(Object.values(g.attributes) as Attr[]).filter((a) => !(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute).map(base)];
const sum = (l: readonly { version: number }[]) => { let v = 0; for (let i = 0; i < l.length; i++) v += l[i].version; return v; };
export const familyOf = (g: THREE.BufferGeometry): Family => { const a = g.attributes; return a.skinIndex ? 'skin' : a.aFoot ? 'twig' : a.aModel ? 'picture' : 'still'; };
/** Will the page let go of these numbers as soon as WebGL has them? */
export const leaving = (g: THREE.BufferGeometry) => [...Object.values(g.attributes) as Attr[], ...(g.index ? [g.index] : [])].some((a) => Object.hasOwn(base(a), 'onUploadCallback'));

/** The shape is on the card: whoever asked to hear of that (`slim` in slim.ts) empties the page's copy. WebGL calls the same when it has taken a list over. */
const landed = (lists: readonly { version: number; onUploadCallback?: () => void }[]) => { if (alone) for (const l of lists) if (Object.hasOwn(l, 'onUploadCallback')) l.onUploadCallback!(); };

/** What packing reads of a shape; null if its numbers are gone already. */
function rawOf(g: THREE.BufferGeometry): Raw | null {
  const at = g.attributes as Record<string, Attr>, family = familyOf(g), lists: Raw['lists'] = {}, position = list(at.position), index = g.index?.array; if (!position || (index && !index.length)) return null; lists.position = position;
  for (const k of ['normal', 'color', 'uv', 'aClass', 'aBed', 'aWall', 'aStyle', 'aSide', ...(at.aSoft ? ['aSoft', 'aBark'] : []), ...(family === 'skin' ? ['skinIndex', 'skinWeight'] : family === 'twig' ? ['aFoot', 'aRows'] : []), ...Object.keys(MINE)]) { if ((at[k] as THREE.InstancedBufferAttribute | undefined)?.isInstancedBufferAttribute) continue; const l = list(at[k]); if (l) lists[k] = l; }
  if (at.aRun) lists.uv = list(at.aRun)!; // metres across and along the water
  if (lists.color?.n === 4) lists.alpha = { ...lists.color, from: lists.color.from + 3, n: 1 };
  return { family, count: at.position.count, lists, index: index ?? null, from: 0, many: 0, paint: lists.aClass && paint };
}

export class Shapes {
  readonly heap: Heap; /** The table of clusters, `HEAD` words each. */ readonly heads: Pool; private crew = new Packers(); private all = new WeakMap<THREE.BufferGeometry, Held>(); private lost = new WeakSet<THREE.BufferGeometry>(); /** Shapes that several games share outlive this one: left on them, these would keep all of it, down to the last frame's scene. */ private offs = new Set<() => void>();
  private asked: { g: THREE.BufferGeometry; h: Held; raw: Raw }[] = []; private made: { g: THREE.BufferGeometry; h: Held; family: Family; pack: Pack | null }[] = []; private packing = 0; private waits: { left: number; ok: () => void }[] = []; private over = false;
  /** How many there are. */ held = 0; /** Shapes of which another part may be asked for once the page has let go of them (trees, when the quality changes): the same numbers, held on to. */ readonly spare = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  constructor(device: GPUDevice, most: number, budget: number, grown: () => void) { this.heap = new Heap(device, most, budget, grown); this.heads = new Pool(device, 'clusters', HEAD, 1 << 14, grown); }
  get bytes() { return this.heap.used; }
  /** Shapes on their way. */
  get waiting() { return this.asked.length + this.packing + this.made.length; }

  /** The shape as it is on the card, or null while it is on its way. `sent`: called while `send()` in slim.ts shows a single triangle of it, so the part to draw is not to be believed yet. */
  keep = (one: THREE.BufferGeometry, sent = false): Shape | null => {
    const g = originOf(one); // relatives with the same numbers share one copy, which goes with the first of them
    let h = this.all.get(g); if (h && (h.at !== g.attributes.position || h.index !== g.index)) { h.lists = listsOf(g); h.at = g.attributes.position; h.index = g.index; } const lists = h?.lists ?? listsOf(g), version = sum(lists); if (h && (h.busy || (h.version === version && (sent || (h.start === g.drawRange.start && h.count === g.drawRange.count))))) return h.shape;
    const raw = rawOf(g) ?? (this.spare.has(g) ? rawOf(this.spare.get(g)!) : null); if (!raw) { if (g.attributes.position?.count && !this.lost.has(g)) { this.lost.add(g); console.error(`a shape came without its numbers (${Object.keys(g.attributes)})`); } return h?.shape ?? null; }
    if (!h) { const n: Held = h = { shape: null, lists, at: g.attributes.position, index: g.index, version, start: 0, count: 0, busy: false, gone: false }, off = () => { g.removeEventListener('dispose', off); this.offs.delete(off); n.gone = true; this.all.delete(g); this.forget(n); }; g.addEventListener('dispose', off); this.offs.add(off); this.all.set(g, h); }
    h.busy = true; this.asked.push({ g, h, raw }); return h.shape;
  };
  /** Is it on the card? */
  has(g: THREE.BufferGeometry) { return !!this.all.get(originOf(g))?.shape; }
  private forget(h: Held) { const s = h.shape; if (!s) return; h.shape = null; s.gone = true; this.held--; if (s.clusters) { this.heap.give(s.spot, s.words); this.heads.give(s.head, s.clusters); } }

  /** Resolves when all that was asked for by now is on the card. */
  settled(): Promise<void> { const left = this.waiting; return left && !this.over ? new Promise((ok) => { this.waits.push({ left, ok }); }) : Promise.resolve(); }
  private done() { if (this.waits.length) this.waits = this.waits.filter((w) => { if (--w.left > 0) return true; w.ok(); return false; }); }

  /** Each frame, `ms` milliseconds: half for sending what the workers made to the card, and the rest for handing them more. */
  work(ms: number) {
    const from = performance.now(); let until = from + ms / 2, k = 0; const { made, asked } = this;
    do { const m = made[k]; if (!m) break; k++; this.settle(m.g, m.h, m.family, m.pack); this.done(); } while (performance.now() < until); made.splice(0, k); this.heads.send();
    until = Math.max(from + ms, performance.now() + 0.2); k = 0;
    do {
      const q = asked[k]; if (!q) break; k++; const { g, h, raw } = q; if (h.gone) { this.done(); continue; }
      const total = raw.index?.length ?? raw.count; h.lists = listsOf(g); h.version = sum(h.lists); h.start = g.drawRange.start; h.count = g.drawRange.count; raw.from = Math.min(h.start, total); raw.many = Math.min(total - raw.from, h.count);
      // Copies travel: other shapes may share a list and still be on their way.
      const give = new Map<ArrayLike<number>, ArrayLike<number>>(), copy = (a: ArrayLike<number>) => { let c = give.get(a); if (!c) give.set(a, c = ArrayBuffer.isView(a) ? (a as Float32Array).slice() : a); return c; };
      for (const l of Object.values(raw.lists)) if (l) l.a = copy(l.a); if (raw.index) raw.index = copy(raw.index); this.packing++;
      void this.crew.ask(raw, [...give.values()].filter((a) => ArrayBuffer.isView(a)).map((a) => (a as Float32Array<ArrayBuffer>).buffer)).then((pack) => { this.packing--; made.push({ g, h, family: raw.family, pack }); });
    } while (performance.now() < until); asked.splice(0, k); this.crew.work();
  }
  private settle(g: THREE.BufferGeometry, h: Held, family: Family, p: Pack | null) {
    h.busy = false; if (h.gone || !p) return; this.forget(h); const { clusters: n, words } = p, from = n * HEAD, size = words.length - from, split = CLASSES.map(() => 0), s: Shape = { gone: false, family, spot: { heap: 0, at: 0 }, words: size, head: 0, clusters: n, split, triangles: p.triangles, ball: p.ball, rows: p.rows, mine: p.mine };
    if (n) {
      const spot = this.heap.take(size); if (!spot) return; const { at } = s.spot = spot; this.heap.write(spot, words, from, size); const head = s.head = this.heads.take(n), o = head * HEAD, { whole } = this.heads; whole.set(words.subarray(0, from), o);
      // Addresses so far count from the shape.
      for (let i = 0; i < n; i++) { const c = o + i * HEAD, of = CLASSES.findIndex((m) => (whole[c + 10] & 255) <= m); whole[c + 8] += at - from; whole[c + 9] += at - from; whole[c + 11] = of; split[of]++; } this.heads.changed(head, n);
    } h.shape = s; this.held++; if (h.version !== sum(h.lists)) return; landed(h.lists);
    // Some lists may have been swapped for packed ones since they were handed over: hold on to those that are there now, not to the ones left behind.
    if (h.at === g.attributes.position && h.index === g.index) { const now = listsOf(g); if (now.some((l, i) => l !== h.lists[i])) { landed(now); h.lists = now; h.version = sum(now); } }
  }
  dispose() { this.over = true; for (const off of [...this.offs]) off(); for (const w of this.waits) w.ok(); this.crew.dispose(); this.heap.dispose(); this.heads.dispose(); }
}
