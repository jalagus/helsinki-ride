// The overview map, painted from the 1 m surface grid.
import type { MapData } from '../world/data';
import { SOLID, SOLID_COLOUR, SURFACE_COLOURS, WATER, WATER_COLOUR } from '../world/surfaces';

/** Metres per pixel of the image. */
export const MAP_SCALE = 2;

export function mapImage(data: MapData): HTMLCanvasElement {
  const n = 2 * data.world.half, size = n / MAP_SCALE;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!, img = g.createImageData(size, size);
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const colours = SURFACE_COLOURS.map(rgb), water = rgb(WATER_COLOUR), solid = rgb(SOLID_COLOUR);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0];
    for (let k = 0; k < MAP_SCALE * MAP_SCALE; k++) {
      const s = data.surface[(y * MAP_SCALE + Math.floor(k / MAP_SCALE)) * n + x * MAP_SCALE + (k % MAP_SCALE)];
      const q = s === WATER ? water : s & SOLID ? solid : colours[s];
      for (let i = 0; i < 3; i++) sum[i] += q[i];
    }
    const o = (y * size + x) * 4;
    for (let i = 0; i < 3; i++) img.data[o + i] = sum[i] / (MAP_SCALE * MAP_SCALE);
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const at = (v: number) => (v + data.world.half) / MAP_SCALE;
  g.fillStyle = SURFACE_COLOURS[1];
  for (const b of data.world.bridges) { g.beginPath(); b.o.forEach(([x, z]) => g.lineTo(at(x), at(z))); g.fill(); }
  g.fillStyle = SURFACE_COLOURS[15];
  for (const p of data.world.piers) { g.beginPath(); p.forEach(([x, z]) => g.lineTo(at(x), at(z))); g.fill(); }
  return c;
}
