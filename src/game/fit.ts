// Finds the quality a machine can draw, at the first start and without asking: a first guess from what the browser tells, then the time of real pictures behind the menu, quality by quality.
// Once found, or chosen by the player, it is kept (`fitted` in settings.ts). Everything here is numbers in, numbers out; Game.ts does the measuring.
import type { Settings } from './settings';

export type Quality = Settings['quality'];
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high', 'ultra'];
const rank = (q: Quality) => QUALITIES.indexOf(q), lesser = (a: Quality, b: Quality) => (rank(a) < rank(b) ? a : b);

/** What the browser tells of a machine before anything is drawn. */
export interface Machine { /** GB, rounded to a power of two; Chrome and Edge only */ memory?: number; /** threads of the processor */ cores?: number; /** the processor draws, there is no graphics card */ software?: boolean; /** as WebGPU or WebGL names it */ card?: string }

/** The most a machine may have, however fast it draws: shapes alone take 300, 500, 900 and 1600 MB (`BUDGET` in src/gpu/index.ts), and most laptops share their memory with the card. */
export function most({ memory, software }: Machine): Quality {
  if (software) return 'low'; if (memory === undefined) return 'high'; return memory <= 4 ? 'low' : memory <= 8 ? 'high' : 'ultra';
}
/** Where to begin measuring. Too low costs a second; too high could take a weak card half a minute, or down altogether. */
export function guess(m: Machine): Quality {
  const card = m.card?.toLowerCase() ?? '', strong = /nvidia|geforce|rtx|radeon rx|apple/.test(card), weak = /gen-?(7|8|9)|uhd|hd graphics|mali|adreno|powervr|videocore/.test(card);
  return lesser(most(m), weak || (m.cores ?? 8) <= 4 ? 'low' : strong ? 'high' : 'medium');
}

/** The next one down. */
export const below = (q: Quality): Quality => QUALITIES[Math.max(0, rank(q) - 1)];

/** One picture: milliseconds since the one before, on the page's thread, and on the card until it was done (null: not known). */
export interface Took { every: number; page: number; card: number | null }
/** The mean without the slowest fifth, which is whatever else the machine did for a moment. No single place in the row will do: pictures that come after 17 and 50 ms by turns are 30 a second, not 60. */
const usual = (l: number[]) => { const s = [...l].sort((a, b) => a - b).slice(0, Math.ceil(l.length * 0.8)); return s.reduce((a, b) => a + b, 0) / s.length; };
/**
 * Milliseconds a picture costs. Pictures come no more often than the screen shows them, so their distance tells nothing of a fast machine; there it is what page and card need, which work side by side.
 * On a slow one the card's time holds waiting for the pictures before, and the distance is the truth: the smaller of the two is right for both.
 */
export function cost(l: readonly Took[]): number {
  const card = l.flatMap((t) => (t.card === null ? [] : [t.card])), every = usual(l.map((t) => t.every)); return card.length < 5 ? every : Math.min(every, Math.max(usual(l.map((t) => t.page)), usual(card)));
}

/** What one picture costs by quality, medium being 1. A rough guess, for it differs from card to card, and it only says where to look next: that quality is measured, too. */
export const COST: Record<Quality, number> = { low: 0.6, medium: 1, high: 1.35, ultra: 1.7 };
/** Milliseconds a picture may take: 30 a second. Looks go before smoothness here, and the drawn size (`size`) gives way as well. */
export const ENOUGH = 33;
/** The best quality that a picture of `ms` at quality `at` lets hope for. Going up has to leave some room, or it would go down again. */
export function better(ms: number, at: Quality, top: Quality): Quality {
  return [...QUALITIES].reverse().find((q) => rank(q) <= rank(top) && (ms * COST[q]) / COST[at] <= (rank(q) > rank(at) ? 0.8 : 1) * ENOUGH) ?? 'low';
}

const SETTLES = 12, PICTURES = 40, LONG = 1500, HITCH = 1000, BAD = 100, BEARABLE = 50;
/** Goes from quality to quality until one fits. It never comes back to one that was too slow, so it ends after four at most. */
export class Fitting {
  done = false; /** What each quality cost, for whoever looks into it. */ readonly seen: [Quality, number][] = []; /** Those found too slow. */ private slow: [Quality, number][] = []; private l: Took[] = []; private early = false; private skip = SETTLES; private ms = 0; private good: Quality | null = null; private top: Quality;
  constructor(m: Machine, public at: Quality = guess(m)) { this.top = most(m); }
  /** Takes in one picture; true when `at` has changed or is found. While the place is still being made (not `ready`) the machine is busy with that and there is less to draw: only a very slow picture counts then, and it is not held against the quality later on. */
  add(t: Took, ready = true): boolean {
    // The first pictures of a quality are slow for things being made; a hidden page draws none for a while.
    if (this.done || t.every > HITCH) return false; if (this.skip > 0) { this.skip--; return false; }
    this.l.push(t); this.ms += t.every; this.early ||= !ready; if (this.ms < LONG || (this.l.length < PICTURES && this.ms < LONG * 4)) return false;
    const ms = cost(this.l), { at, early } = this; this.l = []; this.ms = 0; this.early = false; if (early && (ms <= BAD || at === 'low')) return false; this.skip = SETTLES; this.seen.push([at, ms]);
    if (early) { this.at = better(ms, at, below(at)); return true; }
    if (ms > ENOUGH) {
      // Hardly faster than a better quality was: then it is not the card that is slow, and the poorer picture would be for nothing. Where even that is a stutter, Low is tried all the same.
      const same = this.slow.filter(([, was]) => ms > was * 0.8).map(([q]) => q).sort((a, b) => rank(b) - rank(a))[0];
      if (at === 'low' || (same && ms <= BEARABLE)) { if (same) this.at = same; this.done = true; return true; }
      this.slow.push([at, ms]); this.top = below(at); this.at = better(ms, at, this.top); if (this.good && rank(this.at) <= rank(this.good)) { this.at = this.good; this.done = true; } return true;
    }
    this.good = at; const next = better(ms, at, this.top);
    if (rank(next) > rank(at)) this.at = next; else this.done = true; return true;
  }
}

/** How small the picture may be drawn, in points a side of the screen's: on Low there is nothing else left to give up. */
export const SMALLEST: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 0.75, ultra: 0.75 };
/** The drawn size after a while at `fps`: smaller when pictures come too slowly, larger again when there is room. */
export function size(fps: number, now: number, quality: Quality, largest: number): number {
  const [slow, fast] = quality === 'ultra' ? [27, 40] : [45, 57], next = fps < slow ? now * 0.85 : fps > fast ? now * 1.08 : now;
  const to = Math.max(Math.min(SMALLEST[quality], largest), Math.min(largest, next)); return Math.abs(to - now) < 0.02 ? now : to;
}
