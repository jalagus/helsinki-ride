// Which shader draws which kind of src/draw/kinds.ts. A kind without a line here is drawn by plain.wgsl.
import type { Kind } from '../../draw/kinds';
import type { Item } from '../adapter';
import type { Family } from '../cluster';
import { aroundOf } from '../maps/around';
import { groundOf } from '../maps/ground';
import { lawnsOf } from '../maps/lawns';
import { tracksOf } from '../maps/tracks';
import type { Go } from '../part';
import { noiseOf, surfacesOf } from '../passes/paint';
import { facingOf, farTrees, woodsBuffer } from '../plants/woods';
import { pond } from '../water/water';

export interface KindShader {
  /** In src/gpu/, for example `kinds/ground.wgsl`: includes lib/kind.wgsl and has `fn surface(p: Point) -> Surface`. */ file: string;
  /** What it reads as group 2, for binding 0, 1, 2 …, in the fragment shader. */ reads: Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>[];
  /** Families of shapes it is for; all, if left out. */ families?: readonly Family[];
  /** Its own file casts its shadow too: `holes` with `fn holes()`, `solid` without a fragment shader but moved by its `fn moved()`. Else plain.wgsl does. */ shade?: 'holes' | 'solid';
  /** Its veils or wires are laid over the picture by `fn thin_` (lib/thinned.wgsl): see `Go.thin`. */ thin?: boolean;
  /** What is seen through is laid over by its alpha: `mix`, unless said otherwise. `adds`: its colour is there in full, and alpha hides what is behind. */ adds?: boolean;
  /** Reads the picture and depth of what lies behind it, so it goes with the glass even if its material is not see-through: among the solid things it would read what is just being written, and the card throws the whole frame away. */ behind?: boolean;
  /** Its panes count as the nearest thing for small shadows, thrown light and haze (water/top.ts), with holes where `fn top_` leaves them out. What lies behind such a pane has its own light, which small shadows would darken a second time. */ pane?: boolean;
  /** Lies on something else and is drawn as if a little nearer. */ lies?: boolean;
  /** What to put there for one mesh. Meshes with the same are drawn together, so the fewer differences, the better. Null while it is not ready: then plain.wgsl draws it. */
  bind(t: Item, go: Go): (GPUBindingResource | GPUBuffer)[] | null;
}
const FLAT = { texture: {} }, LAYERS = { texture: { viewDimension: '2d-array' } } as const;

export const PLAIN: KindShader = { file: 'kinds/plain.wgsl', reads: [FLAT, FLAT], bind: (t, go) => [go.view(t.map ?? go.pictures.white), go.view(t.gone ?? go.pictures.white)] };
/** Noise, and the pictures of surfaces: colour, relief, larger relief. */
const SURFACES = [FLAT, LAYERS, LAYERS, LAYERS];
const surfaces = (go: Go) => { const s = surfacesOf(go), a = { dimension: '2d-array' } as const; return s && [go.view(noiseOf(go)), go.view(s.colour, a), go.view(s.relief, a), go.view(s.lumps, a)]; };
/** A kind that paints from numbers alone. */
const bare = (name: string): KindShader => ({ file: `kinds/${name}.wgsl`, reads: [], families: ['still'], bind: () => [] });
export const DRAWN: Partial<Record<Kind, KindShader>> = {
  ground: { file: 'kinds/ground.wgsl', reads: [{ buffer: {} }, ...SURFACES, LAYERS, FLAT, { buffer: { type: 'read-only-storage' } }], families: ['still'], bind: (_t, go) => { const s = surfaces(go); return s && [groundOf(go), ...s, go.view(aroundOf(go).map), go.view(tracksOf(go).map), lawnsOf(go)]; } },
  facade: { file: 'kinds/facade.wgsl', reads: [{ buffer: {} }, ...SURFACES], families: ['still'], bind: (_t, go) => { const s = surfaces(go); return s && [groundOf(go), ...s]; } },
  leaf: { shade: 'holes', file: 'kinds/leaf.wgsl', reads: [{ buffer: {} }, LAYERS, LAYERS, LAYERS, FLAT, FLAT], families: ['still', 'twig'], bind: (t, go) => { const s = surfaces(go), f = facingOf(go); return s && f && t.map && [woodsBuffer(go), ...s.slice(1), go.view(t.map), go.view(f)]; } },
  reed: { file: 'kinds/reed.wgsl', reads: [], families: ['still'], bind: () => [] },
  flower: { shade: 'solid', file: 'kinds/flower.wgsl', reads: [], families: ['still'], bind: () => [] },
  person: { file: 'kinds/person.wgsl', reads: [], families: ['skin'], bind: () => [] },
  skin: { file: 'kinds/skin.wgsl', reads: [], families: ['still', 'skin'], bind: () => [] },
  cloth: { file: 'kinds/cloth.wgsl', reads: [], families: ['still', 'skin'], bind: () => [] },
  hair: { file: 'kinds/hair.wgsl', reads: [], families: ['still', 'skin'], bind: () => [] },
  figure: { shade: 'solid', file: 'kinds/figure.wgsl', reads: [], families: ['still'], bind: () => [] },
  bird: { shade: 'solid', file: 'kinds/bird.wgsl', reads: [], families: ['still'], bind: () => [] },
  hedge: { file: 'kinds/hedge.wgsl', reads: [FLAT], families: ['still'], bind: (_t, go) => [go.view(noiseOf(go))] },
  treePicture: { shade: 'holes', file: 'kinds/treePicture.wgsl', reads: [{ buffer: {} }, LAYERS, LAYERS], families: ['picture'], bind: (_t, go) => { const f = farTrees(go), a = { dimension: '2d-array' } as const; return f && [woodsBuffer(go), go.view(f.colour, a), go.view(f.facing, a)]; } },
  carPaint: { file: 'kinds/carPaint.wgsl', reads: [LAYERS], families: ['still'], bind: (t, go) => t.map && [go.view(t.map, { dimension: '2d-array' })] },
  carPart: { shade: 'solid', ...bare('carPart') }, tram: { shade: 'holes', adds: true, pane: true, ...bare('tram') }, signal: bare('signal'), boat: bare('boat'), glass: { adds: true, ...bare('glass') }, decal: { lies: true, ...bare('decal') },
  prop: { shade: 'solid', thin: true, ...bare('prop') }, rail: { thin: true, ...bare('rail') }, mat: bare('mat'), platform: bare('platform'),
  sign: { file: 'kinds/sign.wgsl', reads: [FLAT], families: ['still'], bind: (t, go) => t.map && [go.view(t.map)] },
  farShore: { file: 'kinds/farShore.wgsl', reads: [FLAT], families: ['still'], bind: (_t, go) => [go.view(noiseOf(go))] },
  roughLand: { file: 'kinds/roughLand.wgsl', reads: [FLAT, FLAT, FLAT], families: ['still'], bind: (t, go) => [go.view(t.map ?? go.pictures.white), go.view(t.gone ?? go.pictures.white), go.view(noiseOf(go))] },
  roughHouse: { file: 'kinds/roughHouse.wgsl', reads: [FLAT], families: ['still'], bind: (t, go) => [go.view(t.gone ?? go.pictures.white)] },
  roughTree: { shade: 'holes', file: 'kinds/roughTree.wgsl', reads: [FLAT], families: ['still'], bind: (t, go) => [go.view(t.gone ?? go.pictures.white)] },
  water: pond,
  wire: { thin: true, file: 'kinds/wire.wgsl', reads: [], families: ['still'], bind: () => [] },
};
