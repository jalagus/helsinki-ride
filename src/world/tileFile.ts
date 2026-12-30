// The files of single tiles of a sheet, made by tools/map/tiles.py: the exact outlines of every surface. The game has them in its blocks; tests read them here.
import type { TilePart } from './data';

/** Surfaces of one tile and the numbers they point into. */
export interface Outline { parts: TilePart[]; mesh: ArrayBuffer }

/** Some servers unpack .gz files on the way: look at the content instead of guessing. */
export async function unpacked(blob: Blob): Promise<ArrayBuffer> {
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.arrayBuffer();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function readTile(bin: ArrayBuffer): Outline {
  const [n] = new Uint32Array(bin, 0, 1), list = new Uint32Array(bin, 4, n * 6);
  return { parts: Array.from({ length: n }, (_, k) => [...list.subarray(k * 6, k * 6 + 6)] as unknown as TilePart), mesh: bin.slice(4 + n * 24) };
}
