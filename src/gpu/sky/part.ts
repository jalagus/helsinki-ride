// The sky among the parts of the renderer: it follows the clock first of all, and is drawn behind the world before glass.
import { Painter } from '../paint/painter';
import type { Go, Part } from '../part';
import { Sky } from './sky';

const skies = new WeakMap<Go, Sky>();
/** The one sky, for whoever reads it: `numbers`, `panorama`, `aurora`, `shine` and `by` stay the same as long as it lives. */
export function skyOf(go: Go): Sky {
  let sky = skies.get(go); if (sky) return sky;
  const clouds = new Painter(go.device, go.pictures).clouds(); let step = clouds.next(); while (!step.done) step = clouds.next(); skies.set(go, sky = new Sky(go.device, step.value, go.lean.sky)); return sky;
}

export function sky(go: Go): Part {
  const s = skyOf(go);
  return { name: 'sky', stage: 'fields', ready: s.ready, run(g) { s.fit(g.lean.sky, (t) => { g.drop(t); }); const [x, y] = g.jitter?.(g.count) ?? [0, 0], [w, h] = g.size; s.update(g.f, [(-2 * x) / w, (2 * y) / h]); }, dispose() { s.dispose(); skies.delete(go); } };
}
/** After the sea and before glass, through which it is seen. */
export function behind(go: Go): Part {
  const s = skyOf(go);
  return { name: 'behind', stage: 'water', ready: s.ready, run(g) { g.frames.draw('behind', { colorAttachments: [{ view: g.view('lit'), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: g.view('depth'), depthReadOnly: true } }, (p) => { s.behind(p); }); } };
}
