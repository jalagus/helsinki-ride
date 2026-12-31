// The air among the parts of the renderer: when there is anything to see in it, and what it is told. After `Air` in src/world/air.ts.
import * as THREE from 'three';
import { program } from '../core/shader';
import { lightsOf } from '../lights';
import type { Go, Part } from '../part';
import { noiseOf } from '../passes/paint';

/** Cells across, down and ahead: `SIDE` in cells.wgsl. */
const SIDE = [160, 90, 64] as const;
const made = new WeakMap<Go, { sum: GPUTexture; clear: GPUTexture; on: boolean }>();
function airOf(go: Go) {
  let a = made.get(go); if (a) return a; const block = (label: string, size: number[]) => go.device.createTexture({ label, size, dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
  made.set(go, a = { sum: block('air to here', [...SIDE]), clear: block('clear air', [1, 1, 1]), on: false }); return a;
}
/** For the haze: the light and the shade of the air on the way to each cell; one single cell while the air is clear. */
export const airMap = (go: Go) => { const a = airOf(go); return a.on ? a.sum : a.clear; };

export function air(go: Go): Part {
  const { device } = go, a = airOf(go), lights = lightsOf(go), module = program(device, 'air/air.wgsl'), C = GPUShaderStage.COMPUTE, U = GPUTextureUsage, volume = { viewDimension: '3d' } as const;
  const own = device.createBindGroupLayout({ label: 'air', entries: [{ binding: 0, visibility: C, buffer: {} }, { binding: 1, visibility: C, texture: {} }, { binding: 2, visibility: C, sampler: {} }, { binding: 3, visibility: C, texture: volume }, { binding: 4, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', ...volume } }, { binding: 5, visibility: C, sampler: {} }] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [go.frameLayout, own, null, lights.layout] }), run: Record<string, GPUComputePipeline> = {}, numbers = device.createBuffer({ label: 'air', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const blocks = [0, 1].map((i) => device.createTexture({ label: `air ${i}`, size: [...SIDE], dimension: '3d', format: 'rgba16float', usage: U.TEXTURE_BINDING | U.STORAGE_BINDING })), was = new THREE.Vector3(), ahead = new THREE.Vector3();
  let kept = 0, turn = 0;
  return {
    name: 'air', stage: 'blend', ready: Promise.all(['fill', 'add'].map((entryPoint) => device.createComputePipelineAsync({ label: `air ${entryPoint}`, layout, compute: { module, entryPoint } }).then((p) => { run[entryPoint] = p; }))),
    run(g) {
      const { f } = g, { look, weather } = f; a.on = f.quality !== 'low' && (look.shafts > 0 || look.lamps > 0.001 || weather.mist > 0); if (!a.on) { kept = 0; return; }
      f.camera.getWorldDirection(ahead); if (f.cut || f.relit) kept = 0; turn = (turn + 1) % 1024;
      device.queue.writeBuffer(numbers, 0, new Float32Array([look.shafts, weather.mist, Math.min(0.92, kept / (kept + 1)), turn, ...was.toArray(), look.power > 0 ? 1 : 0])); was.copy(ahead); kept++;
      const group = (from: GPUTexture, to: GPUTexture) => g.group(own, [numbers, g.view(noiseOf(g)), g.round, g.view(from), g.view(to), g.smooth]), [now, past] = blocks;
      g.frames.compute('air', (p) => {
        p.setBindGroup(0, g.frameGroup); p.setBindGroup(3, lights.group(), [0]); p.setPipeline(run.fill); p.setBindGroup(1, group(past, now)); p.dispatchWorkgroups(SIDE[0] / 8, Math.ceil(SIDE[1] / 8), SIDE[2] / 4);
        p.setPipeline(run.add); p.setBindGroup(1, group(now, a.sum)); p.dispatchWorkgroups(SIDE[0] / 8, Math.ceil(SIDE[1] / 8));
      }); blocks.reverse();
    },
    dispose() { for (const t of [...blocks, a.sum, a.clear]) t.destroy(); numbers.destroy(); made.delete(go); },
  };
}
