// The dark where something stands on the ground: no part of the sky reaches in under a car or beside a tyre. In mist and in shade, where nothing throws a shadow, this alone says that things touch the road.
import { FLAG, LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';

/** A sheet on the ground; `uv` counts from its middle, 1 at the edge of what stands there, and `reach` says how many metres that edge lies from the middle, across and along. */
export function sheet(across: number, along: number, reach: number, x = 0, z = 0, y = 0.014): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry((across + reach) * 2, (along + reach) * 2).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, own = new Float32Array(p.count * 2);
  for (let k = 0; k < p.count; k++) { uv.setXY(k, p.getX(k), p.getZ(k)); own.set([across, along], k * 2); }
  g.setAttribute('aEdge', new THREE.BufferAttribute(own, 2)); g.deleteAttribute('normal'); return g.translate(x, y, z);
}
/** `dark`: how much of the light is gone under it; `soft`: metres over which that fades beside it. */
export function contactMaterial(dark: number, soft: number, instanced = false) {
  return named(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, defines: { DARK: dark.toFixed(3), SOFT: soft.toFixed(3) },
    // What the picture keeps in alpha, the share of light that comes straight from the sun, stays as it is.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `attribute vec2 aEdge; varying vec2 vP, vEdge; void main() { vP = uv; vEdge = aEdge; gl_Position = projectionMatrix * viewMatrix * modelMatrix * ${instanced ? 'instanceMatrix * ' : ''}vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vP, vEdge; void main() { vec2 q = abs(vP) - vEdge + SOFT * 0.7; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); float f = 1.0 - smoothstep(-0.3 * SOFT, 1.7 * SOFT, d); gl_FragColor = vec4(0.0, 0.0, 0.0, DARK * f * f); }` }), 'decal', { layer: LAYER.decal.contact, flags: instanced ? FLAG.decal.instanced : 0, own: [dark, soft] });
}
/** The dark under the two tyres of a bike whose wheels stand at `front` and `rear`, metres along it. */
export function underTyres(front: number, rear: number): THREE.Group {
  const g = new THREE.Group(), m = contactMaterial(0.62, 0.075); for (const z of [front, rear]) { const o = new THREE.Mesh(sheet(0.03, 0.12, 0.14, 0, z, 0.008), m); o.renderOrder = -1; o.userData.contact = true; g.add(o); } return g;
}
/** The dark under one shoe, its middle under the ball of the foot. One shape and one material serve everybody. */
export function underSole(): THREE.Mesh {
  const o = new THREE.Mesh(pooled('under a sole', () => sheet(0.075, 0.165, 0.17, 0, -0.05, 0.008)), pooled('under a sole, dark', () => contactMaterial(0.72, 0.085))); o.renderOrder = -1; o.userData.contact = true; return o;
}
