// Footprints and tyre tracks in the sand round the viewer. What is to be pressed in comes from `Tracks` in src/world/tracks.ts; this does it on the card.
import { MOST, PIXELS, SPAN } from '../../world/tracks';
import { program } from '../core/shader';
import type { Go, Part } from '../part';

/** `map`: r depth in metres, g how fresh; it wraps round every `SPAN` metres. `mid`: the middle of what it shows. */
export interface TracksMap { map: GPUTexture; mid: { x: number; y: number } }
const made = new WeakMap<Go, TracksMap>();
/** A single point where nobody has left any: only sand takes them, and the whole map weighs 67 MB. */
export const tracksOf = (go: Go) => made.get(go)!;

export function tracks(go: Go): Part {
  const { device } = go, FORM = 'rg16float', module = program(device, 'maps/tracks.wgsl'), sheet = (n: number) => device.createTexture({ label: 'tracks', format: FORM, size: [n, n], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }), held: TracksMap = { map: sheet(1), mid: { x: 1e6, y: 1e6 } }, { mid } = held; made.set(go, held);
  const over: GPUBlendComponent = { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, less: GPUBlendComponent = { srcFactor: 'zero', dstFactor: 'one-minus-src-alpha' }, four = (shaderLocation: number): GPUVertexBufferLayout => ({ arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation, offset: 0, format: 'float32x4' }] });
  const pipe = (vs: string, fs: string, color: GPUBlendComponent, buffers: GPUVertexBufferLayout[]) => device.createRenderPipelineAsync({ label: vs, layout: 'auto', vertex: { module, entryPoint: vs, constants: { SPAN }, buffers }, fragment: { module, entryPoint: fs, targets: [{ format: FORM, blend: { color, alpha: less } }] }, primitive: { topology: 'triangle-strip' } });
  let press: GPURenderPipeline, wind: GPURenderPipeline; const ready = Promise.all([pipe('mark', 'pressed', over, [four(0), four(1)]).then((p) => { press = p; }), pipe('stripe', 'blown', less, [four(0)]).then((p) => { wind = p; })]);
  // As much as two pictures' worth: the game may press twice before one is drawn.
  const room = MOST * 2, list = () => ({ data: new Float32Array(room * 4), buffer: device.createBuffer({ label: 'tracks', size: room * 16, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }) }), at = list(), how = list(), gone = { data: new Float32Array(4 * 16), buffer: device.createBuffer({ label: 'wind', size: 256, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }) }; let count = 0, blows = 0, fresh = true;
  go.told.hear({
    press(p) {
      mid.x = p.mid.x; mid.y = p.mid.y; if (p.fresh) { fresh = true; count = blows = 0; }
      const n = Math.min(p.count, room - count); at.data.set(p.at.subarray(0, n * 4), count * 4); how.data.set(p.how.subarray(0, n * 4), count * 4); count += n;
      if (p.wind && blows < 16) gone.data.set([p.wind.from, p.wind.less, 0, 0], blows++ * 4);
    },
  });
  return {
    name: 'tracks', stage: 'fields', ready,
    run(g) {
      const large = held.map.width > 1; if (count ? !large : fresh && large) { g.drop(held.map); held.map = sheet(count ? PIXELS : 1); fresh = true; } if (held.map.width === 1) { fresh = false; blows = 0; return; }
      if (!fresh && !count && !blows) return; const { queue } = device; if (count) { queue.writeBuffer(at.buffer, 0, at.data, 0, count * 4); queue.writeBuffer(how.buffer, 0, how.data, 0, count * 4); } if (blows) queue.writeBuffer(gone.buffer, 0, gone.data, 0, blows * 4);
      go.frames.draw('tracks', { colorAttachments: [{ view: go.view(held.map), loadOp: fresh ? 'clear' : 'load', storeOp: 'store' }] }, (p) => {
        if (count) { p.setPipeline(press); p.setVertexBuffer(0, at.buffer); p.setVertexBuffer(1, how.buffer); p.draw(4, count); }
        if (blows) { p.setPipeline(wind); p.setVertexBuffer(0, gone.buffer); p.draw(4, blows); }
      }); fresh = false; count = blows = 0;
    },
    dispose() { held.map.destroy(); for (const l of [at, how, gone]) l.buffer.destroy(); },
  };
}
