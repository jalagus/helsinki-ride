// Meshes as plain numbers, as workers send them.
import * as THREE from 'three';

/** One mesh as numbers: attributes as [name, values, how many per point, whole numbers that stand for 0 to 1]. */
export interface Packed { at: [string, THREE.TypedArray, number, boolean][]; index: THREE.TypedArray | null; cast: boolean; receive: boolean }

export const pack = (m: THREE.Mesh): Packed => ({
  at: Object.entries(m.geometry.attributes).map(([k, a]) => [k, a.array, a.itemSize, a.normalized]), index: m.geometry.index?.array ?? null, cast: m.castShadow, receive: m.receiveShadow,
});
export function unpack(p: Packed, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry(); for (const [k, v, size, norm] of p.at) g.setAttribute(k, new THREE.BufferAttribute(v, size, norm));
  if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1));
  const m = new THREE.Mesh(g, material); m.castShadow = p.cast; m.receiveShadow = p.receive; return m;
}
