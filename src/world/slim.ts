// Shapes that never change live on the graphics card. Their second copy in the page's own memory goes as soon as they have been sent there:
// in Lauttasaari that is over a gigabyte. After a lost graphics context the page is loaded again, so nothing has to be sent twice.
import type { Parts } from './parts';
import * as THREE from 'three';
import { resized } from './pile';

const EMPTY = new Uint8Array(0);
/** Small shapes are not worth it. */
const WORTH = 4096;
type Held = { array: THREE.TypedArray };

/**
 * Let go of the numbers of everything that stands in `roots` once the graphics card has them. Call it before the first picture of them.
 * Only for shapes that belong to one game alone, are never written to again, and that nobody reads later: what a shape's outline is needed for is worked out here first.
 */
export function slim(...roots: THREE.Object3D[]) {
  const done = new Set<THREE.BufferGeometry>();
  for (const root of roots) root.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) || o instanceof THREE.SkinnedMesh) return;
    const g = o.geometry as THREE.BufferGeometry; if (done.has(g)) return; done.add(g);
    const all = [...Object.values(g.attributes), ...(g.index ? [g.index] : [])];
    // Whatever is changed from time to time keeps its numbers.
    if (Object.keys(g.morphAttributes).length || all.some((a) => !(a instanceof THREE.BufferAttribute) || a.usage !== THREE.StaticDrawUsage)) return;
    if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingBox) g.computeBoundingBox();
    for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
      if (a instanceof THREE.InstancedBufferAttribute || a.array.byteLength < WORTH) continue;
      const b = packed(name, a); if (b) { b.data.onUpload(drop); g.setAttribute(name, b); } else a.onUpload(drop);
    }
    if (g.index && g.index.array.byteLength >= WORTH) g.index.onUpload(drop);
  });
}

/** Sends shapes that nothing else has a hand on, a few at a time, and gives their memory back at once instead of whenever the browser next tidies up. Call `end` after the last. */
export class Sender {
  private waiting: THREE.Object3D[] = []; private bytes = 0;
  constructor(private renderer: THREE.WebGLRenderer) {}
  add = (o: THREE.Object3D) => { o.traverse((m) => { if (m instanceof THREE.Mesh) for (const a of Object.values((m.geometry as THREE.BufferGeometry).attributes)) this.bytes += a.array.byteLength; }); this.waiting.push(o); if (this.bytes > PART) this.end(); };
  end() {
    const held = this.waiting.flatMap((o) => { const l: [THREE.BufferGeometry, string, THREE.TypedArray][] = []; o.traverse((m) => { if (m instanceof THREE.Mesh) for (const [k, a] of Object.entries((m.geometry as THREE.BufferGeometry).attributes)) l.push([m.geometry, k, a.array]); }); return l; });
    if (this.waiting.length) send(this.renderer, ...this.waiting); this.waiting = []; this.bytes = 0;
    for (const [g, k, was] of held) if (g.attributes[k].array !== was && was.byteLength === was.buffer.byteLength) resized(was.buffer as ArrayBuffer, 0);
  }
}

/** Send shapes to the graphics card now, not with the first picture: a step of the start can then let go of its shapes before the next makes more. */
export function send(renderer: THREE.WebGLRenderer, ...roots: THREE.Object3D[]) {
  slim(...roots);
  const all = new Set<THREE.BufferGeometry>(), scene = new THREE.Scene(), { plain, to } = kept(renderer), was = renderer.getRenderTarget(), ranges: [THREE.BufferGeometry, number, number][] = [];
  for (const root of roots) root.traverse((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh)) all.add(o.geometry); });
  // One triangle of each is enough: a shape goes over whole.
  for (const g of all) { const m = new THREE.Mesh(g, plain); m.frustumCulled = false; scene.add(m); ranges.push([g, g.drawRange.start, g.drawRange.count]); g.setDrawRange(0, 3); }
  renderer.setRenderTarget(to); renderer.render(scene, new THREE.OrthographicCamera()); renderer.setRenderTarget(was);
  for (const [g, start, count] of ranges) g.setDrawRange(start, count);
}
/** One material for all of it: a new one each time would have its shader compiled again each time. */
const senders = new WeakMap<THREE.WebGLRenderer, { plain: THREE.Material; to: THREE.WebGLRenderTarget }>();
const kept = (r: THREE.WebGLRenderer) => { let k = senders.get(r); if (!k) senders.set(r, k = { plain: new THREE.MeshBasicMaterial(), to: new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }) }); return k; };

/** The same in parts: a few megabytes at a time. */
export function* sending(renderer: THREE.WebGLRenderer, ...roots: THREE.Object3D[]): Parts {
  const seen = new Set<THREE.BufferGeometry>(); let batch: THREE.Object3D[] = [], bytes = 0;
  for (const root of roots) { const all: THREE.Object3D[] = []; root.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) all.push(o); });
    for (const o of all) { const g = (o as THREE.Mesh).geometry; if (seen.has(g)) continue; seen.add(g); batch.push(o); bytes += sizeOf(g); if (bytes > PART) { send(renderer, ...batch); batch = []; bytes = 0; yield; } } }
  if (batch.length) send(renderer, ...batch); yield;
}
const PART = 3e6, sizeOf = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, g.index?.array.byteLength ?? 0);

function drop(this: Held) { this.array = EMPTY; }

/**
 * The same numbers in steps of four bytes, or null if they lie so already. Metal takes no others: of single bytes and threes of them the driver makes a second list, four times the size.
 * Directions and colours need no more than 16 bits.
 */
export function packed(name: string, a: THREE.BufferAttribute): THREE.InterleavedBufferAttribute | null {
  const { array: from, itemSize: n, count } = a;
  const into = (to: THREE.TypedArray, k: number, whole: boolean) => { for (let i = 0; i < count; i++) for (let j = 0; j < n; j++) to[i * 4 + j] = k === 1 ? from[i * n + j] : Math.round(from[i * n + j] * k); return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(to, 4), n, 0, whole); };
  if (from.BYTES_PER_ELEMENT === 1 && n % 4) return into(from instanceof Int8Array ? new Int8Array(count * 4) : new Uint8Array(count * 4), 1, a.normalized);
  if (!(from instanceof Float32Array) || n !== 3) return null;
  let low = Infinity, high = -Infinity; for (const v of from) { if (v < low) low = v; if (v > high) high = v; }
  if (name === 'normal' && low >= -1.0001 && high <= 1.0001) return into(new Int16Array(count * 4), 32767, true);
  if (name === 'color' && low >= 0 && high <= 1) return into(new Uint16Array(count * 4), 65535, true);
  return null;
}
