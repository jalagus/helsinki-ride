// Long work in parts. While the loading screen is up it is done in one go; an area that is built during a ride is worked on for a few milliseconds of every frame, and may pause at every `yield`.
/** Work that ends with a T. It must leave nothing half set at a `yield`: other things are drawn in between. */
export type Parts<T = void> = Generator<undefined, T, void>;
export function finish<T>(work: Parts<T>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }
/** A constructor cannot pause: with one of these it leaves the rest of its work to whoever made the thing, who has to do `rest` before using it. */
export interface Later { rest?: Parts }
export function begin(work: Parts, later?: Later) { if (later) later.rest = work; else finish(work); }
