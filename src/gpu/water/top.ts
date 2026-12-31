// Depth of the world with the surface of ponds and the panes of trams in it, for small shadows, thrown light and haze. Without it they are worked out for the bed: the steps of a pool's walls stood on its water as bright squares, and mist lay too thick on it. (three.js writes the depth of what is see-through too.)
import { program } from '../core/shader';
import { DEPTH } from '../matter';
import type { Go, Part } from '../part';

/** The name of the depth to be read for that. Mostly there is neither in view, and nothing is made. */
export const topOf = (g: Go) => (g.ponds(null) ? 'top' : 'depth');

export function top({ device }: Go): Part {
  const module = program(device, 'water/top.wgsl'); let pipe: GPURenderPipeline;
  return {
    name: 'top', stage: 'water', makes: { top: { format: DEPTH, size: 'drawn', by: 'draw' } },
    ready: device.createRenderPipelineAsync({ label: 'top', layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint: 'main', targets: [] }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'always' } }).then((p) => { pipe = p; }),
    run(g) {
      if (g.ponds(null)) g.frames.draw('top', { colorAttachments: [], depthStencilAttachment: { view: g.view('top'), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { p.setPipeline(pipe); p.setBindGroup(0, g.group(pipe.getBindGroupLayout(0), [g.view('depth')])); p.draw(3); g.ponds(p); });
    },
  };
}
