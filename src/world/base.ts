// Where the game's files are. The published page has relative links, and those of a worker would start from its own script, which lies one folder further down.
const base = import.meta.env.BASE_URL, inWorker = typeof document === 'undefined' && typeof location !== 'undefined';
export const BASE = inWorker && base.startsWith('.') ? new URL('../', location.href).href : base;
