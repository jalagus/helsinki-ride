// What is modelled by hand at fixed places does not say where they are. A block runs every maker that has something on it and keeps only what stands on the block itself.
import * as THREE from 'three';

type Holds = (x: number, z: number) => boolean;
const LONG = 120; // metres: whatever is longer is cut up triangle by triangle, as it may be many things in one
const box = new THREE.Box3(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m4 = new THREE.Matrix4();

/** Take out of `root` all that does not belong to the block. True if something is left. */
export function keepHeld(root: THREE.Object3D, holds: Holds): boolean {
  root.updateMatrixWorld(true); const gone: THREE.Object3D[] = []; let left = false;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return; const g = o.geometry as THREE.BufferGeometry, p = g.attributes.position; if (!p) return;
    if (o instanceof THREE.InstancedMesh) {
      let n = 0; const tint = o.instanceColor; for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); at.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld); if (!holds(at.x, at.z)) continue; o.setMatrixAt(n, m4); if (tint) tint.array.copyWithin(n * 3, k * 3, k * 3 + 3); n++; }
      if (!n && o.count) gone.push(o); else { if (n !== o.count) { o.count = n; o.computeBoundingSphere(); } left ||= n > 0; } return;
    }
    if (!p.count) return; box.setFromBufferAttribute(p as THREE.BufferAttribute).applyMatrix4(o.matrixWorld); box.getCenter(at);
    if (box.max.x - box.min.x < LONG && box.max.z - box.min.z < LONG) { if (holds(at.x, at.z)) left = true; else gone.push(o); return; }
    const idx = g.index, n = idx ? idx.count : p.count, own: number[] = [], v = (k: number, to: THREE.Vector3) => { const q = idx ? idx.getX(k) : k; to.fromBufferAttribute(p, q).applyMatrix4(o.matrixWorld); return q; };
    for (let k = 0; k < n; k += 3) { const i = v(k, a), j = v(k + 1, b), l = v(k + 2, c); if (holds((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3)) own.push(i, j, l); }
    if (!own.length) { gone.push(o); return; } left = true; g.setIndex(own); g.computeBoundingSphere();
  });
  for (const o of gone) { o.removeFromParent(); (o as THREE.Mesh).geometry.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose(); } return left;
}
/** Places where a thing stands, 40 m apart at most: for the list of which blocks it touches. */
export function* placesOf(root: THREE.Object3D): Generator<[number, number]> {
  root.updateMatrixWorld(true); const seen = new Set<string>(), all: [number, number][] = [], put = (v: THREE.Vector3) => { const k = `${Math.floor(v.x / 20)},${Math.floor(v.z / 20)}`; if (!seen.has(k)) { seen.add(k); all.push([v.x, v.z]); } };
  root.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const p = (o.geometry as THREE.BufferGeometry).attributes.position; if (!p) return; if (o instanceof THREE.InstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); put(at.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld)); } else for (let k = 0; k < p.count; k++) put(at.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld)); });
  yield* all;
}
