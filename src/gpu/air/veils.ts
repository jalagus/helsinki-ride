// Wires, bars and woven wire too thin for the picture itself, laid over it with their true transparency once sea, sky and haze are in it: `Post.veils` in src/world/post.ts.
import type { Part } from '../part';

export const veils = (): Part => ({
  name: 'veils', stage: 'blend',
  // The haze keeps how far away each point is where others keep their opacity: what is laid over it leaves that alone.
  run(g) { if (g.thin(null)) g.frames.draw('veils', { colorAttachments: [{ view: g.view('hazed'), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: g.view('depth'), depthReadOnly: true } }, (p) => { g.thin(p); }); },
});
