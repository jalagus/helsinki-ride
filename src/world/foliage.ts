// Leaves and needles, drawn once at start-up into one texture strip, with a second strip for the way each leaf faces.
// The two bark columns are only for pictures of distant trees; close trunks use the bark in textures.ts.
import * as THREE from 'three';

export function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const COLUMNS = 6;
export const COLUMN = { leaf: 0, birch: 1, spruce: 2, pine: 3, bark: 4, birchBark: 5 };
export const SIZE = 1024;

/** Columns in the strip of directions, which has no bark. */
export const LEAFY = 4;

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

  /** One leaf: two halves shaded differently, a pale rib, and a stem. */
  const leaf = (x: number, y: number, a: number, l: number, w: number, k: number) => {
    g.save(); g.translate(x, y); g.rotate(a); g2.save(); g2.translate(x, y); g2.rotate(a);
    const tx = (r() - 0.5) * 0.9, ty = (r() - 0.5) * 0.9;
    for (const s of [-1, 1]) {
      // The halves fold up from the rib. The canvas counts down, the strip up.
      g2.fillStyle = facing(tx + s * 0.5 * Math.sin(a), ty + s * 0.5 * Math.cos(a));
      g2.beginPath(); g2.moveTo(0, 0); g2.bezierCurveTo(l * 0.25, s * w, l * 0.7, s * w * 0.85, l, 0); g2.closePath(); g2.fill();
      g.fillStyle = grey(k * (s > 0 ? 1.06 : 0.88), 0.02 * r());
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.25, s * w, l * 0.7, s * w * 0.85, l, 0); g.closePath(); g.fill();
    }
    g.strokeStyle = grey(k * 1.18, 0.05); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.92, 0); g.stroke();
    g.restore(); g2.restore();
  };
  /** One twig with leaves at both sides, and smaller twigs of its own while `depth` lasts. */
  const twig = (x: number, y: number, a: number, len: number, l: number, w: number, step: number, depth: number) => {
    const n = Math.max(2, Math.round(len / step)), bend = (r() - 0.5) * 0.08, tone = 0.86 + 0.2 * r();
    for (let i = 0; i < n; i++) {
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      g.strokeStyle = grey(0.42, 0.06); g.lineWidth = (depth ? 4.5 : 2.2) * (1 - i / n) + 1; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      x = nx; y = ny; a += bend;
      const side = i % 2 ? 1 : -1;
      if (depth && i % 2 === 0 && i > 1) twig(x, y, a + side * (0.6 + 0.4 * r()), len * (0.42 - 0.22 * (i / n)), l, w, step, depth - 1);
      for (const s of [side, -side]) {
        if (r() < (s !== side ? 0.55 : 0.12)) continue;
        const size = l * (0.7 + 0.5 * r());
        leaf(x, y, a + s * (0.7 + 0.6 * r()), size, w * (size / l) * (0.7 + 0.4 * r()), tone * (0.60 + 0.34 * r()));
      }
    }
    leaf(x, y, a, l, w, 0.95);
  };
  /** A loose cluster of twigs with no outline of its own: ragged at the rim, open here and there. */
  const spray = (col: number, twigs: number, l: number, w: number, step: number) => {
    const cx = SIZE * (col + 0.5), cy = SIZE * 0.5, main = Array.from({ length: 5 }, () => [r() * 6.283, 0.22 + 0.16 * r()]);
    for (const [a, d] of main) { g.strokeStyle = grey(0.36, 0.06); g.lineWidth = 6; g.beginPath(); g.moveTo(cx, SIZE * 0.86); g.quadraticCurveTo(cx + 40 * Math.sin(a), cy + 60, cx + Math.cos(a) * d * SIZE, cy + Math.sin(a) * d * SIZE * 0.8); g.stroke(); }
    for (let t = 0; t < twigs; t++) {
      const a = t * 2.4 + r() * 0.5, d = Math.sqrt((t + 0.5) / twigs) * (0.72 + 0.36 * r()), x = cx + Math.cos(a) * d * SIZE * 0.36, y = cy + Math.sin(a) * d * SIZE * 0.36;
      // Outwards, and drooping a little.
      twig(x, y, Math.atan2(y - cy + 90, x - cx) + (r() - 0.5) * 1.5, SIZE * (0.07 + 0.09 * r()), l, w, step, 1);
    }
  };
  spray(COLUMN.leaf, 34, 46, 17, 24);
  spray(COLUMN.birch, 40, 31, 13, 20);

  /** One needle, round, so that it is lit from one side. */
  const needle = (x: number, y: number, q: number, l: number, wide: number, k: number) => {
    const u = x + Math.cos(q) * l, v = y + Math.sin(q) * l, t = (r() - 0.5) * 1.5;
    for (const [to, look] of [[g, grey(k, 0.01)], [g2, facing(t * Math.sin(q), t * Math.cos(q))]] as const) { to.strokeStyle = look; to.lineWidth = wide; to.beginPath(); to.moveTo(x, y); to.lineTo(u, v); to.stroke(); }
  };
  // A spruce branch seen from above: a stem with side twigs, thick with needles.
  const needles = (x0: number, y0: number, x1: number, y1: number, len: number, density: number, spread: number, k0: number) => {
    const d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
    g.strokeStyle = grey(0.36, 0.07); g.lineWidth = 2.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0; i < d * density; i++) {
      const t = i / (d * density), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, s = i % 2 ? 1 : -1, q = a + s * (spread + 0.35 * r()), l = len * (0.75 + 0.4 * r());
      // Old needles dark and dull, those of this spring pale at the tip of the shoot.
      needle(x, y, q, l, 1.9, k0 * (0.45 + 0.70 * r()) + t * t * 0.26);
    }
  };
  {
    // Side shoots with short ones of their own, never quite opposite and never the same length, so that it does not turn into a fern.
    const x = SIZE * (COLUMN.spruce + 0.5), top = 16, bottom = SIZE - 4;
    for (let y = bottom - 26; y > top + 60; y -= 34 + 34 * r()) {
      const t = (bottom - y) / (bottom - top), s = r() < 0.5 ? -1 : 1;
      for (const side of r() < 0.25 ? [s] : [s, -s]) {
        const long = SIZE * (0.40 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.80)) ** 0.8 + 0.05) * (0.45 + 0.62 * r()), bent = (r() - 0.5) * 0.5; let a = -Math.PI / 2 + side * (0.98 - 0.30 * t + 0.34 * (r() - 0.5)), px = x, py = y - 18 * r();
        const k = 0.50 + 0.26 * r(), parts = 5;
        for (let i = 0; i < parts; i++) {
          const qx = px + Math.cos(a) * long / parts, qy = py + Math.sin(a) * long / parts;
          for (const q of [-1, 1]) if (i && r() < 0.86) { const b = a + q * (0.60 + 0.35 * r()), len = (0.30 * long * (1 - i / parts) + 20) * (0.5 + 0.8 * r()); needles(px, py, px + Math.cos(b) * len, py + Math.sin(b) * len, 15, 0.42, 0.72, k * (0.86 + 0.30 * r())); }
          needles(px, py, qx, qy, 16, 0.46, 0.74, k * (1 + 0.05 * i)); px = qx; py = qy; a += bent / parts - side * 0.03;
        }
      }
    }
    needles(x, bottom, x, top, 16, 0.8, 0.66, 0.66);
  }
  // Pine: a few forked twigs, each ending in brushes of long needles with sky between them.
  {
    const cx = SIZE * (COLUMN.pine + 0.5), cy = SIZE / 2;
    const shoot = (x: number, y: number, dir: number, len: number) => {
      const bend = (r() - 0.5) * 0.9, k = 0.50 + 0.26 * r(), n = Math.round(len * 0.55), at = (t: number) => { const a = dir + bend * t; return [x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a]; };
      g.strokeStyle = grey(0.42, 0.10); g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); for (let t = 0.1; t <= 1; t += 0.1) g.lineTo(at(t)[0], at(t)[1]); g.stroke();
      // Older needles stand out from the twig, the youngest point ahead. Some are short, some reach far out: a brush, not a leaf.
      for (let i = 0; i < n; i++) {
        const t = 0.05 + 0.95 * (i / n), [u, v, a] = at(t), side = i % 2 ? 1 : -1, open = (1.30 - 0.85 * t ** 2) * (0.25 + 0.85 * r());
        needle(u, v, a + side * open, (50 + 75 * r()) * (1 - 0.15 * t), 2.3, k * (0.42 + 0.80 * r()) + 0.16 * t);
      }
    };
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4 + (r() - 0.5) * 0.7, d = SIZE * (0.03 + 0.27 * Math.sqrt((i + 0.5) / 11)), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      g.strokeStyle = grey(0.38, 0.09); g.lineWidth = 6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
      for (const s of i % 3 ? [-0.55, 0.6] : [-0.95, 0, 0.9]) shoot(x, y, a + s + (r() - 0.5) * 0.6, SIZE * (0.08 + 0.09 * r()));
    }
  }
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
