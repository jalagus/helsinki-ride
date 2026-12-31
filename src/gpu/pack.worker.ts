// Packs shapes beside the page: a wood or a street of houses takes tens of milliseconds.
import { pack, type Pack, type Raw } from './cluster';

export interface Asked { n: number; raw: Raw }
export interface Answer { n: number; pack?: Pack; why?: string }
self.onmessage = ({ data: { n, raw } }: MessageEvent<Asked>) => {
  try { const p = pack(raw); self.postMessage({ n, pack: p } satisfies Answer, { transfer: [p.words.buffer] }); } catch (e) { self.postMessage({ n, why: String(e) } satisfies Answer); }
};
