// Bridges that have a model of their own in `bridges.ts`: where they are and what the rules must leave out for them. Only facts here, so that the terrain, the drawing by rule and the tests can all ask.
// Places are in the metres of the islands' map; the same bridge is found in Lauttasaari's map as well, if it lies there too.
import type { Bridge } from '../data';
import { areaOf, carried } from '../crossings';

export type SpanId = 'laukkaluoto' | 'liljasaari' | 'mustasaari' | 'mustasaari-south' | 'kaskisaari' | 'kuusisaari' | 'lehtisaari';
export interface Span {
  id: SpanId;
  /** Its middle. */
  x: number; z: number;
  /** All of it is made by hand but the ends on land, or only what stands along its sides. */
  whole: boolean;
}
export const SPANS: Span[] = [
  { id: 'laukkaluoto', x: 301.7, z: 1063.7, whole: true },
  { id: 'liljasaari', x: -206.3, z: -262, whole: true },
  { id: 'mustasaari', x: 446.2, z: 846.4, whole: true },
  { id: 'mustasaari-south', x: 707.1, z: 1104.4, whole: true },
  { id: 'kaskisaari', x: 100.3, z: 781.5, whole: false },
  { id: 'kuusisaari', x: 885.6, z: -727.1, whole: false },
  { id: 'lehtisaari', x: -54, z: -201.7, whole: false },
];
/** Past each end of a bridge its deck goes on for this many metres, down to the road. */
export const REACH = 5;

/** The model that belongs to a bridge of a map, if it has one. */
export function spanOf(b: Pick<Bridge, 'p' | 'own'>, world: { area?: string }): Span | undefined {
  if (b.own || !b.p.length) return undefined;
  const [ax, az] = b.p[0], [bx, bz] = b.p[b.p.length - 1], area = areaOf(world);
  return SPANS.find((s) => { const [x, z] = carried('kuusisaari', area, s.x, s.z); return Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) < 4; });
}

/** Panels that go on along the road beyond the ends of Laukkaluoto's bridge: from and to, in metres along it from its southern end, and to which side (1 is west). */
export const PANELS: [from: number, to: number, side: 1 | -1][] = [[-10.5, -2.2, 1], [-8.4, -2.2, -1], [86.4, 92.6, 1], [86.4, 92.6, -1]];
export const HALF_WIDE = 2.17;
const A = [295.29, 1105.26], B = [308.12, 1022.14], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
/** The same as lines that stop people, for either map. */
export const panelLines = (area: 'lauttasaari' | 'kuusisaari'): [number, number][][] => PANELS.map(([s0, s1, side]) => [s0, s1].map((s) => {
  const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; return carried('kuusisaari', area, A[0] + u[0] * s + u[1] * side * HALF_WIDE, A[1] + u[1] * s - u[0] * side * HALF_WIDE);
}));

type P = [number, number];
/** The long direction of an outline: that of its longest side. */
export function lie(ring: P[]): { ux: number; uz: number; s0: number; s1: number; o0: number; o1: number } {
  let most = 0, ux = 1, uz = 0; ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az); if (l > most) { most = l; ux = (bx - ax) / l; uz = (bz - az) / l; } });
  const s = ring.map(([x, z]) => x * ux + z * uz), o = ring.map(([x, z]) => x * uz - z * ux); return { ux, uz, s0: Math.min(...s), s1: Math.max(...s), o0: Math.min(...o), o1: Math.max(...o) };
}
/** Where a line across the outline, `s` along it, is inside. */
export function across(ring: P[], ux: number, uz: number, s: number): P[] {
  const hits: number[] = [];
  ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], a = ax * ux + az * uz - s, b = bx * ux + bz * uz - s; if (a > 0 === b > 0) return; const t = a / (a - b); hits.push((ax + (bx - ax) * t) * uz - (az + (bz - az) * t) * ux); });
  hits.sort((p, q) => p - q); return Array.from({ length: hits.length >> 1 }, (_, k): P => [hits[2 * k], hits[2 * k + 1]]);
}
