// Makes tiles of the ground, one after another as it is asked; see groundTiles.ts.
import * as THREE from 'three';
import { tileMeshes } from './ground';
import { pack, type GroundData, type GroundPart, type Wish } from './groundTiles';
import { Terrain } from './terrain';

const page = self as unknown as { onmessage: ((e: MessageEvent<GroundData | Wish>) => void) | null; postMessage(m: GroundPart, move: Transferable[]): void }, plain = new THREE.MeshBasicMaterial();
let data: GroundData, terrain: Terrain;
page.onmessage = ({ data: m }) => {
  if ('world' in m) { data = m; terrain = new Terrain(m); return; }
  const meshes = tileMeshes(data, terrain, plain, m.tile, m.rough).map(pack);
  page.postMessage({ ...m, meshes }, [...new Set(meshes.flatMap((q) => [...q.at.map((a) => a[1].buffer as ArrayBuffer), ...(q.index ? [q.index.buffer as ArrayBuffer] : [])]))]);
};
