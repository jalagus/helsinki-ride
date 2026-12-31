// From the lit scene to the picture on the screen: small shadows and light thrown back, haze, then lens, glow, exposure and film (the blending of frames is in steady.ts). The text of the passes lies beside this file, after src/world/post.ts.
import { noiseTexture } from '../../world/surfaces';
import { airMap } from '../air/air';
import type { Go, Part } from '../part';
import { skyOf } from '../sky/part';
import { FORM, over } from './over';
import { shotsOf } from './shot';
import { steadied } from './steady';
import { topOf } from '../water/top';

/** What WebGL leaves out on the lower qualities is left out here too (`post` in src/game/Game.ts): then one plain point stands for the whole picture. */
export const wants = { hollow: (g: Go) => g.f.quality !== 'low', bounce: (g: Go) => g.f.quality === 'high' || g.f.quality === 'ultra' };
const HALF = { format: FORM, size: 'half', by: 'draw' } as const;
/** How open each point is to the sky, and light thrown from one thing to the next: worked out at half size and evened out along rows and columns. Both before the sea, which would hide what lies in it. */
export function hollow(go: Go): Part {
  const look = over(go, 'hollow', FORM), across = over(go, 'hollow', FORM, { entry: 'blur' }), down = over(go, 'hollow', FORM, { entry: 'blur', constants: { DOWN: 1 } });
  return {
    name: 'hollow', stage: 'water', ready: Promise.all([look.ready, across.ready, down.ready]), makes: { hollow: HALF, hollowToo: HALF },
    run(g) { if (!wants.hollow(g)) return; const a = g.view('hollow'), b = g.view('hollowToo'); look.run(g, 'hollow', a, [shotsOf(go).now(g), g.view(topOf(g))]); across.run(g, 'hollow', b, [a, g.smooth]); down.run(g, 'hollow', a, [b, g.smooth]); },
  };
}
export function bounce(go: Go): Part {
  const look = over(go, 'bounce', FORM), across = over(go, 'bounce', FORM, { entry: 'spread' }), down = over(go, 'bounce', FORM, { entry: 'spread', constants: { DOWN: 1 } });
  return {
    name: 'bounce', stage: 'water', ready: Promise.all([look.ready, across.ready, down.ready]), makes: { bounced: HALF, bouncedToo: HALF },
    run(g) { if (!wants.bounce(g)) return; const a = g.view('bounced'), b = g.view('bouncedToo'); look.run(g, 'bounce', a, [shotsOf(go).now(g), g.view(topOf(g)), g.view('lit')]); across.run(g, 'bounce', b, [a, g.smooth]); down.run(g, 'bounce', a, [b, g.smooth]); },
  };
}

export function haze(go: Go): Part {
  const pass = over(go, 'haze', FORM), sky = skyOf(go), noise = noiseTexture(), none = go.pictures.numbers(new Uint8Array(4), 1, 1, 'rgba8unorm'), drawn = { format: FORM, size: 'drawn', by: 'draw' } as const;
  return {
    name: 'haze', stage: 'blend', ready: pass.ready, makes: { hazed: drawn, hazedWas: drawn },
    run(g) { g.swap('hazed', 'hazedWas'); pass.run(g, 'haze', g.view('hazed'), [shotsOf(go).now(g), g.view('lit'), g.view('depth'), g.view(g.pictures.of(noise)!), g.round, sky.numbers, sky.panorama, sky.aurora, sky.by, g.view(airMap(g)), g.smooth, g.view(wants.hollow(g) ? 'hollow' : g.pictures.white), g.view(wants.bounce(g) ? 'bounced' : none), g.view('dry'), g.view('bed'), g.view(topOf(g))]); },
  };
}

/** Copies of the picture for the glow, each half as large as the one before. */
const COPIES = 6;
export function finish(go: Go): Part {
  const { device } = go, add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' }, lens = over(go, 'lens', FORM), first = over(go, 'bloom', FORM, { entry: 'down', constants: { FIRST: 1 } }), down = over(go, 'bloom', FORM, { entry: 'down' }), up = over(go, 'bloom', FORM, { entry: 'up', blend: { color: add, alpha: add } });
  const meter = over(go, 'meter', FORM), film = over(go, 'finish', `${go.card.format}-srgb` as GPUTextureFormat), sizes = device.createBuffer({ label: 'sizes', size: 256 * COPIES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let glow: GPUTexture | null = null, soft: GPUTexture | null = null;
  const like = (t: GPUTexture | null, label: string, w: number, h: number, mips = 1) => { if (t?.width === w && t.height === h) return t; t?.destroy(); return device.createTexture({ label, size: [w, h], format: FORM, mipLevelCount: mips, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }); };
  const one = (g: Go, t: GPUTexture, level: number) => g.view(t, { baseMipLevel: level, mipLevelCount: 1 });
  return {
    name: 'finish', stage: 'finish', ready: Promise.all([lens, first, down, up, meter, film].map((p) => p.ready)), makes: { meter: { format: FORM, size: [1, 1], by: 'draw' }, meterWas: { format: FORM, size: [1, 1], by: 'draw' } },
    run(g) {
      const shot = shotsOf(go).now(g), [w, h] = g.out, was = glow; let picture = pictureOf(g);
      if (g.f.focus.blur > 0.01) { soft = like(soft, 'soft', w, h); lens.run(g, 'lens', g.view(soft), [shot, picture, g.view('depth'), g.smooth]); picture = g.view(soft); }
      const gw = Math.max(1 << (COPIES - 1), w >> 1), gh = Math.max(1 << (COPIES - 1), h >> 1); glow = like(glow, 'glow in the lens', gw, gh, COPIES);
      if (glow !== was) for (let i = 0; i < COPIES; i++) device.queue.writeBuffer(sizes, i * 256, new Float32Array([1 / (gw >> i), 1 / (gh >> i), 0, 0]));
      first.run(g, 'bloom', one(g, glow, 0), [picture, g.smooth]); for (let i = 1; i < COPIES; i++) down.run(g, 'bloom', one(g, glow, i), [one(g, glow, i - 1), g.smooth]);
      for (let i = COPIES - 1; i > 0; i--) up.run(g, 'bloom', one(g, glow, i - 1), [one(g, glow, i), g.smooth, { buffer: sizes, offset: (i - 1) * 256, size: 16 }], true);
      g.swap('meter', 'meterWas'); meter.run(g, 'meter', g.view('meter'), [shot, one(g, glow, 4), g.view('meterWas'), g.smooth]);
      film.run(g, 'film', g.screen(), [shot, picture, g.view(glow), g.view('meter'), g.smooth]);
    },
    dispose() { glow?.destroy(); soft?.destroy(); sizes.destroy(); },
  };
}
/** The picture as the last pass before the finish left it. */
const pictureOf = (g: Go) => g.view(steadied(g) ?? 'hazed');
