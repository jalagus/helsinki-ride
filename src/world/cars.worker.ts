// Builds every kind of car on another core while the page loads the map.
import { makeAll } from './carStock';

const all = makeAll(), move: ArrayBufferLike[] = [all.lines.buffer];
for (const m of all.models) for (const b of [m.paint, m.rest, m.glass]) for (const v of Object.values(b)) move.push((v instanceof Uint32Array ? v : (v as { of: Float32Array }).of).buffer);
(self as unknown as { postMessage(m: unknown, move: Transferable[]): void }).postMessage(all, move as ArrayBuffer[]);
