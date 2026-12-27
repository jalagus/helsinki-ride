// What the pictures show where two areas overlap: every place once, by the area that owns it.
import { describe, expect, it } from 'vitest';
import { AREA_IDS } from '../src/world/crossings';
import { covers, ownerAt, SEAMS } from '../src/world/plane';
import { drawing, draws, seamUniforms, through } from '../src/world/seams';
import * as THREE from 'three';

describe('the cut at the seams', () => {
  it('leaves every place to its owner and to nobody else', () => {
    const wrong: string[] = []; let both = 0;
    for (const s of SEAMS) for (const id of [s.left, s.right]) {
      const other = id === s.left ? s.right : s.left;
      for (let x = -4450; x < 1600; x += 23) for (let z = -5700; z < 1600; z += 23) {
        if (!covers(id, x, z, 2) || !covers(other, x, z, 2) || AREA_IDS.some((q) => q !== id && q !== other && covers(q, x, z))) continue;
        both++; if (draws(id, [other], x, z) !== (ownerAt(x, z) === id)) wrong.push(`${id} ${x} ${z}`);
      }
    }
    expect(both).toBeGreaterThan(1000); expect(wrong).toEqual([]);
  });
  it('is off while no neighbour is there', () => { for (const id of AREA_IDS) { drawing(id, []); expect(seamUniforms.uBorderOn.value[0]).toBe(0); expect(draws(id, [], -1900, -2600)).toBe(true); } });
  it('finds the place in the world that a point of the picture shows', () => {
    drawing('kuusisaari', ['lauttasaari']); const c = new THREE.PerspectiveCamera(50, 1.5, 0.1, 3000); (c as unknown as { _reversedDepth: boolean })._reversedDepth = true; c.updateProjectionMatrix(); c.position.set(300, 20, -200); c.lookAt(200, 0, 900); c.updateMatrixWorld();
    through(c, 0, 0, 900, 600, true); const p = new THREE.Vector3(230, 3, 500), n = p.clone().project(c), h = new THREE.Vector4((n.x / 2 + 0.5) * 900, (n.y / 2 + 0.5) * 600, n.z, 1).applyMatrix4(new THREE.Matrix4().fromArray(seamUniforms.uBorderFrom.value));
    expect(h.x / h.w).toBeCloseTo(230 - 1300, 0); expect(h.z / h.w).toBeCloseTo(500 - 2650, 0);
  });
});
