// Long work in parts. A block is worked on for a few milliseconds of every frame, and may pause at every `yield`; tests and tools do it in one go.
/** Work that ends with a T. It must leave nothing half set at a `yield`: other things are drawn in between. */
/** What it yields says nothing, or `true` where it waits for something done elsewhere. */
export type Parts<T = void> = Generator<undefined | true, T, void>;
export function finish<T>(work: Parts<T>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }
/** A constructor cannot pause: with one of these it leaves the rest of its work to whoever made the thing, who has to do `rest` before using it. */
export interface Later { rest?: Parts }
export function begin(work: Parts, later?: Later) { if (later) later.rest = work; else finish(work); }
