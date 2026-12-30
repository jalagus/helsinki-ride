// Materials that look the same in every block are one and the same: the graphics card is told about each only once, which takes most of the time of a picture otherwise.
let made = new Map<string, unknown>();
/** What `make` makes, but only the first time in a world. `key` tells apart whatever looks different. Nobody may change it afterwards for one place alone. */
export function pooled<T>(key: string, make: () => T): T { const had = made.get(key); if (had !== undefined) return had as T; const m = make(); made.set(key, m); return m; }
/** Whether others use this as well. */
export const isPooled = (m: unknown) => [...made.values()].some((v) => v === m || (Array.isArray(v) && v.includes(m)));
/** A new world begins with none, as its light is built into its materials. */
export function emptyPool() { made = new Map(); }
