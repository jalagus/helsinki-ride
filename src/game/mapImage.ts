// The overview map: one picture of the whole world, painted from the rough one, and a coarser one of the land round about, paler because nobody can ride there.
import { BEYOND, type Sketch } from '../world/sketch';
import { SOLID, SOLID_COLOUR, SURFACE_COLOURS, WATER, WATER_COLOUR } from '../world/surfaces';

export const SEA = WATER_COLOUR, AFAR = '#7f97a0', HOUSE = SOLID_COLOUR;
/** A picture and the rectangle of the world that it shows, in metres. */
export interface Sheet { image: HTMLCanvasElement; x: number; z: number; wide: number; high: number }
export interface WorldMap { near: Sheet; far: Sheet; /** Land just beyond the edge. */ land: Sheet }

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function painted(w: number, h: number, colour: (k: number) => number[] | null): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, img = g.createImageData(w, h);
  for (let k = 0; k < w * h; k++) { const q = colour(k); if (!q) continue; img.data[k * 4] = q[0]; img.data[k * 4 + 1] = q[1]; img.data[k * 4 + 2] = q[2]; img.data[k * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); return c;
}
/** Metres over which the map fades out at the edge of the world. */
const FADES = 70;
/** Cells from each cell to the nearest one that `is`, 0 on it; the rim of the picture does not count. */
function distances(w: number, h: number, is: (k: number) => boolean): Float32Array {
  const d = Float32Array.from({ length: w * h }, (_, k) => (is(k) ? 0 : 1e6)), step = (k: number, x: number, z: number, a: number, b: number) => { if (x + a >= 0 && x + a < w && z + b >= 0 && z + b < h) d[k] = Math.min(d[k], d[k + b * w + a] + (a && b ? 1.414 : 1)); };
  for (let z = 0, k = 0; z < h; z++) for (let x = 0; x < w; x++, k++) { step(k, x, z, -1, 0); step(k, x, z, 0, -1); step(k, x, z, -1, -1); step(k, x, z, 1, -1); }
  for (let z = h - 1, k = w * h - 1; z >= 0; z--) for (let x = w - 1; x >= 0; x--, k--) { step(k, x, z, 1, 0); step(k, x, z, 0, 1); step(k, x, z, 1, 1); step(k, x, z, -1, 1); }
  return d;
}
/** Coarse cells as land with a smooth outline: evened out first, which closes the pinholes, and then drawn finer than they are. */
function outline(w: number, h: number, land: (k: number) => boolean, colour: number[], by = 4): HTMLCanvasElement {
  let m = Float32Array.from({ length: w * h }, (_, k) => +land(k)); const at = (x: number, z: number) => m[Math.max(0, Math.min(h - 1, z)) * w + Math.max(0, Math.min(w - 1, x))];
  for (let n = 0; n < 2; n++) m = m.map((v, k) => { const x = k % w, z = (k - x) / w; return v / 4 + (at(x - 1, z) + at(x + 1, z) + at(x, z - 1) + at(x, z + 1)) / 8 + (at(x - 1, z - 1) + at(x + 1, z - 1) + at(x - 1, z + 1) + at(x + 1, z + 1)) / 16; });
  const c = document.createElement('canvas'); c.width = w * by; c.height = h * by; const g = c.getContext('2d')!, img = g.createImageData(c.width, c.height);
  for (let j = 0, k = 0; j < c.height; j++) for (let i = 0; i < c.width; i++, k += 4) {
    const u = (i + 0.5) / by - 0.5, v = (j + 0.5) / by - 0.5, x = Math.floor(u), z = Math.floor(v), s = u - x, t = v - z, q = (at(x, z) * (1 - s) + at(x + 1, z) * s) * (1 - t) + (at(x, z + 1) * (1 - s) + at(x + 1, z + 1) * s) * t;
    img.data[k] = colour[0]; img.data[k + 1] = colour[1]; img.data[k + 2] = colour[2]; img.data[k + 3] = 255 * Math.max(0, Math.min(1, (q - 0.34) * 8));
  }
  g.putImageData(img, 0, 0); return c;
}
/** The ground of a drawing in the colours of the map, with its bridges. */
function ground(s: Sketch): HTMLCanvasElement {
  const colours = SURFACE_COLOURS.map(rgb), water = rgb(WATER_COLOUR), solid = rgb(SOLID_COLOUR), c = painted(s.gw, s.gh, (k) => { const c = s.ground[k]; return c === BEYOND ? null : c === WATER ? water : c & SOLID ? solid : colours[c]; }), g = c.getContext('2d')!;
  for (const b of s.bridges) { g.fillStyle = SURFACE_COLOURS[1]; g.beginPath(); b.o.forEach(([x, z]) => g.lineTo((x - s.x) / s.fine, (z - s.z) / s.fine)); g.fill(); } return c;
}
const made = new WeakMap<Sketch, WorldMap>();
export function mapImage(s: Sketch): WorldMap {
  const was = made.get(s); if (was) return was;
  const afar = rgb(AFAR), { far: f } = s, near = ground(s), g = near.getContext('2d')!;
  // Towards the edge of the world it fades into the land beyond, instead of ending in a cut.
  const edge = distances(s.gw, s.gh, (k) => s.ground[k] === BEYOND), img = g.getImageData(0, 0, s.gw, s.gh); for (let k = 0; k < edge.length; k++) img.data[k * 4 + 3] *= Math.min(1, (edge[k] * s.fine) / FADES); g.putImageData(img, 0, 0);
  const map: WorldMap = { near: { image: near, x: s.x, z: s.z, wide: s.wide, high: s.high }, far: { image: outline(f.w, f.h, (k) => !!s.cover[k], afar), x: f.x - f.step / 2, z: f.z - f.step / 2, wide: f.w * f.step, high: f.h * f.step },
    land: { image: outline(s.hw, s.hh, (k) => s.heights[k] > 0, afar), x: s.x - s.coarse / 2, z: s.z - s.coarse / 2, wide: s.hw * s.coarse, high: s.hh * s.coarse } };
  made.set(s, map); return map;
}
const tiles = new WeakMap<Sketch, Sheet>();
/** A fine square as a picture, made when somebody looks at it. */
export function tileImage(t: Sketch): Sheet { let m = tiles.get(t); if (!m) tiles.set(t, (m = { image: ground(t), x: t.x, z: t.z, wide: t.wide, high: t.high })); return m; }
/** Lay all of it on a canvas whose units are metres of the world, and the fine squares that are here on top. */
export function drawMap(g: CanvasRenderingContext2D, { near, far, land }: WorldMap, fine: Iterable<Sketch> = []) { for (const m of [far, land, near]) g.drawImage(m.image, m.x, m.z, m.wide, m.high); for (const t of fine) { const m = tileImage(t); g.drawImage(m.image, m.x, m.z, m.wide, m.high); } }
