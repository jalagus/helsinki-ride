// Which of the two renderers draws: the one of our own on WebGPU, or the old one on WebGL 2 for machines that lack the full WebGPU. The player is never asked and never told.

/** What everyone gets. Set it to 'webgpu' to turn the new one on for all; `?webgl` then still asks for the old one, as `?gpu=1` does for the new one until then. */
export const STANDARD: Which = 'webgl';
export type Which = 'webgpu' | 'webgl';
/** Lost cards in one visit after which WebGPU is left alone. */
export const LOSSES = 2;

/** By the page's address, and by what has gone wrong with WebGPU in this visit: nothing goes back to it after it could not start or lost the card twice. */
export function which(search: string, wrong: { failed: boolean; lost: number }, standard: Which = STANDARD): Which {
  const asked = new URLSearchParams(search); if (wrong.failed || wrong.lost >= LOSSES) return 'webgl';
  return asked.get('gpu') === '1' ? 'webgpu' /* with `&webgl` a WebGL beside it, for the tools that compare */ : asked.has('webgl') ? 'webgl' : standard;
}

const KEPT = 'graphics.lost';
/** Of this visit. Lost cards are remembered in the tab: after two of them Chrome gives the page no graphics until it is loaded again, and then WebGL must come and not the same loss once more. */
export const wrong = { failed: false, lost: 0 };
try { wrong.lost = Number(sessionStorage.getItem(KEPT)) || 0; } catch { /* no storage: counted for this page alone */ }
/** The card was lost: is WebGPU left alone from now on? */
export function lose(): boolean { wrong.lost++; try { sessionStorage.setItem(KEPT, String(wrong.lost)); } catch { /* as above */ } return wrong.lost >= LOSSES; }
