// Leaves and needles, drawn once at start-up into one texture strip, with a second strip for the way each leaf faces.
// The two bark columns are only for pictures of distant trees; close trunks use the bark in textures.ts.
import * as THREE from 'three';
import { CELL, twigShape, type Twig } from './crowns';

export function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const COLUMNS = 8;
/** From `single` on three columns with one leaf or shoot of each kind of twig, from `unit` on three with whole twigs: four cells each, see `CELL` in crowns.ts. */
export const COLUMN = { single: 0, unit: 3, bark: 6, birchBark: 7 };
export const SIZE = 1024;

/** Columns in the strip of directions, which has no bark. */
export const LEAFY = 6;

type Pen = CanvasRenderingContext2D;
/** The columns `single` and `unit`: one leaf of birch and maple with its true outline, one shoot of pine and spruce, and below them a picture of each whole twig, put together from these like its mesh. */
function twigs(g: Pen, g2: Pen, c: HTMLCanvasElement, facing: (x: number, y: number) => string, grey: (k: number, warm?: number) => string) {
  const H = SIZE / 2, corner = (column: number, t: Twig) => [(column + (CELL[t] >> 2)) * SIZE + (CELL[t] % 2) * H, CELL[t] % 4 < 2 ? 0 : H] as const;
  /** Draw in both pictures, in units of the cell: x from -0.5 to 0.5, y up from 0 to 1. */
  const both = (t: Twig, draw: (p: Pen, tilt: boolean) => void) => { const [x, y] = corner(COLUMN.single, t); for (const [p, tilt] of [[g, false], [g2, true]] as const) { p.save(); p.beginPath(); p.rect(x, y, H, H); p.clip(); p.translate(x + H / 2, y + H); p.scale(H, -H); p.lineCap = 'round'; draw(p, tilt); p.restore(); } };
  const outline = (p: Pen, half: number[][], s: number) => { p.beginPath(); half.forEach(([x, y], i) => (i ? p.lineTo(s * x, y) : p.moveTo(0, y))); p.closePath(); };
  const blade = (t: Twig, half: number[][], ribs: number[][][], thick: number) => both(t, (p, tilt) => {
    for (const s of [-1, 1]) {
      p.fillStyle = tilt ? facing(s * 0.30, 0.1) : grey(s > 0 ? 0.80 : 0.74); outline(p, half, s); p.fill(); p.save(); p.clip();
      // Between the veins the blade bulges a little: light on one side of each, dark on the other.
      for (const [i, [a, b]] of ribs.entries()) for (const k of tilt ? [-1, 1] : [-1, 1, 0]) { p.strokeStyle = tilt ? facing(s * 0.30, k * 0.36) : k ? grey(k > 0 ? 0.84 : 0.70) : grey(0.93, 0.03); p.lineWidth = k ? thick * 5 : thick * (i ? 0.7 : 1); p.beginPath(); p.moveTo(s * a[0], a[1] + k * thick * 2.6); p.lineTo(s * b[0], b[1] + k * thick * 2.6); p.stroke(); }
      // The rim curls up a little and catches the light.
      p.strokeStyle = tilt ? facing(s * 0.75, 0.25) : grey(1.0, 0.03); p.lineWidth = thick * 2.6; outline(p, half, s); p.stroke();
      p.restore();
    }
    if (!tilt) { p.strokeStyle = grey(0.95, 0.04); p.lineWidth = thick * 1.5; p.beginPath(); p.moveTo(0, 0); p.lineTo(0, 0.93); p.stroke(); }
  });
  {
    // Birch: a triangle with a drawn-out tip and doubly toothed sides, inside the kite that carries it.
    const half: number[][] = [[0, 0.045]], n = 26, kite = (y: number) => (y < 0.36 ? y / 0.36 : (1 - y) / 0.64) * 0.5;
    for (let i = 0; i <= n; i++) { const y = 0.09 + 0.89 * (i / n), tooth = i % 2 ? 0.80 : 0.94 + (i % 6 === 0 ? 0.04 : 0); half.push([kite(y) * tooth * (y > 0.62 ? 0.80 + 0.2 * (1 - y) / 0.38 : 1), y - (i % 2 ? 0.006 : 0)]); }
    half.push([0, 0.995]); blade('birch', half, Array.from({ length: 6 }, (_, i) => [[0, 0.13 + i * 0.115], [0.42 - i * 0.045, 0.33 + i * 0.125]]), 0.010);
  }
  // Maple: five lobes with a few long teeth, round bays between them.
  blade('maple', [[0, 0.10], [0.10, 0.045], [0.21, 0.015], [0.22, 0.075], [0.33, 0.09], [0.30, 0.17], [0.215, 0.235], [0.33, 0.30], [0.415, 0.325], [0.495, 0.43], [0.44, 0.455], [0.455, 0.545], [0.385, 0.53], [0.375, 0.625], [0.27, 0.55], [0.165, 0.50], [0.155, 0.56], [0.20, 0.68], [0.265, 0.72], [0.195, 0.765], [0.17, 0.85], [0.095, 0.845], [0, 0.995]],
    [[[0, 0.10], [0.46, 0.50]], [[0, 0.10], [0.28, 0.07]], [[0.0, 0.42], [0.20, 0.70]], [[0.20, 0.27], [0.42, 0.36]], [[0.24, 0.31], [0.37, 0.60]], [[0, 0.60], [0.15, 0.83]]], 0.009);
  /** An outline with teeth: `n` of them up each side, `d` deep. */
  const toothed = (half: number[][], n: number, d: number) => { const p = new THREE.SplineCurve(half.map(([x, y]) => new THREE.Vector2(x, y))), out: number[][] = []; for (let i = 0; i <= n * 2; i++) { const q = p.getPoint(i / (n * 2)); out.push([Math.max(0, Math.min(0.5, q.x * (i % 2 ? 1 : 1 - d))), Math.max(0, Math.min(0.995, q.y - (i % 2 ? 0 : d * 0.08)))]); } out[0][0] = out[out.length - 1][0] = 0; return out; };
  /** Veins on one side: `n`, from the lowest to the highest, how steep, how long. */
  const veins = (n: number, from: number, to: number, steep: number, long: number) => Array.from({ length: n }, (_, i) => { const y = from + ((to - from) * i) / (n - 1), l = long * (1 - 0.6 * (i / n) ** 2); return [[0, y], [l, y + l * steep]]; });
  blade('linden', toothed([[0, 0.13], [0.12, 0.04], [0.30, 0.04], [0.45, 0.17], [0.49, 0.36], [0.42, 0.57], [0.26, 0.75], [0.09, 0.88], [0, 0.99]], 20, 0.07), [[[0, 0.13], [0.40, 0.12]], [[0, 0.14], [0.46, 0.38]], ...veins(4, 0.30, 0.70, 0.75, 0.38)], 0.009);
  blade('aspen', toothed([[0, 0.10], [0.20, 0.09], [0.40, 0.21], [0.49, 0.41], [0.46, 0.62], [0.31, 0.81], [0.12, 0.92], [0, 0.98]], 8, 0.11), [[[0, 0.11], [0.44, 0.34]], ...veins(4, 0.24, 0.70, 0.65, 0.38)], 0.009);
  blade('oak', [[0, 0.03], [0.05, 0.05], [0.09, 0.15], [0.21, 0.19], [0.25, 0.26], [0.16, 0.33], [0.20, 0.38], [0.36, 0.41], [0.41, 0.50], [0.27, 0.55], [0.30, 0.60], [0.46, 0.65], [0.48, 0.75], [0.31, 0.76], [0.31, 0.82], [0.34, 0.90], [0.20, 0.95], [0.10, 0.93], [0, 0.99]], [[[0, 0.10], [0.20, 0.23]], [[0, 0.26], [0.36, 0.46]], [[0, 0.44], [0.43, 0.70]], [[0, 0.62], [0.30, 0.88]]], 0.010);
  blade('alder', toothed([[0, 0.05], [0.13, 0.13], [0.34, 0.34], [0.47, 0.58], [0.46, 0.80], [0.30, 0.94], [0.12, 0.98], [0, 0.90]], 17, 0.09), veins(6, 0.16, 0.76, 0.62, 0.42), 0.010);
  blade('willow', toothed([[0, 0.02], [0.16, 0.10], [0.40, 0.30], [0.48, 0.52], [0.40, 0.72], [0.18, 0.90], [0, 0.995]], 24, 0.05), veins(8, 0.10, 0.80, 0.28, 0.40), 0.007);
  blade('oval', toothed([[0, 0.05], [0.20, 0.09], [0.42, 0.28], [0.49, 0.50], [0.43, 0.70], [0.22, 0.89], [0, 0.99]], 18, 0.08), veins(6, 0.14, 0.74, 0.55, 0.42), 0.009);
  // Rowan: seven pairs of toothed leaflets and one at the end; the cell is twice as long as it is wide in nature.
  both('rowan', (p, tilt) => {
    if (!tilt) { p.strokeStyle = grey(0.62, 0.06); p.lineWidth = 0.016; p.beginPath(); p.moveTo(0, 0); p.lineTo(0, 0.86); p.stroke(); }
    for (let i = 0; i < 15; i++) {
      const end = i === 14, s = end ? 0 : i % 2 ? 1 : -1, y = end ? 0.80 : 0.17 + 0.092 * (i >> 1), long = (end ? 0.19 : 0.47 * (1 - 0.35 * Math.abs((i >> 1) - 3) / 3.5)), k = 0.70 + 0.24 * ((i * 37) % 7) / 7;
      p.save(); p.translate(0, y); if (!end) p.transform(s, 0.32, 0, 1, 0, 0); else p.rotate(Math.PI / 2);
      for (const h of [-1, 1]) { p.fillStyle = tilt ? facing(s * 0.2, h * 0.45) : grey(k * (h > 0 ? 1.08 : 0.90)); p.beginPath(); p.moveTo(0.01, 0); for (let q = 1; q <= 9; q++) p.lineTo(long * (q / 9.5), h * 0.043 * Math.sin(Math.PI * (q / 9.5) ** 0.85) * (q % 2 ? 1 : 0.84)); p.lineTo(long, 0); p.closePath(); p.fill(); }
      if (!tilt) { p.strokeStyle = grey(0.97, 0.04); p.lineWidth = 0.006; p.beginPath(); p.moveTo(0, 0); p.lineTo(long * 0.9, 0); p.stroke(); } p.restore();
    }
  });
  // Shoots, measured in mm: how long and wide the cell is there.
  const shoot = (t: Twig, long: number, wide: number, n: number, needle: number, open: number, thick: number) => both(t, (p, tilt) => {
    p.scale(1 / wide, 1 / long);
    if (!tilt) { p.strokeStyle = grey(0.40, 0.09); p.lineWidth = thick * 1.9; p.beginPath(); p.moveTo(0, 0); p.lineTo(0, long * 0.86); p.stroke(); }
    const q = rng(71 + CELL[t]); for (let i = 0; i < n; i++) {
      const u = 0.02 + 0.86 * (i / n), side = i % 2 ? 1 : -1, a = side * open * (0.35 + 0.85 * q()) * (1 - 0.55 * u ** 3), l = needle * (0.75 + 0.35 * q()) * (u > 0.8 ? 0.85 : 1), t1 = (q() - 0.5) * 1.4, t2 = (q() - 0.5) * 0.8, k = (0.50 + 0.40 * q()) * (0.86 + 0.2 * u), bow = side * l * 0.08, y = u * long;
      p.strokeStyle = tilt ? facing(t1, t2) : grey(k, 0.01); p.lineWidth = thick; p.beginPath(); p.moveTo(0, y); p.quadraticCurveTo(Math.sin(a) * l * 0.5 + bow, y + Math.cos(a) * l * 0.5, Math.sin(a) * l, Math.min(long * 0.995, y + Math.cos(a) * l)); p.stroke();
    }
  });
  shoot('pine', 200, 130, 92, 62, 0.98, 1.9); shoot('spruce', 170, 48, 210, 19, 0.86, 1.9);

  // Whole twigs, from the back to the front.
  const one = document.createElement('canvas'); one.width = one.height = H; const o = one.getContext('2d')!;
  for (const t of Object.keys(CELL) as Twig[]) {
    const { blades, stems } = twigShape(t), [x0, y0] = corner(COLUMN.unit, t), [sx, sy] = corner(COLUMN.single, t);
    for (const p of [g, g2]) { p.save(); p.beginPath(); p.rect(x0 + 3, y0 + 3, H - 6, H - 6); p.clip(); }
    const parts = [...stems.map((s) => ({ z: s.from.z, draw: () => { g.strokeStyle = grey(0.34, 0.06); g.lineWidth = Math.max(2, s.wide * H); g.beginPath(); g.moveTo(x0 + (0.5 + s.from.x) * H, y0 + (1 - s.from.y) * H); g.lineTo(x0 + (0.5 + s.to.x) * H, y0 + (1 - s.to.y) * H); g.stroke(); } })),
      ...blades.filter((b) => !b.more).map((b) => ({ z: b.at.z + b.y.z * b.long * 0.5, draw: () => {
        const x = b.y.clone().cross(b.z), up = b.z.z < 0 ? -1 : 1, ex = b.at.x - x.x * b.wide * 0.5 + b.y.x * b.long, ey = b.at.y - x.y * b.wide * 0.5 + b.y.y * b.long, dark = 1 - Math.min(1, b.tone * (0.80 + 0.22 * Math.abs(b.z.z)));
        for (const [p, look] of [[g, `rgba(0,0,0,${dark.toFixed(3)})`], [g2, facing(b.z.x * up, b.z.y * up)]] as const) {
          o.globalCompositeOperation = 'copy'; o.drawImage(c, sx, sy, H, H, 0, 0, H, H); o.globalCompositeOperation = 'source-atop'; o.fillStyle = look; o.fillRect(0, 0, H, H);
          p.save(); p.transform(x.x * b.wide, -x.y * b.wide, -b.y.x * b.long, b.y.y * b.long, x0 + (0.5 + ex) * H, y0 + (1 - ey) * H); p.drawImage(one, 0, 0); p.restore();
        }
      } }))];
    parts.sort((a, b) => a.z - b.z).forEach((q) => q.draw());
    g.restore(); g2.restore();
  }
}

export function foliageTexture(): { colour: THREE.DataTexture; facing: THREE.Texture } {
  const c = document.createElement('canvas');
  c.width = SIZE * COLUMNS; c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!, r = rng(42);
  // The same strokes again, in colours that say which way each leaf is tilted.
  const c2 = document.createElement('canvas'); c2.width = SIZE * LEAFY; c2.height = SIZE;
  const g2 = c2.getContext('2d')!; g2.fillStyle = 'rgb(128,128,255)'; g2.fillRect(0, 0, c2.width, c2.height);
  /** Tilted by x across and y up the picture, each -1 to 1. */
  const facing = (x: number, y: number) => `rgb(${Math.round(128 + 120 * Math.max(-1, Math.min(1, x)))},${Math.round(128 + 120 * Math.max(-1, Math.min(1, y)))},255)`;
  const grey = (k: number, warm = 0) => `rgb(${[k + warm, k + warm * 0.6, k - warm].map((v) => Math.max(0, Math.min(255, v * 255))).join()})`;

  twigs(g, g2, c, facing, grey);
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  // Bark, tiling up the trunk: furrows, and white birch with dark scars.
  // Tiling noise: `nu` by `nv` cells round and up the trunk.
  const field = (nu: number, nv: number) => {
    const at = Float32Array.from({ length: nu * nv }, r);
    return (u: number, v: number) => {
      const x = u * nu, y = v * nv, i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h);
      const i0 = ((i % nu) + nu) % nu, i1 = (i0 + 1) % nu, j0 = (((j % nv) + nv) % nv) * nu, j1 = ((((j + 1) % nv) + nv) % nv) * nu;
      return (at[j0 + i0] * (1 - a) + at[j0 + i1] * a) * (1 - b) + (at[j1 + i0] * (1 - a) + at[j1 + i1] * a) * b;
    };
  };
  const [flake, fibre, sand, patch, furrow] = [[60, 26], [260, 30], [420, 420], [5, 3], [34, 7]].map(([a, b]) => field(a, b));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE;
    const k = 0.30 + 0.34 * furrow(u, v) + 0.16 * flake(u, v) + (fibre(u, v) - 0.5) * 0.20 + (sand(u, v) - 0.5) * 0.10 + (patch(u, v) - 0.5) * 0.12;
    let o = (y * c.width + COLUMN.bark * SIZE + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255 * Math.min(1, Math.max(0.10, k * 1.12)); d[o + 3] = 255;
    o += SIZE * 4;
    d[o] = d[o + 1] = d[o + 2] = 255 * Math.min(1, 0.80 + (fibre(v, u) - 0.5) * 0.12 + (sand(u, v) - 0.5) * 0.10 + (patch(u, v) - 0.5) * 0.22); d[o + 3] = 255;
  }
  for (let i = 0; i < 120; i++) {
    const x = r() * SIZE, y = Math.floor(r() * (SIZE - 28)) + 12, l = 28 + r() * 180, h = 1.5 + r() ** 4 * 26;
    for (let v = -Math.ceil(h); v <= h; v++) for (let u = 0; u < l; u++) {
      const edge = Math.sin((u / l) * Math.PI) * h;
      if (Math.abs(v) > edge * (0.7 + 0.3 * r())) continue;
      const o = (Math.max(0, Math.min(SIZE - 1, y + v)) * c.width + COLUMN.birchBark * SIZE + ((x + u) | 0) % SIZE) * 4;
      d[o] = 48; d[o + 1] = 44; d[o + 2] = 40;
    }
  }
  // Give see-through pixels the leaves' own colour, or dark fringes appear when the texture shrinks.
  // The canvas counts rows from the top and the graphics card from the bottom, so flip as well.
  const flipped = new Uint8Array(d.length), row = c.width * 4;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 110) { d[i] = d[i + 1] = d[i + 2] = 168; }
  // The open sprays of spruce are mostly empty, and smaller copies mix that ground into them: with the light grey they turned pale. Their cells are filled with the mean colour of their own needles.
  for (const column of [COLUMN.single, COLUMN.unit]) {
    const H = SIZE / 2, x0 = (column + (CELL.spruce >> 2)) * SIZE + (CELL.spruce % 2) * H, y0 = CELL.spruce % 4 < 2 ? 0 : H, each = (f: (o: number) => void) => { for (let y = y0; y < y0 + H; y++) for (let x = x0; x < x0 + H; x++) f((y * c.width + x) * 4); };
    const sum = [0, 0, 0]; let n = 0; each((o) => { if (d[o + 3] >= 110) { n++; for (let k = 0; k < 3; k++) sum[k] += d[o + k]; } }); each((o) => { if (d[o + 3] < 110) for (let k = 0; k < 3; k++) d[o + k] = sum[k] / n; });
  }
  for (let y = 0; y < SIZE; y++) flipped.set(d.subarray(y * row, (y + 1) * row), (SIZE - 1 - y) * row);
  const t = new THREE.DataTexture(flipped, c.width, c.height, THREE.RGBAFormat);
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  const f = new THREE.CanvasTexture(c2);
  f.generateMipmaps = true; f.minFilter = THREE.LinearMipmapLinearFilter; f.anisotropy = 4;
  return { colour: t, facing: f };
}
