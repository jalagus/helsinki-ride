// The finished cars, made once and shared by all that draw them. A worker makes them ahead; without one, or if it is late, they are made when asked for.
import { buildCar, carLinesMap, KINDS, LINES, type Model } from './carBody';

export interface Stock { models: Model[]; lines: Uint8Array }
/** Models by kind and then fineness, and the lines on their panels. */
export function makeAll(): Stock {
  const size = LINES.w * LINES.h * 16, lines = new Uint8Array(size * KINDS.length); KINDS.forEach((k, i) => lines.set(carLinesMap(k), i * size));
  return { models: KINDS.flatMap((k) => ([0, 1, 2] as const).map((l) => buildCar(k, l))), lines };
}
let ready: Stock | null = null, worker: Worker | null = null;
/** Start the worker, if there is no stock yet. Called when `cars.ts` is first read and by every game, so that it has done its work before the cars are wanted. */
export function carsAhead() {
  if (worker || ready || typeof Worker === 'undefined' || typeof document === 'undefined') return;
  try {
    const w = worker = new Worker(new URL('./cars.worker.ts', import.meta.url), { type: 'module', name: 'cars' });
    w.onmessage = (e: MessageEvent<Stock>) => { ready ??= e.data; performance.mark('step CARS'); w.terminate(); }; w.onerror = (e) => { console.warn('Building cars on the page instead:', e.message); w.terminate(); };
  } catch { worker = null; }
}
/** Let go of it all: the next game has it made again. */
export function dropStock() { worker?.terminate(); worker = null; ready = null; }
export function carStock(): Stock { if (!ready) { ready = makeAll(); worker?.terminate(); } return ready; }
