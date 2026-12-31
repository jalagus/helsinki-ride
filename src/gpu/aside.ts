// What stands where the game expects WebGL's renderer. Here nothing is drawn with WebGL, so there is no context of its own, which held as much memory as the whole of this renderer.
// The code that paints for WebGL still runs, on nothing; what passes through it on the way to the card is taken over here.
import * as THREE from 'three';
import { leaving } from './shapes';

/** `keep` hears of every shape before its numbers leave the page, `settled` answers once those it heard of are on the card. */
export function standIn(keep: (g: THREE.BufferGeometry, sent: boolean) => void, settled: () => Promise<void>): THREE.WebGLRenderer {
  let to: THREE.WebGLRenderTarget | null = null, ratio = 1, alpha = 0; const size = new THREE.Vector2(1, 1), clear = new THREE.Color(0);
  const it = {
    autoClear: true, toneMapping: THREE.NoToneMapping as THREE.ToneMapping, shadowMap: { enabled: false, type: THREE.PCFShadowMap as THREE.ShadowMapType, autoUpdate: false }, info: { memory: { geometries: 0, textures: 0 }, render: { calls: 0, triangles: 0 }, programs: [] },
    capabilities: { reversedDepthBuffer: true, getMaxAnisotropy: () => 16 }, getContext: () => ({ getExtension: () => null }),
    render(scene: THREE.Object3D) {
      // Shapes sent ahead (`send` in slim.ts) are drawn to a single point.
      const sent = to?.width === 1 && to.height === 1 && (scene as THREE.Scene).isScene;
      scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && (sent || leaving(g))) keep(g, sent); });
    },
    // A block is shown once it is compiled: here, once its shapes, sent before, are on the card.
    compileAsync: (scene: THREE.Object3D) => settled().then(() => scene),
    getRenderTarget: () => to, setRenderTarget(t: THREE.WebGLRenderTarget | null) { to = t; }, initRenderTarget() {}, clear() {}, dispose() {}, forceContextLoss() {},
    getClearColor: (c: THREE.Color) => c.copy(clear), getClearAlpha: () => alpha, setClearColor(c: THREE.ColorRepresentation, a = 1) { clear.set(c); alpha = a; },
    getPixelRatio: () => ratio, setPixelRatio(k: number) { ratio = k; }, setSize(w: number, h: number) { size.set(w, h); }, getDrawingBufferSize: (v: THREE.Vector2) => v.copy(size).multiplyScalar(ratio).floor(),
  };
  return it as unknown as THREE.WebGLRenderer;
}

/** For tools that compare both on one page (`&webgl` in the address, tools/kinds.mjs): a real renderer on a canvas nobody sees. It paints all it would paint, but is not sent the world. */
export function beside(keep: (g: THREE.BufferGeometry, sent: boolean) => void, settled: () => Promise<void>): THREE.WebGLRenderer {
  const real = new THREE.WebGLRenderer({ antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance' }), render = real.render.bind(real), news = standIn(keep, settled);
  real.render = (scene, camera) => { const to = real.getRenderTarget(); news.setRenderTarget(to); news.render(scene, camera); if (!(to?.width === 1 && to.height === 1 && (scene as THREE.Scene).isScene)) render(scene, camera); };
  real.compileAsync = news.compileAsync; return real;
}
