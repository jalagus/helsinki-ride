// Makes some of the ground's tiles; see groundAhead.ts.
import * as THREE from 'three';
import { tileMeshes } from './ground';
import { pack, type GroundJob, type GroundPart } from './groundAhead';
import { Terrain } from './terrain';

const page = self as unknown as { onmessage: ((e: MessageEvent<GroundJob>) => void) | null; postMessage(m: GroundPart, move: Transferable[]): void };
page.onmessage = ({ data: { data, from, step } }) => {
  const terrain = new Terrain(data), plain = new THREE.MeshBasicMaterial();
  for (let tile = from; tile < data.world.tiles.length; tile += step) {
    const meshes = tileMeshes(data, terrain, plain, tile).map(pack);
    page.postMessage({ tile, meshes }, [...new Set(meshes.flatMap((m) => [...m.at.map((a) => a[1].buffer as ArrayBuffer), ...(m.index ? [m.index.buffer as ArrayBuffer] : [])]))]);
  }
};
