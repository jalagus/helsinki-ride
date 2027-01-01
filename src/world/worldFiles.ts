// Where the files of the world are: one for what all of it shares, and one for each block.
import { BASE } from './base';
import { type BlockData, type Everywhere, type Place, readBlock } from './blocks';
import { unpacked } from './tileFile';
import { OtherWorld, readEverywhere } from './waysFile';

const FOLDER = `${BASE}world/`, PATIENCE = 20_000; // milliseconds for one block
export class NoFile extends Error {}
export async function loadWorld(cache: RequestCache = 'default'): Promise<Everywhere> {
  const [head, ways] = await Promise.all(['world.json.gz', 'ways.bin.gz'].map(async (f) => { const res = await fetch(`${FOLDER}${f}`, { cache }); if (!res.ok) throw new NoFile(`Could not load the world (${res.status})`); return unpacked(await res.blob()); }));
  // The browser may have kept one of them from an older world.
  try { return readEverywhere(head, ways); } catch (e) { if (e instanceof OtherWorld && cache === 'default') return loadWorld('reload'); throw e; }
}
export async function loadBlock(p: Place, stamp: number | string | undefined): Promise<BlockData> {
  // No `AbortSignal.timeout`: it runs on when the page is closed, and with it Chrome keeps the whole page.
  const stop = new AbortController(), late = setTimeout(() => stop.abort(new DOMException('Loading a block took too long', 'TimeoutError')), PATIENCE);
  try { const res = await fetch(`${FOLDER}blocks/${p.sheet.head.area}_${p.key}.bin.gz?v=${stamp}`, { signal: stop.signal }); if (!res.ok) throw new NoFile(`Could not load a block (${res.status})`); return readBlock(await unpacked(await res.blob())); } finally { clearTimeout(late); }
}
