// Has workers sculpt the bodies while the map loads. Without workers they are simply made when needed.
import { clearStock, stock, type Shape } from './sculpt';

interface Crew { /** Only those who are about on Low. */ few: boolean; /** The player is there. */ me: Promise<void>; all: Promise<void>; stop(): void }
let crew: Crew | null = null, begun = false;
/** Start the workers, one after the other: the ground is being made at the same time, and together they would take a gigabyte more. Resolves when their shapes are in stock, or when there will be none. A game that comes after one which has taken from the stock has all of it made again, for nothing is kept. */
export function shapesAhead(few = false): Crew {
  if (crew && (begun || crew.few !== few)) { crew.stop(); crew = null; } if (crew) return crew;
  clearStock(); begun = false; let stopped = false, now: (() => void) | null = null;
  const one = (name: string) => new Promise<void>((done) => {
    if (stopped) return done();
    try {
      const w = new Worker(new URL('./shapes.worker.ts', import.meta.url), { type: 'module', name: few ? `${name} few` : name });
      const late = setTimeout(() => end(), 40_000), end = now = () => { clearTimeout(late); w.terminate(); done(); };
      w.onmessage = (e: MessageEvent<[string, Shape][]>) => { stock(e.data); performance.mark(`step SHAPES ${name}`); end(); };
      w.onmessageerror = end;
      w.onerror = (e) => { console.warn('Sculpting on the page instead:', e.message); end(); };
    } catch { done(); }
  });
  const me = one('me'); return (crew = { few, me, all: me.then(() => one('riders')).then(() => one('tops')).then(() => one('people')), stop() { stopped = true; now?.(); } });
}
/** From now on the stock belongs to the game that asks: the next one has another made. */
export function takeShapes() { begun = true; }
