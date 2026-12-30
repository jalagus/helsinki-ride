// A block that is let go of takes everything with it, also what only the map of classes draws.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BlockScene } from '../src/world/blockDraw';
import { share } from '../src/world/shared';

it('leaves no shape on the graphics card but those that blocks share', () => {
  const gone: string[] = [], shape = (name: string) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.addEventListener('dispose', () => gone.push(name)); return new THREE.Mesh(g); };
  const s = Object.assign(Object.create(BlockScene.prototype) as BlockScene, { group: new THREE.Group(), classes: new THREE.Group(), roofs: new THREE.Group() }), land = shape('land'), kept = shape('kept'); share(kept.geometry);
  s.group.add(land, kept); s.classes.add(land.clone(), shape('cover')); s.roofs.add(shape('roof')); s.dispose();
  expect(gone.sort()).toEqual(['cover', 'land', 'roof']);
});
