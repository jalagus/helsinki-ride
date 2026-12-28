// Makes tiles of the ground, one after another as it is asked; see groundTiles.ts.
import * as THREE from 'three';
import { tileMeshes } from './ground';
import { pack, type GroundData, type GroundPart, type Wish } from './groundTiles';
import { Terrain } from './terrain';
import { fetchTile } from './tileFile';

const page = self as unknown as { onmessage: ((e: MessageEvent<GroundData | Wish>) => void) | null; postMessage(m: GroundPart, move: Transferable[]): void }, plain = new THREE.MeshBasicMaterial();
let data: GroundData, terrain: Terrain;
const answer = async (m: GroundData | Wish) => {
  if ('world' in m) { data = m; terrain = new Terrain(m); return; }
  // Without its file a tile stays rough for now; an error while making one is another matter and ends this worker.
  const [x, z] = data.world.tiles[m.tile], exact = m.rough || !data.source ? undefined : await fetchTile(data.source, x, z).catch(() => null);
  if (exact === null) { page.postMessage({ ...m, meshes: [], failed: true }, []); return; }
  const meshes = tileMeshes(data, terrain, plain, m.tile, m.rough, exact).map(pack);
  page.postMessage({ ...m, meshes }, [...new Set(meshes.flatMap((q) => [...q.at.map((a) => a[1].buffer as ArrayBuffer), ...(q.index ? [q.index.buffer as ArrayBuffer] : [])]))]);
};
// Thrown again outside the promise, or the page would never hear of it.
page.onmessage = ({ data: m }) => { answer(m).catch((e: unknown) => { setTimeout(() => { throw e; }); }); };
