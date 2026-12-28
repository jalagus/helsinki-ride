// Gives back the graphics memory of one area while the game goes on in others.
import * as THREE from 'three';
import { shared } from '../world/shared';
import type { Land } from './land';

export function letGo(land: Land, renderer: THREE.WebGLRenderer) {
  /** What a material was really drawn with: many of our textures are handed in only when its shader is made. Pictures drawn by the card itself belong to whoever drew them. */
  const inside = (m: THREE.Material) => { for (const u of Object.values((renderer.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms ?? {})) if (u?.value instanceof THREE.Texture && !u.value.isRenderTargetTexture && u.value.image) visit(u.value, 0); };
  /** A shape of its own may be made of lists of numbers that others use as well: those stay on the card. */
  const own = (g: THREE.BufferGeometry) => { for (const [k, a] of Object.entries(g.attributes)) if (shared.has(a)) g.deleteAttribute(k); if (g.index && shared.has(g.index)) g.setIndex(null); };
  const done = new Set<unknown>();
  /** Every texture, picture and shape that hangs on the area somewhere, at any depth. */
  const visit = (v: unknown, deep: number) => {
    if (!v || typeof v !== 'object' || done.has(v) || shared.has(v) || deep > 7 || ArrayBuffer.isView(v)) return; done.add(v);
    if (v instanceof THREE.Texture || v instanceof THREE.WebGLRenderTarget || v instanceof THREE.BufferGeometry || v instanceof THREE.Material) { if (v instanceof THREE.Material) for (const q of Object.values(v)) if (q instanceof THREE.Texture) visit(q, deep + 1); if (v instanceof THREE.ShaderMaterial) for (const u of Object.values(v.uniforms)) visit(u.value, deep + 1); if (v instanceof THREE.Material) inside(v); if (!(v instanceof THREE.Texture && v.isRenderTargetTexture)) { if (v instanceof THREE.BufferGeometry) own(v); v.dispose(); } return; }
    if (v instanceof THREE.Object3D) { v.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) { visit(o.geometry, 0); for (const m of [o.material].flat()) visit(m, 0); visit(o.customDepthMaterial, 0); } }); return; }
    if (v instanceof Map || v instanceof Set) { for (const q of v.values()) visit(q, deep + 1); return; }
    if (Array.isArray(v)) { if (typeof v[0] === 'number' || v.length > 5000) return; for (const q of v) visit(q, deep + 1); return; }
    for (const q of Object.values(v)) visit(q, deep + 1);
  };
  const { scene, plants, grass, around, tracks, open, lamplight, bounce, farShore, reeds, props, boulders, parked, life, sailing, trams, scenes } = land;
  for (const v of [scene, plants, grass, around, tracks, open, lamplight, bounce, farShore, reeds, props, boulders, parked, life, sailing, trams, ...(scenes ?? [])]) visit(v, 0);
}
