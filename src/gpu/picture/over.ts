// Passes over the whole picture.
import { program } from '../core/shader';
import type { Go } from '../part';

export const FORM: GPUTextureFormat = 'rgba16float';
/** A pass over the whole picture with the program of a file here; what it reads follows from its text. */
export function over(go: Go, file: string, format: GPUTextureFormat, { entry = 'main', constants, blend }: { entry?: string; constants?: Record<string, number>; blend?: GPUBlendState } = {}) {
  const { device } = go, module = program(device, `picture/${file}.wgsl`); let pipe: GPURenderPipeline; const ready = device.createRenderPipelineAsync({ label: `${file} ${entry}`, layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint: entry, constants, targets: [{ format, blend }] } }).then((p) => { pipe = p; });
  return { ready, run(g: Go, name: string, to: GPUTextureView, reads: (GPUBindingResource | GPUBuffer)[], keep = false) { g.frames.draw(name, { colorAttachments: [{ view: to, loadOp: keep ? 'load' : 'clear', storeOp: 'store' }] }, (p) => { p.setPipeline(pipe); p.setBindGroup(0, g.group(pipe.getBindGroupLayout(0), reads)); p.draw(3); }); } };
}
