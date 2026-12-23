// Leaves, needles and bark, drawn once at start-up into one texture strip.
import * as THREE from 'three';

export function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const COLUMNS = 6;
export const COLUMN = { leaf: 0, birch: 1, spruce: 2, pine: 3, bark: 4, birchBark: 5 };
const SIZE = 512;

export function foliageTexture(): THREE.DataTexture {
  const c = document.createElement('canvas');
  c.width = SIZE * COLUMNS; c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!, r = rng(42);
  const grey = (k: number, warm = 0) => `rgb(${[k + warm, k + warm * 0.6, k - warm].map((v) => Math.max(0, Math.min(255, v * 255))).join()})`;

  /** One leaf: two halves shaded differently, a pale rib, and a stem. */
  const leaf = (x: number, y: number, a: number, l: number, w: number, k: number) => {
    g.save(); g.translate(x, y); g.rotate(a);
    for (const s of [-1, 1]) {
      g.fillStyle = grey(k * (s > 0 ? 1.06 : 0.88), 0.02 * r());
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, s * w, l * 0.7, s * w * 0.85, l, 0); g.closePath(); g.fill();
    }
    g.strokeStyle = grey(k * 1.18, 0.05); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.92, 0); g.stroke();
    g.restore();
  };
  /** A spray of twigs fanning out from the bottom middle, with leaves along them. */
  const spray = (col: number, twigs: number, l: number, w: number, step: number) => {
    const x0 = SIZE * (col + 0.5);
    for (let t = 0; t < twigs; t++) {
      let a = -Math.PI / 2 + ((t + 0.5) / twigs - 0.5) * 2.7 + (r() - 0.5) * 0.3, x = x0, y = SIZE * 0.80;
      const len = SIZE * (0.42 + 0.26 * r()) * (1 - 0.28 * Math.abs(a + Math.PI / 2)), n = Math.round(len / step);
      const bend = (r() - 0.5) * 0.05;
      for (let i = 0; i < n; i++) {
        const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
        g.strokeStyle = grey(0.42, 0.06); g.lineWidth = 3.2 * (1 - i / n) + 1; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny; a += bend;
        const size = l * (0.75 + 0.45 * r()), k = 0.62 + 0.34 * r();
        const side = i % 2 ? 1 : -1;
        leaf(x, y, a + side * (0.75 + 0.45 * r()), size, w * (size / l), k);
        if (r() < 0.55) leaf(x, y, a - side * (0.6 + 0.6 * r()), size * 0.85, w * 0.85, k * 0.86);
      }
      leaf(x, y, a, l, w, 0.95);
    }
  };
  spray(COLUMN.leaf, 9, 47, 15, 23);
  spray(COLUMN.birch, 9, 30, 11, 17);

  // A spruce branch seen from above: a stem with side twigs, thick with needles.
  const needles = (x0: number, y0: number, x1: number, y1: number, len: number, density: number, spread: number, k0: number) => {
    const d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
    g.strokeStyle = grey(0.36, 0.07); g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0; i < d * density; i++) {
      const t = i / (d * density), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, s = i % 2 ? 1 : -1, q = a + s * (spread + 0.35 * r()), l = len * (0.75 + 0.4 * r());
      g.strokeStyle = grey(k0 * (0.72 + 0.5 * r()) + t * 0.12); g.lineWidth = 2.1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l); g.stroke();
    }
  };
  {
    const x = SIZE * (COLUMN.spruce + 0.5), top = 14, bottom = SIZE - 4;
    for (let i = 0; i < 17; i++) {
      const t = i / 17, y = bottom - 14 - t * (bottom - top - 40), l = SIZE * (0.40 * Math.sin(Math.PI * Math.min(1, 0.26 + t * 0.80)) + 0.05);
      for (const s of [-1, 1]) needles(x, y, x + s * l * (0.9 + 0.15 * r()), y - l * (0.62 + 0.2 * r()), 17, 0.42, 0.75, 0.66);
    }
    needles(x, bottom, x, top, 19, 0.5, 0.7, 0.72);
  }
  // Pine shoots: long needles bursting from twig ends.
  {
    const cx = SIZE * (COLUMN.pine + 0.5);
    for (let i = 0; i < 24; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * SIZE * 0.33, x = cx + Math.cos(a) * d, y = SIZE / 2 + Math.sin(a) * d, dir = a + (r() - 0.5) * 1.2, k = 0.55 + 0.32 * r();
      g.strokeStyle = grey(0.4, 0.09); g.lineWidth = 3.5; g.beginPath(); g.moveTo(cx + Math.cos(a) * d * 0.4, SIZE / 2 + Math.sin(a) * d * 0.4); g.lineTo(x, y); g.stroke();
      for (let n = 0; n < 78; n++) {
        const back = r() * 46, q = dir + (r() - 0.5) * 2.5, l = 34 + r() * 36, u = x - Math.cos(dir) * back, v = y - Math.sin(dir) * back;
        g.strokeStyle = grey(k * (0.75 + 0.55 * r()), 0.01); g.lineWidth = 1.7;
        g.beginPath(); g.moveTo(u, v); g.lineTo(u + Math.cos(q) * l, v + Math.sin(q) * l); g.stroke();
      }
    }
  }
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  // Bark, tiling up the trunk: furrowed plates, and white birch with dark scars.
  const wave = Array.from({ length: 24 }, () => [5 + Math.floor(r() * 24), Math.floor(r() * 15) - 7, r() * 6.283]);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = (x / SIZE) * 6.2832, v = (y / SIZE) * 6.2832;
    let n = 0;
    for (const [a, b, p] of wave) n += Math.sin(a * u * 1.0 + b * v + p + 0.8 * Math.sin(3 * v + p)) / 6;
    const ridge = 1 - Math.min(1, Math.abs(n) * 1.25), k = 0.80 - 0.42 * ridge ** 3 + 0.10 * Math.sin(n * 3) + (r() - 0.5) * 0.2;
    let o = (y * c.width + COLUMN.bark * SIZE + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = 255 * Math.max(0.16, k); d[o + 3] = 255;
    o += SIZE * 4;
    d[o] = d[o + 1] = d[o + 2] = 255 * (0.88 + (r() - 0.5) * 0.08 + n * 0.03); d[o + 3] = 255;
  }
  for (let i = 0; i < 95; i++) {
    const x = r() * SIZE, y = Math.floor(r() * (SIZE - 14)) + 6, l = 14 + r() * 90, h = 1 + r() ** 4 * 14;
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
  for (let y = 0; y < SIZE; y++) flipped.set(d.subarray(y * row, (y + 1) * row), (SIZE - 1 - y) * row);
  const t = new THREE.DataTexture(flipped, c.width, c.height, THREE.RGBAFormat);
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
