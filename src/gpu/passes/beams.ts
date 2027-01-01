// The light of lamps, added to the lit picture: see beams.wgsl. Its lists are written anew for every picture, so they go to the card as they are, not by way of the heap of shapes.
import type { BufferGeometry, InstancedBufferGeometry } from 'three';
import type { Adapter } from '../adapter';
import { program } from '../core/shader';
import { DEPTH, LIT } from '../matter';
import { headlampsOf } from '../headlamps';
import type { Go, Part } from '../part';
import { POINTS } from '../../world/beams';

/** Which lists each takes, with how many numbers a corner or a halo has in them. */
const TAKES = { cone: [['position', 3], ['uv', 2], ['aPower', 1]], halo: [['aSpot', 4], ['aTint', 3]] } as const;
type Kind = keyof typeof TAKES;

export function beams(go: Go, adapter: Adapter): Part {
  const { device } = go, module = program(device, 'passes/beams.wgsl'), colours = device.createBindGroupLayout({ label: 'beams', entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] }), lamps = headlampsOf(go), layout = device.createPipelineLayout({ bindGroupLayouts: [go.frameLayout, colours] }), held = new Map<string, { b: GPUBuffer; version: number; of: unknown }>(), pipes = {} as Record<Kind, GPURenderPipeline>;
  const make = (kind: Kind) => device.createRenderPipelineAsync({
    label: kind, layout, vertex: { module, entryPoint: kind, buffers: TAKES[kind].map(([, n], i) => ({ arrayStride: n * 4, stepMode: kind === 'halo' ? 'instance' as const : 'vertex' as const, attributes: [{ shaderLocation: i, offset: 0, format: n === 1 ? 'float32' as const : `float32x${n}` as const }] })) },
    fragment: { module, entryPoint: kind === 'cone' ? 'thrown' : 'glow', targets: [{ format: LIT, blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] },
    // Patches of light lie on the road and must not sink into it.
    depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'greater', ...(kind === 'cone' && { depthBias: 2, depthBiasSlopeScale: 2 }) },
  }).then((p) => { pipes[kind] = p; });
  const list = (name: string, a: ArrayBufferView, version: number, of: unknown, usage: number) => {
    let h = held.get(name); if (h && h.b.size < a.byteLength) { h.b.destroy(); h = undefined; } if (!h) held.set(name, h = { b: device.createBuffer({ label: name, size: (a.byteLength + 3) & ~3, usage: usage | GPUBufferUsage.COPY_DST }), version: -1, of: null });
    // Indices of two bytes may end in the middle of a word.
    if (h.version !== version || h.of !== of) { const whole = a.byteLength & 3 ? new Uint8Array((a.byteLength + 3) & ~3) : null; whole?.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); device.queue.writeBuffer(h.b, 0, (whole ?? a) as BufferSource); h.version = version; h.of = of; } return h.b;
  };
  const draw = (p: GPURenderPassEncoder, kind: Kind, g: BufferGeometry) => {
    p.setPipeline(pipes[kind]); TAKES[kind].forEach(([name], i) => { let a = g.attributes[name] as { array: ArrayBufferView; version: number };
      // What shines as a real lamp has so much less of a patch.
      if (name === 'aPower') { const all = a.array as Float32Array; if (power.length !== all.length) power = new Float32Array(all.length); power.set(all); for (let c = 0; c < Math.min(lamps.left.length, all.length / POINTS); c++) if (lamps.left[c] < 1) for (let k = c * POINTS; k < (c + 1) * POINTS; k++) power[k] *= lamps.left[c]; a = { array: power, version: ++turn }; }
      p.setVertexBuffer(i, list(`${kind} ${name}`, a.array, a.version, a.array, GPUBufferUsage.VERTEX)); });
    if (kind === 'halo') { p.draw(6, (g as InstancedBufferGeometry).instanceCount); return; } const index = g.index!, short = index.array.BYTES_PER_ELEMENT === 2; p.setIndexBuffer(list('cone index', index.array, index.version, index, GPUBufferUsage.INDEX), short ? 'uint16' : 'uint32'); p.drawIndexed(Math.min(index.count, g.drawRange.count));
  };
  let power = new Float32Array(0), turn = 0;
  return {
    name: 'beams', stage: 'clear', ready: Promise.all([make('cone'), make('halo')]), dispose() { for (const h of held.values()) h.b.destroy(); },
    run(g) {
      const { cone, halo } = adapter.beams; if (!cone && !halo) return;
      g.frames.draw('beams', { colorAttachments: [{ view: g.view('lit'), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: g.view('depth'), depthReadOnly: true } }, (p) => { p.setBindGroup(0, g.frameGroup); p.setBindGroup(1, g.group(colours, [g.view('colour')])); if (cone) draw(p, 'cone', cone); if (halo) draw(p, 'halo', halo); });
    },
  };
}
