// Where the files of the world are: one for what all of it shares, and one for each block.
import { BASE } from './base';
import { type BlockData, type Everywhere, type Place, readBlock } from './blocks';
import { unpacked } from './tileFile';

const FOLDER = `${BASE}world/`, PATIENCE = 20_000; // milliseconds for one block
export class NoFile extends Error {}
export async function loadWorld(): Promise<Everywhere> { const res = await fetch(`${FOLDER}world.json.gz`); if (!res.ok) throw new NoFile(`Could not load the world (${res.status})`); return JSON.parse(new TextDecoder().decode(await unpacked(await res.blob()))) as Everywhere; }
export async function loadBlock(p: Place, stamp: number | string | undefined): Promise<BlockData> {
  const res = await fetch(`${FOLDER}blocks/${p.sheet.head.area}_${p.key}.bin.gz?v=${stamp}`, { signal: AbortSignal.timeout(PATIENCE) }); if (!res.ok) throw new NoFile(`Could not load a block (${res.status})`); return readBlock(await unpacked(await res.blob()));
}
