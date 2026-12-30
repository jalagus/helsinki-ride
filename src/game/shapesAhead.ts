// Has workers sculpt the bodies while the map loads. Without workers they are simply made when needed.
import { stock, type Shape } from './sculpt';

let started: { me: Promise<void>; all: Promise<void> } | null = null;
/** Start the workers, once, and one after the other: the ground is being made at the same time, and together they would take a gigabyte more. Resolves when their shapes are in stock, or when there will be none. */
export function shapesAhead(): { /** The player is there. */ me: Promise<void>; all: Promise<void> } {
  const one = (name: string) => new Promise<void>((done) => {
    try {
      const w = new Worker(new URL('./shapes.worker.ts', import.meta.url), { type: 'module', name });
      const end = () => { w.terminate(); done(); };
      w.onmessage = (e: MessageEvent<[string, Shape][]>) => { stock(e.data); performance.mark(`step SHAPES ${name}`); end(); };
      w.onmessageerror = end; setTimeout(end, 40_000);
      w.onerror = (e) => { console.warn('Sculpting on the page instead:', e.message); end(); };
    } catch { done(); }
  });
  if (!started) { const me = one('me'); started = { me, all: me.then(() => one('riders')).then(() => one('tops')).then(() => one('people')) }; }
  return started;
}
