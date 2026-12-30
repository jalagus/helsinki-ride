// Makes the ground of blocks, one after another as it is asked; see groundCrew.ts.
import * as THREE from 'three';
import { Blocks, type Place } from './blocks';
import { groundOf, type Made, type Wanted } from './groundCrew';
import { pack } from './packed';
import { loadSketch } from './sketch';
import { loadBlock, loadWorld } from './worldFiles';

const page = self as unknown as { onmessage: ((e: MessageEvent<Wanted>) => void) | null; postMessage(m: Made, move: Transferable[]): void }, plain = new THREE.MeshBasicMaterial();
const KEPT = 40, last: Place[] = []; // blocks whose numbers stay, as the next one asked for is mostly next door
const all = Promise.all([loadWorld(), loadSketch()]).then(([head, sketch]) => ({ blocks: new Blocks(head, sketch), stamp: head.stamp }));
const named = (p: Place) => `${p.sheet.head.area}_${p.key}`, coming = new Map<string, Promise<void>>();

const busy = new Map<string, number>(), hold = (l: Place[], by: 1 | -1) => { for (const q of l) busy.set(named(q), (busy.get(named(q)) ?? 0) + by); };
async function make({ n, area, key }: Wanted) {
  const { blocks, stamp } = await all, sheet = blocks.sheets.find((s) => s.head.area === area)!, [x, z] = key.split('_').map(Number), p: Place = { sheet, x, z, key }, needs = blocks.needs(p); hold(needs, 1);
  try {
  for (let again = true; again;) {
    await Promise.all(needs.filter((q) => !blocks.isHere(q)).map((q) => { let c = coming.get(named(q)); if (!c) coming.set(named(q), c = loadBlock(q, stamp).then((d) => { blocks.add(q, d); last.push(q); }).finally(() => coming.delete(named(q)))); return c; }));
    again = !blocks.ready(p);
  }
  const meshes = groundOf(blocks, p, plain).map(pack); page.postMessage({ n, meshes }, [...new Set(meshes.flatMap((q) => [...q.at.map((a) => a[1].buffer as ArrayBuffer), ...(q.index ? [q.index.buffer as ArrayBuffer] : [])]))]);
  } finally { hold(needs, -1); }
  // Others that are on their way may still need theirs.
  for (let k = 0; last.length > KEPT && k < last.length;) if (busy.get(named(last[k]))) k++; else blocks.remove(last.splice(k, 1)[0]);
}
page.onmessage = ({ data }) => { make(data).catch((e: unknown) => page.postMessage({ n: data.n, why: String(e) }, [])); };
