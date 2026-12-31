// The light pass.
import { program } from '../core/shader';
import { lightsOf } from '../lights';
import { LIT, matterTargets } from '../matter';
import type { Go, Part } from '../part';

const C = () => GPUShaderStage.COMPUTE;

/** Everything drawn into the matter pictures becomes light in one go. */
export function light(go: Go): Part {
  const { device } = go, read = (binding: number, sampleType: GPUTextureSampleType): GPUBindGroupLayoutEntry => ({ binding, visibility: C(), texture: { sampleType } }), own = device.createBindGroupLayout({ label: 'light', entries: [read(0, 'float'), read(1, 'float'), read(2, 'uint'), read(3, 'uint'), read(4, 'uint'), read(5, 'depth'), { binding: 6, visibility: C(), storageTexture: { format: LIT } }] }), lights = lightsOf(go); let pipe: GPUComputePipeline;
  // The numbers alone: the light's own pictures are all 16 a machine must have, and `go.frameLayout` brings the table of twigs as well.
  const numbers = device.createBindGroupLayout({ label: 'numbers', entries: [{ binding: 0, visibility: C(), buffer: {} }] });
  return {
    name: 'light', stage: 'light', makes: { lit: { format: LIT, size: 'drawn', by: 'both' } },
    ready: device.createComputePipelineAsync({ label: 'light', layout: device.createPipelineLayout({ bindGroupLayouts: [numbers, own, null, lights.layout] }), compute: { module: program(device, 'passes/light.wgsl'), entryPoint: 'light' } }).then((p) => { pipe = p; }),
    run(g) {
      // The view from below the water too, where there is one.
      for (const low of g.mirror ? [true, false] : [false]) g.frames.compute(low ? 'mirror light' : 'light', (p) => {
        const names = matterTargets(g.card.glow).slice(0, 5).map(([n]) => (low ? `mirror ${n}` : n)), { width: w, height: h } = g.texture(names[0]); p.setPipeline(pipe); p.setBindGroup(0, g.group(numbers, [low ? g.mirror! : g.numbers]));
        p.setBindGroup(1, g.group(own, [...names.map((n) => g.view(n)), g.view(low ? 'mirrorDepth' : 'depth'), g.view(low ? 'mirror' : 'lit')])); p.setBindGroup(3, lights.group(), [0]); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      });
    },
  };
}
