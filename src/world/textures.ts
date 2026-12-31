// Surface textures with real relief: stones, bricks, planks and so on, drawn
// by the graphics card at start-up. Each has colour, height, the direction it
// faces, roughness and how shaded its hollows are, and tiles without a seam.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Width and height covered in metres, and depth from the highest to the lowest point. */
export const LAYERS = {
  asphalt: [2, 2, 0.0065], cobble: [1.44, 1.44, 0.028], paver: [1.68, 1.68, 0.012], gravel: [1.6, 1.6, 0.018], turf: [1.8, 1.8, 0.022], litter: [2, 2, 0.03],
  rock: [5, 5, 0.17], sand: [4.2, 4.2, 0.052], planks: [2.24, 2.24, 0.016], granite: [1.2, 1.2, 0.004], brick: [2.16, 2.04, 0.012], render: [1.6, 1.6, 0.011],
  barkPine: [0.9, 1.8, 0.034], barkFlake: [0.7, 1.4, 0.0035], barkScale: [0.6, 0.9, 0.012], barkRidge: [0.8, 1.6, 0.026], barkBirch: [0.8, 1.2, 0.0045],
  smooth: [3, 3, 0.003], boards: [1.6, 3.2, 0.024], tiles: [2.4, 2.72, 0.055], felt: [3, 3, 0.006], seam: [2.4, 2.4, 0.03], pebble: [1.2, 1.2, 0.012],
} as const;
export type Layer = keyof typeof LAYERS;
const NAMES = Object.keys(LAYERS) as Layer[];
export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Layer, number>;
const COUNT = NAMES.length;

const PATTERNS = `
  varying vec2 vUv; uniform int uLayer; uniform vec2 uSpan;
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  /** Smooth noise that repeats after n cells. */
  float vn(vec2 uv, vec2 n, float s) {
    vec2 p = uv * n, i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h21(mod(i, n) + s), h21(mod(i + vec2(1, 0), n) + s), f.x), mix(h21(mod(i + vec2(0, 1), n) + s), h21(mod(i + 1.0, n) + s), f.x), f.y);
  }
  float fbm(vec2 uv, float n, float s) { return fbm2(uv, vec2(n), s); }
  /** The same with its own number of cells each way, for streaks. */
  float fba(vec2 uv, vec2 n, float s) { float a = 0.5, t = 0.0; for (int i = 0; i < 5; i++) { t += a * vn(uv, n, s + float(i) * 17.0); n *= 2.0; a *= 0.5; } return t / 0.96875; }
  /** Cells: distance to the centre, distance to the edge, random number. */
  vec3 cells(vec2 uv, vec2 n, float s, float loose) {
    vec2 p = uv * n, i = floor(p), f = fract(p), mr, mg; float md = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + 0.5 + loose * (h22(mod(i + g, n) + s) - 0.5) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
    float e = 9.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = mg + vec2(x, y), r = g + 0.5 + loose * (h22(mod(i + g, n) + s) - 0.5) - f; if (dot(mr - r, mr - r) > 1e-5) e = min(e, dot(0.5 * (mr + r), normalize(r - mr))); }
    return vec3(sqrt(md), e, h21(mod(i + mg, n) + s + 7.7));
  }
  /** Scattered stems or needles: how close the topmost one is, its random number, and its layer. */
  vec3 straws(vec2 uv, float n, float s, float len, float w) {
    vec2 p = uv * n, i = floor(p), f = fract(p); vec3 best = vec3(0.0);
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec2 g = vec2(x, y), id = mod(i + g, n) + s, r = h22(id); float a = h21(id + 3.1) * 6.2832, top = h21(id + 9.4);
      vec2 d = vec2(cos(a), sin(a)), q = f - g - r; float t = clamp(dot(q, d), -len, len), curve = (t * t / len - len * 0.3) * (r.x - 0.5) * 0.9;
      float k = 1.0 - abs(dot(q, vec2(-d.y, d.x)) - curve) / (w * (1.0 - 0.7 * abs(t) / len)); k *= step(abs(dot(q, d)), len);
      if (k > 0.0 && top > best.z) best = vec3(sqrt(k), h21(id + 5.5), top);
    }
    return best;
  }
  /** Old footprints: oval hollows lying every way, each with a low rim. Below 0 in the hollows. */
  float trodden(vec2 uv, float n, float s, float keep, float size) {
    vec2 p = uv * n, i = floor(p), f = fract(p); float t = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), id = mod(i + g, n) + s, r = h22(id); if (h21(id + 4.4) > keep) continue;
      float a = h21(id + 2.2) * 6.2832, wide = size * (0.7 + 0.5 * h21(id + 6.1)), deep = 0.45 + 0.55 * h21(id + 8.3); vec2 q = f - g - 0.5 - 0.7 * (r - 0.5); q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a));
      float d = length(q * vec2(1.0, 1.35 + 0.6 * r.y)) / wide; t += deep * (-smoothstep(1.25, 0.05, d) + 0.24 * exp(-(d - 1.3) * (d - 1.3) / 0.1296));
    }
    return max(t, -1.3);
  }
  float smoothBox(vec2 q, vec2 h, float r) { vec2 d = abs(q) - h + r; return r - length(max(d, 0.0)) - min(max(d.x, d.y), 0.0); }

  /** Colour, and height from 0 to 1. Roughness goes out separately. */
  vec4 surface(vec2 uv, out float rough) {
    vec3 c = vec3(0.5); float h = 0.5; rough = 0.9;
    vec2 m = uv * uSpan;
    float mottle = fbm(uv, 5.0, 1.0), grain = vn(uv, vec2(512.0), 2.0), fine = vn(uv, vec2(210.0), 5.0);
    if (uLayer == ${LAYER.asphalt}) {
      vec3 a = cells(uv, vec2(150.0), 1.0, 0.95), b = cells(uv, vec2(290.0), 4.0, 0.95);
      float big = smoothstep(0.0, 0.30, a.y) * step(0.35, a.z), small = smoothstep(0.0, 0.28, b.y);
      h = 0.28 + 0.26 * small * (0.5 + b.z) + 0.44 * big * (0.55 + 0.45 * fract(a.z * 7.0)) + 0.10 * (mottle - 0.5);
      vec3 stone = mix(vec3(0.20, 0.195, 0.19), vec3(0.34, 0.31, 0.285), fract(a.z * 13.0)); stone = mix(stone, vec3(0.30, 0.215, 0.19), step(0.86, fract(a.z * 29.0)));
      c = mix(vec3(0.085, 0.084, 0.085), vec3(0.17, 0.167, 0.163), small * b.z);
      c = mix(c, stone, big * smoothstep(0.40, 0.75, h) * 0.85) * (0.86 + 0.28 * mottle);
      rough = 0.93 - 0.20 * big;
    } else if (uLayer == ${LAYER.cobble}) {
      // Granite setts in rows, no two quite the same width.
      vec2 n = vec2(12.0, 13.0), p = uv * n; float row = floor(p.y); p.x += h21(vec2(mod(row, 13.0), 3.0));
      p.x += 0.10 * sin(uv.x * 6.2832 * 3.0 + row * 2.1); p.y += 0.05 * sin(uv.x * 6.2832 * 5.0 + 1.0);
      vec2 id = mod(floor(p), n), q = (fract(p) - 0.5) / n * uSpan; float r = h21(id + 2.0), r2 = h21(id + 8.0);
      vec2 half_ = uSpan / n * 0.5 - vec2(0.005, 0.005) - 0.004 * vec2(r, r2); float e = smoothBox(q, half_, 0.020) + 0.004 * (fine - 0.5) + 0.003 * (vn(uv, vec2(60.0), 3.0) - 0.5);
      float top = 1.0 - exp(-max(e, 0.0) * 95.0), stone = smoothstep(-0.001, 0.0015, e);
      h = stone * (0.20 + top * (0.62 + 0.14 * r) + 0.06 * (vn(uv, vec2(90.0), 9.0) - 0.5) + dot(q, vec2(r2 - 0.5, r - 0.5)) * 1.6) + (1.0 - stone) * (0.13 * fine);
      vec3 g = mix(vec3(0.27, 0.265, 0.26), vec3(0.40, 0.37, 0.345), r); g = mix(g, vec3(0.37, 0.265, 0.23), step(0.72, r2)); g = mix(g, vec3(0.17, 0.175, 0.18), step(0.88, r));
      g *= 0.78 + 0.5 * step(0.55, vn(uv, vec2(330.0), 4.0)) * grain + 0.25 * fine;
      c = mix(vec3(0.150, 0.135, 0.110) * (0.6 + 0.9 * grain), g * (0.72 + 0.28 * top), stone); rough = mix(0.98, 0.62 + 0.2 * fine, stone);
    } else if (uLayer == ${LAYER.paver}) {
      vec2 n = vec2(4.0, 6.0), p = uv * n; p.x += 0.5 * mod(floor(p.y), 2.0); vec2 id = mod(floor(p), n), q = (fract(p) - 0.5) / n * uSpan; float r = h21(id + 1.0);
      float e = smoothBox(q, uSpan / n * 0.5 - 0.003, 0.006), stone = smoothstep(-0.0005, 0.001, e), pit = smoothstep(0.10, 0.02, cells(uv, vec2(120.0), 2.0, 1.0).x) * step(0.4, vn(uv, vec2(60.0), 7.0));
      h = stone * (0.45 + 0.36 * smoothstep(0.0, 0.006, e) + 0.07 * r + 0.05 * fine + dot(q, vec2(r - 0.5, fract(r * 7.0) - 0.5)) * 0.6 - 0.12 * pit) + (1.0 - stone) * 0.12 * grain;
      c = mix(vec3(0.33, 0.315, 0.29), vec3(0.42, 0.40, 0.37), r) * (0.80 + 0.22 * fine + 0.22 * grain) * (0.82 + 0.3 * mottle) * (1.0 - 0.45 * pit);
      c = mix(vec3(0.12, 0.11, 0.09) * (0.7 + 0.6 * grain), c, stone); c = mix(c, vec3(0.09, 0.11, 0.045), (1.0 - stone) * smoothstep(0.5, 0.65, mottle)); rough = 0.86;
    } else if (uLayer == ${LAYER.gravel}) {
      vec3 a = cells(uv, vec2(58.0), 1.0, 1.0), b = cells(uv, vec2(130.0), 6.0, 1.0); float big = smoothstep(0.02, 0.34, a.y) * step(0.62, a.z), small = smoothstep(0.02, 0.36, b.y);
      h = 0.15 + 0.35 * small * (0.4 + 0.6 * b.z) + 0.55 * big * (0.6 + 0.4 * fract(a.z * 9.0)) + 0.12 * (mottle - 0.5);
      vec3 s1 = mix(vec3(0.36, 0.33, 0.29), vec3(0.50, 0.46, 0.41), fract(a.z * 17.0)), s2 = mix(vec3(0.25, 0.225, 0.19), vec3(0.45, 0.41, 0.35), b.z);
      s1 = mix(s1, vec3(0.42, 0.31, 0.26), step(0.8, fract(a.z * 31.0)));
      c = mix(mix(vec3(0.27, 0.235, 0.18), s2, small), s1, smoothstep(0.1, 0.4, big)) * (0.75 + 0.3 * mottle + 0.2 * fine);
    } else if (uLayer == ${LAYER.turf}) {
      vec3 a = straws(uv, 58.0, 1.0, 1.3, 0.11), b = straws(uv, 80.0, 5.0, 1.2, 0.13), d = straws(uv, 44.0, 9.0, 1.4, 0.08);
      float clump = fbm(uv, 9.0, 3.0);
      vec3 soil = vec3(0.075, 0.058, 0.038) * (0.6 + 0.8 * grain);
      c = soil; h = 0.10 * fine;
      vec3 g1 = mix(vec3(0.085, 0.125, 0.030), vec3(0.16, 0.20, 0.060), b.y), g2 = mix(vec3(0.10, 0.155, 0.036), vec3(0.20, 0.235, 0.075), a.y), g3 = mix(vec3(0.30, 0.26, 0.13), vec3(0.15, 0.20, 0.06), step(0.35, d.y));
      if (b.z > 0.0) { c = g1 * (0.4 + 0.75 * b.x); h = 0.18 + 0.25 * b.x * b.z; }
      if (a.z > 0.15) { c = g2 * (0.45 + 0.75 * a.x); h = 0.36 + 0.34 * a.x * a.z; }
      if (d.z > 0.30) { c = g3 * (0.5 + 0.7 * d.x); h = 0.55 + 0.35 * d.x * d.z; }
      h = h * 0.8 + 0.2 * clump; c *= 0.6 + 0.8 * clump; rough = 0.95;
    } else if (uLayer == ${LAYER.litter}) {
      vec3 a = straws(uv, 34.0, 1.0, 1.3, 0.055), b = straws(uv, 44.0, 5.0, 1.2, 0.065), t = straws(uv, 7.0, 9.0, 0.95, 0.045), leaf = straws(uv, 13.0, 13.0, 0.34, 0.20);
      float moss = smoothstep(0.50, 0.62, fbm(uv, 6.0, 4.0)); vec3 mc = cells(uv, vec2(95.0), 3.0, 1.0);
      c = vec3(0.095, 0.066, 0.040) * (0.55 + 0.9 * grain); h = 0.12 + 0.15 * fine;
      if (b.z > 0.0) { c = mix(vec3(0.16, 0.095, 0.050), vec3(0.24, 0.16, 0.085), b.y) * (0.5 + 0.6 * b.x); h = 0.22 + 0.10 * b.x; }
      if (a.z > 0.2) { c = mix(vec3(0.20, 0.115, 0.055), vec3(0.30, 0.20, 0.11), a.y) * (0.5 + 0.6 * a.x); h = 0.32 + 0.12 * a.x; }
      c = mix(c, mix(vec3(0.055, 0.085, 0.018), vec3(0.14, 0.175, 0.045), mc.z) * (0.4 + 0.9 * smoothstep(0.0, 0.4, mc.y)), moss); h = mix(h, 0.45 + 0.28 * smoothstep(0.0, 0.5, mc.y) + 0.1 * mottle, moss);
      if (leaf.z > 0.72) { c = mix(vec3(0.27, 0.16, 0.06), vec3(0.34, 0.25, 0.10), leaf.y) * (0.7 + 0.35 * leaf.x); h = 0.62 + 0.15 * leaf.x; }
      if (t.z > 0.80) { c = vec3(0.17, 0.135, 0.105) * (0.55 + 0.6 * t.x) * (0.7 + 0.5 * fine); h = 0.66 + 0.34 * t.x; }
    } else if (uLayer == ${LAYER.rock}) {
      // Ice-smoothed granite with cracks, lichen and coarse crystals.
      vec2 w = uv + 0.05 * vec2(vn(uv, vec2(4.0), 2.0), vn(uv, vec2(4.0), 6.0)); float swell = fbm(w, 3.0, 1.0), ridge = 1.0 - abs(2.0 * fbm(w, 5.0, 8.0) - 1.0);
      vec3 cr = cells(w + 0.13 * vec2(fbm(uv, 6.0, 2.0), fbm(uv, 6.0, 41.0)), vec2(2.0, 3.0), 3.0, 1.0); float crack = smoothstep(0.010, 0.0, cr.y) * smoothstep(0.66, 0.80, vn(uv, vec2(5.0), 12.0));
      h = 0.55 * swell + 0.22 * ridge + 0.09 * fbm(uv, 40.0, 5.0) + 0.05 * cr.z + 0.02 * fine + 0.1; h -= 0.32 * crack;
      vec3 k = cells(uv, vec2(330.0), 2.0, 1.0);
      c = mix(vec3(0.235, 0.225, 0.215), vec3(0.40, 0.36, 0.335), fbm(uv, 7.0, 6.0)); c = mix(c, vec3(0.40, 0.29, 0.255), smoothstep(0.45, 0.75, fbm(uv, 4.0, 22.0)) * 0.6);
      c *= 0.70 + 0.55 * k.z; c = mix(c, vec3(0.085), step(0.86, fract(k.z * 11.0)) * 0.6);
      float lichen = smoothstep(0.60, 0.66, fbm(uv, 13.0, 14.0)) , l2 = smoothstep(0.62, 0.70, fbm(uv, 17.0, 31.0));
      c = mix(c, vec3(0.42, 0.43, 0.36) * (0.8 + 0.3 * grain), lichen * 0.65); c = mix(c, vec3(0.10, 0.10, 0.095), l2 * 0.6);
      c *= (1.0 - 0.7 * crack) * (0.72 + 0.45 * swell); rough = 0.80;
    } else if (uLayer == ${LAYER.barkPine}) {
      // Old pine: long thick plates between furrows that part and meet again, each plate built of thin layers that have come off in part.
      vec2 w = uv + vec2(0.030, 0.014) * (vec2(fba(uv, vec2(9.0, 7.0), 2.0), fba(uv, vec2(7.0, 9.0), 6.0)) - 0.5) * 2.0;
      float a = abs(fba(w, vec2(11.0, 4.0), 3.0) - 0.5), b = abs(vn(w, vec2(16.0, 6.0), 12.0) - 0.5), across = abs(fba(w, vec2(8.0, 13.0), 21.0) - 0.5);
      float deep = min(a * 1.5, min(b * 0.62 + 0.012, across * 1.7 + 0.03 + 0.10 * vn(uv, vec2(9.0, 7.0), 30.0))), plate = smoothstep(0.004, 0.060, deep);
      float pile = fba(w, vec2(15.0, 17.0), 8.0) * 5.0 + plate * 1.4, step_ = floor(pile), rim = fract(pile), sheet = (step_ + smoothstep(0.0, 0.16, rim)) / 6.4;
      h = 0.04 + plate * (0.34 + 0.62 * sheet) + 0.05 * (vn(uv, vec2(220.0, 40.0), 4.0) - 0.5) + 0.03 * (grain - 0.5);
      vec3 inner = mix(vec3(0.070, 0.045, 0.032), vec3(0.15, 0.088, 0.058), vn(uv, vec2(40.0, 24.0), 5.0)), fresh = vec3(0.34, 0.205, 0.135), old = mix(vec3(0.20, 0.165, 0.14), vec3(0.31, 0.27, 0.24), h21(vec2(mod(step_, 7.0), 3.0)));
      c = mix(old, fresh, smoothstep(0.42, 0.05, rim) * 0.55 + 0.45 * smoothstep(0.52, 0.70, fbm(uv, 7.0, 15.0))); c = mix(inner, c, smoothstep(0.10, 0.62, plate));
      c *= 0.70 + 0.30 * fine + 0.26 * vn(uv, vec2(300.0, 60.0), 9.0); c = mix(c, vec3(0.40, 0.42, 0.36), 0.40 * plate * smoothstep(0.58, 0.70, fbm(uv, 15.0, 40.0))); rough = 0.95;
    } else if (uLayer == ${LAYER.barkFlake}) {
      // Upper pine: orange skin as thin as paper, peeling in sheets.
      vec2 w = uv + 0.035 * (vec2(fbm(uv, 9.0, 2.0), fbm(uv, 9.0, 6.0)) - 0.5); float pile = fba(w, vec2(9.0, 13.0), 4.0) * 7.0, rim = fract(pile), k = h21(vec2(mod(floor(pile), 9.0), 2.0)), curl = smoothstep(0.0, 0.10, rim) * smoothstep(1.0, 0.72, rim);
      h = 0.35 + 0.12 * k + 0.22 * curl + 0.30 * (fbm(uv, 24.0, 7.0) - 0.5);
      c = mix(vec3(0.34, 0.180, 0.095), vec3(0.42, 0.255, 0.155), 0.30 + 0.25 * k + 0.35 * fine); c = mix(c, vec3(0.255, 0.205, 0.165), 0.75 * smoothstep(0.52, 0.72, fbm(uv, 8.0, 19.0))); c *= (0.80 + 0.22 * mottle + 0.16 * grain) * 1.0; rough = 0.80;
    } else if (uLayer == ${LAYER.barkScale}) {
      // Spruce: small thin scales, loose at some of their edges and grown together at others.
      vec2 w = uv + 0.040 * (vec2(fbm(uv, 14.0, 2.0), fbm(uv, 14.0, 6.0)) - 0.5) + 0.012 * (vec2(fbm(uv, 50.0, 3.0), fbm(uv, 50.0, 8.0)) - 0.5); vec3 a = cells(w, vec2(15.0, 17.0), 3.0, 1.0), b = cells(w, vec2(37.0, 41.0), 9.0, 1.0);
      float loose = smoothstep(0.30, 0.62, vn(uv, vec2(31.0, 37.0), 14.0)), sheet = mix(1.0, smoothstep(0.0, 0.20, a.y + 0.08 * (fine - 0.5)), loose), small = smoothstep(0.0, 0.25, b.y) * step(0.35, b.z);
      h = 0.10 + sheet * (0.30 + 0.30 * a.z) + 0.16 * small * b.z + 0.40 * (fbm(uv, 22.0, 5.0) - 0.5);
      c = mix(vec3(0.115, 0.088, 0.070), vec3(0.205, 0.168, 0.138), a.z * 0.4 + 0.3 * b.z + 0.3 * fine); c = mix(vec3(0.110, 0.066, 0.046), c, smoothstep(0.1, 0.5, h)); c = mix(c, vec3(0.22, 0.235, 0.19), 0.45 * smoothstep(0.50, 0.72, fbm(uv, 26.0, 33.0))); c *= 0.72 + 0.34 * grain + 0.22 * mottle; rough = 0.95;
    } else if (uLayer == ${LAYER.barkRidge}) {
      // Maple and lime: narrow ridges that run up the trunk, part and join.
      vec2 w = uv + vec2(0.024, 0.0) * (fba(uv, vec2(7.0, 8.0), 2.0) - 0.5) * 2.0; float a = abs(fba(w, vec2(13.0, 3.0), 3.0) - 0.5), b = abs(vn(w, vec2(22.0, 5.0), 11.0) - 0.5);
      float ridge = smoothstep(0.0, 0.095, min(a * 1.35, b * 0.55 + 0.02)), split = smoothstep(0.10, 0.0, abs(vn(w, vec2(26.0, 19.0), 17.0) - 0.5)) * smoothstep(0.5, 0.7, vn(uv, vec2(20.0, 15.0), 27.0)) * ridge;
      h = 0.06 + 0.72 * sqrt(ridge) - 0.16 * split + 0.20 * (fba(uv, vec2(60.0, 14.0), 5.0) - 0.5) + 0.04 * grain;
      c = mix(vec3(0.060, 0.050, 0.042), mix(vec3(0.165, 0.145, 0.12), vec3(0.27, 0.245, 0.215), vn(w, vec2(26.0, 8.0), 7.0)), smoothstep(0.08, 0.75, ridge)); c = mix(c, vec3(0.42, 0.44, 0.36), 0.5 * ridge * smoothstep(0.57, 0.68, fbm(uv, 13.0, 44.0)));
      c *= (0.78 + 0.26 * vn(uv, vec2(260.0, 50.0), 9.0) + 0.16 * mottle) * (1.0 - 0.3 * split); rough = 0.95;
    } else if (uLayer == ${LAYER.barkBirch}) {
      // Birch: white skin in bands round the trunk, short dark slits, curls where it peels, and black scars.
      vec2 w = uv + vec2(0.0, 0.010) * (fba(uv, vec2(6.0, 9.0), 2.0) - 0.5); float band = fba(w, vec2(3.0, 38.0), 4.0), peel = fba(w, vec2(4.0, 13.0), 9.0) * 5.0, rim = fract(peel);
      vec2 q = w * vec2(9.0, 46.0); float row = floor(q.y); q.x += h21(vec2(row, 4.0)) * 9.0; vec2 id = mod(vec2(floor(q.x), row), vec2(9.0, 46.0)); vec2 r2 = h22(id + 6.0); float len_ = 0.10 + 0.34 * r2.x, slit = smoothstep(1.0, 0.55, length((fract(q) - vec2(0.5)) / vec2(len_, 0.10 + 0.16 * r2.y))) * step(0.55, h21(id + 2.0));
      vec3 k = cells(w + 0.05 * (vec2(fbm(uv, 12.0, 3.0), fbm(uv, 12.0, 8.0)) - 0.5), vec2(3.0, 5.0), 3.0, 0.9); float scar = smoothstep(0.17, 0.10, k.x * (1.0 + 0.5 * fine)) * step(0.62, k.z), torn = smoothstep(0.62, 0.70, fbm(uv, 24.0, 12.0)) * smoothstep(0.24, 0.12, k.x) * step(0.45, k.z);
      float black = max(scar, torn), curl = smoothstep(0.93, 1.0, rim);
      h = 0.55 + 0.22 * (band - 0.5) + 0.26 * curl - 0.18 * slit + black * (0.35 * (fbm(uv, 30.0, 6.0) - 0.5) - 0.12);
      c = mix(vec3(0.60, 0.57, 0.52), vec3(0.76, 0.735, 0.69), band); c = mix(c, vec3(0.70, 0.56, 0.44), 0.40 * smoothstep(0.0, 0.10, rim) * smoothstep(0.24, 0.10, rim)); c = mix(c, vec3(0.50, 0.50, 0.46), 0.45 * smoothstep(0.5, 0.75, fba(uv, vec2(5.0, 9.0), 25.0)));
      c = mix(c, vec3(0.15, 0.125, 0.11), slit * 0.85); c = mix(c, vec3(0.075, 0.066, 0.060) * (0.7 + 0.9 * fine), black); c *= 0.90 + 0.14 * grain; rough = 0.72;
    } else if (uLayer == ${LAYER.sand}) {
      // Loose dry sand that many feet have been through: old prints run together into hollows with soft rims, clods where it was damp, a few pebbles.
      float dent = fbm(uv, 6.0, 3.0), low = trodden(uv + 0.030 * (vec2(fbm(uv, 13.0, 31.0), fbm(uv, 13.0, 32.0)) - 0.5), 9.0, 2.0, 0.62, 0.42) + 0.6 * trodden(uv + 0.37 + 0.024 * (vec2(fbm(uv, 19.0, 33.0), fbm(uv, 19.0, 34.0)) - 0.5), 14.0, 9.0, 0.5, 0.42), clod = cells(uv + 0.02 * vec2(fine, grain), vec2(64.0), 6.0, 1.0).x, lumps = fbm(uv, 26.0, 11.0);
      h = 0.58 + 0.62 * (dent - 0.5) + 0.40 * low + 0.34 * (lumps - 0.5) + 0.055 * smoothstep(0.5, 0.1, clod) * smoothstep(0.45, 0.7, vn(uv, vec2(9.0), 4.0)) + 0.025 * grain;
      c = mix(vec3(0.59, 0.51, 0.39), vec3(0.73, 0.655, 0.53), 0.5 * fine + 0.5 * dent) * (0.84 + 0.30 * grain) * (1.0 + 0.09 * clamp(low, -1.0, 0.5));
      vec3 st = cells(uv, vec2(58.0), 5.0, 1.0); float shell = smoothstep(0.20, 0.12, st.x * (1.0 + 0.8 * fine)) * step(0.955, st.z);
      c = mix(c, mix(vec3(0.36, 0.33, 0.30), vec3(0.76, 0.73, 0.68), fract(st.z * 91.0)), shell); h += 0.13 * shell;
    } else if (uLayer == ${LAYER.planks} || uLayer == ${LAYER.boards}) {
      bool deck = uLayer == ${LAYER.planks}; vec2 q = deck ? uv.yx : uv; float n = deck ? 16.0 : 8.0, wide = (deck ? uSpan.y : uSpan.x) / n;
      float k = q.x * n, id = floor(k), f = (fract(k) - 0.5) * wide; float r = h21(vec2(id, 4.0));
      vec2 g = vec2(q.x, fract(q.y + r)); float ring = vn(g, vec2(90.0, 5.0), id * 3.0 + 1.0), fibre = vn(g, vec2(420.0, 7.0), 3.0), knot = smoothstep(0.30, 0.05, length((fract(vec2(k, g.y * 7.0)) - vec2(0.3 + 0.4 * r, 0.5)) * vec2(1.0, 1.6))) * step(0.72, h21(vec2(id, floor(g.y * 7.0) + 2.0)));
      if (deck) {
        float e = smoothstep(0.0, 0.005, wide * 0.5 - 0.004 - abs(f)); float split = smoothstep(0.03, 0.0, abs(vn(g, vec2(24.0, 3.0), id) - 0.5)) * step(0.5, r);
        h = e * (0.72 + 0.1 * r + 0.14 * ring * fibre - 0.2 * split); c = mix(vec3(0.30, 0.275, 0.24), vec3(0.42, 0.375, 0.315), r) * (0.62 + 0.35 * ring + 0.30 * fibre) * (1.0 - 0.5 * split);
        float nail = smoothstep(0.006, 0.004, length(vec2(abs(f) - 0.035, (fract(q.y * 4.0) - 0.5) * uSpan.x / 4.0))); c = mix(c, vec3(0.12, 0.10, 0.09), nail); c *= 0.25 + 0.75 * e; rough = 0.85;
      } else {
        // Board on board: every other one stands proud.
        float over = step(0.5, fract(id * 0.5 + 0.25)), lip = over > 0.5 ? wide * 0.5 + 0.0 : wide * 0.5; float e = over > 0.5 ? smoothstep(0.0, 0.004, wide * 0.5 - abs(f)) : 1.0;
        h = mix(0.18, 0.85, over * e) + 0.05 * ring + 0.04 * fibre + 0.02 * r - 0.04 * knot; c = vec3(0.5) * (0.88 + 0.10 * ring + 0.10 * fibre) * (0.93 + 0.12 * r) * (1.0 - 0.16 * knot);
        float butt = smoothstep(0.004, 0.0, abs(fract(q.y + r) - 0.5) * uSpan.y); h -= 0.3 * butt * lip; c *= 1.0 - 0.5 * butt; rough = 0.72;
      }
    } else if (uLayer == ${LAYER.granite}) {
      vec3 k = cells(uv, vec2(150.0), 2.0, 1.0), k2 = cells(uv, vec2(260.0), 8.0, 1.0);
      c = mix(vec3(0.33, 0.325, 0.32), vec3(0.50, 0.475, 0.455), k.z); c = mix(c, vec3(0.44, 0.33, 0.29), step(0.80, fract(k.z * 7.0)) * 0.5); c = mix(c, vec3(0.10), step(0.82, k2.z) * 0.75); c *= 0.8 + 0.35 * mottle;
      h = 0.5 + 0.35 * (fbm(uv, 24.0, 3.0) - 0.5) + 0.25 * (fine - 0.5) + 0.12 * (k.z - 0.5); rough = 0.70;
    } else if (uLayer == ${LAYER.brick}) {
      vec2 n = vec2(8.0, 24.0), p = uv * n; float row = floor(p.y); p.x += 0.5 * mod(row, 2.0) + 0.02 * (h21(vec2(row, 1.0)) - 0.5); vec2 id = mod(floor(p), n), q = (fract(p) - 0.5) / n * uSpan; float r = h21(id + 1.0), r2 = h21(id + 5.0);
      float chip = vn(uv, vec2(130.0), 3.0), e = smoothBox(q + 0.0016 * (vec2(r, r2) - 0.5), uSpan / n * 0.5 - 0.0062, 0.003) + 0.0022 * (chip - 0.62), face = smoothstep(-0.0006, 0.0010, e);
      float pit = smoothstep(0.70, 0.92, vn(uv, vec2(260.0), 8.0)), fold = vn(uv, vec2(26.0, 240.0), 9.0);
      h = mix(0.16 + 0.10 * fine + 0.05 * grain, 0.74 + 0.10 * r + 0.10 * smoothstep(0.0, 0.004, e) + 0.05 * fold - 0.10 * pit + dot(q, vec2(r2 - 0.5, 0.0)) * 0.5, face);
      vec3 t = vec3(0.5) * (0.84 + 0.28 * r) * (0.80 + 0.26 * fine + 0.18 * fold); t = mix(t, t * vec3(0.84, 0.81, 0.83), step(0.90, r2)); t = mix(t, t * vec3(1.07, 1.01, 0.95), step(0.7, fract(r * 9.0))); t *= 1.0 - 0.22 * pit; t = mix(t, vec3(0.46, 0.45, 0.43), smoothstep(0.66, 0.85, fbm(uv, 11.0, 15.0)) * 0.22);
      c = mix(vec3(0.42, 0.405, 0.38) * (0.72 + 0.4 * grain), t, face); rough = mix(0.97, 0.84, face);
    } else if (uLayer == ${LAYER.render}) {
      // Spatter-dash render: blobs of mortar thrown at the wall.
      vec3 a = cells(uv, vec2(105.0), 1.0, 1.0), b = cells(uv, vec2(190.0), 5.0, 1.0); float blob = smoothstep(0.62, 0.05, a.x) * smoothstep(0.35, 0.75, a.z + 0.3 * (fbm(uv, 16.0, 3.0) - 0.5)), small = smoothstep(0.6, 0.1, b.x) * b.z;
      h = 0.18 + 0.50 * blob + 0.26 * small + 0.12 * (mottle - 0.5) + 0.05 * grain; c = vec3(0.5) * (0.86 + 0.12 * h + 0.10 * fine + 0.10 * mottle); rough = 0.96;
    } else if (uLayer == ${LAYER.smooth}) {
      float trowel = vn(uv + 0.03 * vn(uv, vec2(5.0), 2.0), vec2(9.0, 34.0), 3.0), pore = smoothstep(0.17, 0.06, cells(uv, vec2(190.0), 2.0, 1.0).x) * step(0.86, cells(uv, vec2(190.0), 2.0, 1.0).z);
      vec3 cr = cells(uv + 0.03 * fbm(uv, 8.0, 4.0), vec2(5.0, 4.0), 7.0, 1.0); float hair = smoothstep(0.004, 0.0, cr.y) * smoothstep(0.60, 0.72, vn(uv, vec2(5.0), 3.0));
      h = 0.55 + 0.20 * (trowel - 0.5) + 0.35 * (fbm(uv, 30.0, 2.0) - 0.5) + 0.12 * (fine - 0.5) - 0.40 * pore - 0.35 * hair; c = vec3(0.5) * (0.905 + 0.05 * trowel + 0.10 * mottle + 0.05 * grain) * (1.0 - 0.25 * pore) * (1.0 - 0.18 * hair); rough = 0.88;
    } else if (uLayer == ${LAYER.tiles}) {
      // Double-wave concrete tiles, each row lying on the one below.
      vec2 n = vec2(8.0), p = uv * n; float row = floor(p.y); vec2 id = mod(floor(p), n), f = fract(p); float r = h21(id + 1.0), x = fract(f.x * 2.0);
      float wave = pow(0.5 + 0.5 * cos((x - 0.5) * 6.2832), 0.8), side = smoothstep(0.02, 0.0, min(f.x, 1.0 - f.x)), front = smoothstep(0.0, 0.05, f.y);
      h = (0.16 + 0.48 * wave + 0.30 * (1.0 - f.y)) * (0.25 + 0.75 * front) - 0.10 * side + 0.02 * fine + 0.015 * r;
      c = vec3(0.5) * (0.78 + 0.34 * r) * (0.80 + 0.25 * fine + 0.12 * grain) * (0.72 + 0.28 * front) * (1.0 - 0.3 * side); c = mix(c, vec3(0.20, 0.22, 0.13), smoothstep(0.52, 0.70, fbm(uv, 9.0, 6.0) + 0.12 * (1.0 - wave)) * 0.6); rough = 0.83;
    } else if (uLayer == ${LAYER.felt}) {
      float f = abs(fract(uv.x * 3.0) - 0.5) * 1.0, lap = smoothstep(0.46, 0.462, f), seal = smoothstep(0.012, 0.0, abs(f - 0.46)); vec3 k = cells(uv, vec2(330.0), 1.0, 1.0);
      h = 0.30 + 0.24 * k.z * smoothstep(0.0, 0.3, k.y) + 0.30 * lap + 0.35 * (fbm(uv, 6.0, 2.0) - 0.5); c = vec3(0.5) * (0.60 + 0.6 * k.z) * (0.75 + 0.45 * mottle) * (1.0 - 0.45 * seal); rough = 0.95;
    } else if (uLayer == ${LAYER.seam}) {
      float f = abs(fract(uv.x * 4.0) - 0.5) * uSpan.x / 4.0, up = smoothstep(0.012, 0.007, f), pan = vn(uv, vec2(8.0, 5.0), 2.0);
      float cross_ = smoothstep(0.006, 0.002, abs(fract(uv.y * 1.0 + 0.37 * floor(uv.x * 4.0)) - 0.5) * uSpan.y);
      h = 0.12 + 0.80 * up + 0.05 * pan + 0.06 * cross_; c = vec3(0.5) * (0.86 + 0.16 * pan + 0.12 * mottle) * (1.0 - 0.14 * cross_); c = mix(c, c * vec3(0.93, 0.84, 0.74), smoothstep(0.62, 0.78, fbm(uv, 14.0, 9.0)) * 0.3); rough = 0.48 + 0.15 * mottle;
    } else {
      // Washed concrete: river stones showing at the face.
      vec3 a = cells(uv, vec2(82.0), 1.0, 1.0), b = cells(uv, vec2(170.0), 5.0, 1.0); float big = smoothstep(0.04, 0.32, a.y), small = smoothstep(0.03, 0.3, b.y) * step(0.5, b.z);
      h = 0.15 + 0.7 * sqrt(big) * (0.65 + 0.35 * a.z) + 0.15 * small * (1.0 - big); vec3 s = mix(vec3(0.36, 0.34, 0.32), vec3(0.64, 0.60, 0.55), fract(a.z * 7.0)); s = mix(s, vec3(0.44, 0.33, 0.28), step(0.80, fract(a.z * 19.0)));
      c = mix(vec3(0.44, 0.43, 0.41) * (0.75 + 0.3 * grain), s, smoothstep(0.1, 0.5, big)); rough = 0.80;
    }
    return vec4(max(c, 0.0), clamp(h, 0.0, 1.0));
  }`.replace('float fbm(vec2 uv, float n, float s) { return fbm2(uv, vec2(n), s); }',
  'float fbm(vec2 uv, float n, float s) { float a = 0.5, t = 0.0; for (int i = 0; i < 5; i++) { t += a * vn(uv, vec2(n), s + float(i) * 17.0); n *= 2.0; a *= 0.5; } return t / 0.96875; }');

const quad = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export interface SurfaceTextures { colour: THREE.Texture; relief: THREE.Texture; lumps: THREE.Texture }

export function surfaceTextures(renderer: THREE.WebGLRenderer, size = 1024): SurfaceTextures {
  const array = () => {
    const t = new THREE.WebGLArrayRenderTarget(size, size, COUNT, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    t.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const colour = array(), relief = array();
  const draft = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const uniforms = { uLayer: { value: 0 }, uSpan: { value: new THREE.Vector2() }, uDepth: { value: 0 }, uDraft: { value: draft.texture } };
  const material = (fragmentShader: string) => new THREE.ShaderMaterial({ uniforms, vertexShader: quad, fragmentShader, depthTest: false, depthWrite: false });
  const make = material(`${PATTERNS} void main() { float r; gl_FragColor = surface(vUv, r); }`);
  // Dark colours keep more steps when stored as square roots.
  const first = material(`varying vec2 vUv; uniform sampler2D uDraft; void main() { vec4 c = texture2D(uDraft, vUv); gl_FragColor = vec4(sqrt(c.rgb), c.a); }`);
  const second = material(`${PATTERNS} uniform sampler2D uDraft; uniform float uDepth;
    float at(vec2 o) { return texture2D(uDraft, vUv + o / ${size.toFixed(1)}).a * uDepth; }
    void main() {
      float rough; surface(vUv, rough);
      vec2 px = uSpan / ${size.toFixed(1)}; float h = at(vec2(0.0));
      float dx = (at(vec2(1, 0)) - at(vec2(-1, 0))) * 2.0 + at(vec2(1, 1)) - at(vec2(-1, 1)) + at(vec2(1, -1)) - at(vec2(-1, -1));
      float dy = (at(vec2(0, 1)) - at(vec2(0, -1))) * 2.0 + at(vec2(1, 1)) - at(vec2(1, -1)) + at(vec2(-1, 1)) - at(vec2(-1, -1));
      vec2 n = -vec2(dx, dy) / (8.0 * px); n /= sqrt(1.0 + dot(n, n));
      // How much of the sky each point sees over its surroundings.
      float open = 0.0;
      for (int a = 0; a < 12; a++) {
        vec2 d = vec2(cos(float(a) * 0.5236), sin(float(a) * 0.5236)); float up = 0.0;
        for (int k = 1; k <= 6; k++) { float r = float(k * k) * 0.8 + 0.5; up = max(up, (at(d * r) - h) / (r * px.x)); }
        open += 1.0 - up / sqrt(1.0 + up * up);
      }
      gl_FragColor = vec4(n * 0.5 + 0.5, rough, open / 12.0);
    }`);
  const pass = new FullScreenQuad(make);
  const run = (m: THREE.Material, to: THREE.WebGLRenderTarget, layer = 0) => { pass.material = m; renderer.setRenderTarget(to, layer); pass.render(renderer); };
  NAMES.forEach((name, i) => {
    const [w, h, depth] = LAYERS[name], last = i === COUNT - 1;
    uniforms.uLayer.value = i; uniforms.uSpan.value.set(w, h); uniforms.uDepth.value = depth;
    colour.texture.generateMipmaps = relief.texture.generateMipmaps = last;
    run(make, draft); run(first, colour, i); run(second, relief, i);
  });
  renderer.setRenderTarget(null);
  [make, first, second].forEach((m) => m.dispose()); draft.dispose(); pass.dispose();
  return { colour: colour.texture, relief: relief.texture, lumps: lumpTextures(renderer) };
}

/** Metres covered by one repeat of the larger relief. */
const LUMP_SPAN = 8;
/**
 * Relief between the size of a stone and the size of a road: dents and worn
 * patches, cracks, clods, split rock. Two channels of slope, height in metres, and
 * how hollow each point is, 0 to 1.
 */
function lumpTextures(renderer: THREE.WebGLRenderer, size = 1024): THREE.Texture {
  const out = new THREE.WebGLArrayRenderTarget(size, size, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  out.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const draft = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const uniforms = { uLayer: { value: 0 }, uSpan: { value: new THREE.Vector2(LUMP_SPAN, LUMP_SPAN) }, uDraft: { value: draft.texture } };
  const material = (fragmentShader: string) => new THREE.ShaderMaterial({ uniforms, vertexShader: quad, fragmentShader, depthTest: false, depthWrite: false });
  const shape = material(`${PATTERNS}
    void main() {
      vec2 uv = vUv; float h = 0.0, low = 0.0;
      if (uLayer == 0) {
        // Rolled asphalt: slightly wavy, with coarser places where the binder has gone, and shallow dents.
        float bare = smoothstep(0.50, 0.68, fbm(uv, 6.0, 3.0)); vec3 k = cells(uv, vec2(170.0), 5.0, 1.0), dent = cells(uv, vec2(9.0), 8.0, 1.0);
        h = (fbm(uv, 5.0, 1.0) - 0.5) * 0.035 + (fbm(uv, 26.0, 2.0) - 0.5) * 0.013 + (vn(uv, vec2(110.0), 4.0) - 0.5) * 0.0030;
        float stones = smoothstep(0.0, 0.35, k.y) * k.z; h += bare * (stones * 0.008 - 0.007); low = bare * (1.0 - stones) * 0.75;
        float hole = smoothstep(0.34, 0.12, dent.x + 0.25 * (fbm(uv, 40.0, 6.0) - 0.5)) * step(0.80, dent.z); h -= hole * 0.016; low = max(low, hole * 0.55);
      } else if (uLayer == 1) {
        // Cracks: long ones that wander, and nets of small ones where the ground has given way.
        vec2 w = uv + 0.035 * vec2(fbm(uv, 7.0, 1.0), fbm(uv, 7.0, 9.0)) + 0.006 * vec2(fbm(uv, 60.0, 4.0), fbm(uv, 60.0, 7.0));
        vec3 a = cells(w, vec2(3.0), 2.0, 1.0), b = cells(w, vec2(38.0), 5.0, 1.0);
        float some = smoothstep(0.52, 0.62, vn(uv, vec2(5.0), 6.0)), net = smoothstep(0.66, 0.76, fbm(uv, 4.0, 12.0));
        low = max(smoothstep(0.0042, 0.0008, a.y) * some, 0.7 * smoothstep(0.034, 0.006, b.y) * net); h = -0.007 * low - 0.008 * net + 0.002 * net * b.z;
      } else if (uLayer == 2) {
        // Trodden earth: clods, hollows and stones.
        vec3 k = cells(uv + 0.02 * fbm(uv, 12.0, 3.0), vec2(26.0), 5.0, 1.0); float stones = smoothstep(0.05, 0.42, k.y) * step(0.80, k.z);
        h = (fbm(uv, 9.0, 1.0) - 0.5) * 0.15 + (fbm(uv, 44.0, 2.0) - 0.5) * 0.040 + stones * 0.030; low = smoothstep(0.50, 0.30, fbm(uv, 9.0, 1.0)) * 0.7;
      } else {
        // Split and weathered rock: tilted faces, steps between them, and pits.
        vec2 w = uv + 0.09 * vec2(fbm(uv, 5.0, 1.0), fbm(uv, 5.0, 9.0)) + 0.010 * vec2(fbm(uv, 40.0, 2.0), fbm(uv, 40.0, 5.0)); vec3 a = cells(w, vec2(4.0, 7.0), 2.0, 1.0), b = cells(w, vec2(23.0, 31.0), 6.0, 1.0);
        float joint = smoothstep(0.012, 0.0, a.y) * smoothstep(0.60, 0.72, vn(uv, vec2(7.0), 21.0)), rough = fbm(uv, 12.0, 3.0), ridge = 1.0 - abs(2.0 * fbm(w, 8.0, 14.0) - 1.0);
        h = 0.055 * a.z * smoothstep(0.0, 0.30, a.y) + 0.016 * b.z * smoothstep(0.0, 0.4, b.y) + (rough - 0.5) * 0.24 + 0.09 * ridge + (fbm(uv, 48.0, 5.0) - 0.5) * 0.060 - 0.03 * joint;
        low = max(0.8 * joint, 0.6 * smoothstep(0.46, 0.30, rough));
      }
      gl_FragColor = vec4(h, min(low, 1.0), 0.0, 1.0);
    }`);
  const slope = material(`varying vec2 vUv; uniform sampler2D uDraft; float at(float x, float y) { return texture2D(uDraft, vUv + vec2(x, y) / ${size.toFixed(1)}).r; }
    void main() {
      float s = ${(size / LUMP_SPAN / 8).toFixed(2)}; vec2 m = texture2D(uDraft, vUv).rg;
      gl_FragColor = vec4(((at(1., 0.) - at(-1., 0.)) * 2.0 + at(1., 1.) - at(-1., 1.) + at(1., -1.) - at(-1., -1.)) * s, ((at(0., 1.) - at(0., -1.)) * 2.0 + at(1., 1.) - at(1., -1.) + at(-1., 1.) - at(-1., -1.)) * s, m);
    }`);
  const pass = new FullScreenQuad(shape);
  for (let i = 0; i < 4; i++) {
    uniforms.uLayer.value = i;
    pass.material = shape; renderer.setRenderTarget(draft); pass.render(renderer);
    out.texture.generateMipmaps = i === 3;
    pass.material = slope; renderer.setRenderTarget(out, i); pass.render(renderer);
  }
  renderer.setRenderTarget(null);
  [shape, slope].forEach((m) => m.dispose()); draft.dispose(); pass.dispose();
  return out.texture;
}

/** `lump(kind, p, px, py)`: the larger relief at `p` metres, from two copies turned apart so that no repeat shows. */
export const LUMP_GLSL = `
  uniform sampler2DArray uLumps;
  vec4 lump(int kind, vec2 p, vec2 px, vec2 py) {
    const mat2 R = mat2(0.788, 0.616, -0.616, 0.788); float l = float(kind);
    vec4 a = textureGrad(uLumps, vec3(p / ${LUMP_SPAN.toFixed(1)}, l), px / ${LUMP_SPAN.toFixed(1)}, py / ${LUMP_SPAN.toFixed(1)}), b = textureGrad(uLumps, vec3(R * p / 13.0 + 0.37, l), R * px / 13.0, R * py / 13.0);
    b.xy = (b.xy * R) * ${(LUMP_SPAN / 13).toFixed(3)}; b.z *= 1.2;
    return vec4(a.xy + b.xy, a.z + b.z, max(a.w, b.w));
  }`;


/**
 * Reading the textures. `readSurface` finds the point the eye really sees on
 * the relief at `p` metres, looking along `eye` (across, up, into the surface),
 * and whether the sun, at `sun`, reaches it.
 */
export const SURFACE_GLSL = `
  precision highp sampler2DArray;
  uniform sampler2DArray uColour, uRelief; uniform vec3 uSun; uniform float uDeep, uFine;
  const vec3 SPAN[${COUNT}] = vec3[${COUNT}](${NAMES.map((n) => `vec3(${LAYERS[n].map((v) => v.toFixed(4)).join(', ')})`).join(', ')});
  struct Surf { vec3 colour; vec3 normal; float height, rough, open, lit; vec2 shift; };
  Surf readSurface(int layer, vec2 p, vec2 px, vec2 py, vec3 eye, vec3 sun, float away, vec2 roam) {
    vec3 span = SPAN[layer]; float l = float(layer); vec2 uv = p / span.xy, dx = uFine * px / span.xy, dy = uFine * py / span.xy; Surf s; s.shift = vec2(0.0); s.lit = 1.0;
    // Where a pattern has no fixed grid, move it about so that it never visibly repeats.
    vec2 a = vec2(0.0), b = vec2(0.0); float mixed = 0.0;
    if (roam.x >= 0.0) { float k = roam.x * 9.0, i = floor(k); a = sin(vec2(3.0, 7.0) * i) * 5.3; b = sin(vec2(3.0, 7.0) * (i + 1.0)) * 5.3; mixed = smoothstep(0.35, 0.65, fract(k)); if (mixed > 0.5) { vec2 t = a; a = b; b = t; mixed = 1.0 - mixed; } }
    float deep = span.z < 0.01 ? 0.0 : uDeep * span.z * (1.0 - smoothstep(12.0, 32.0, away));
    if (span.z > 0.1) deep *= 0.6 * smoothstep(0.15, 0.65, eye.z); // relief this deep would smear into threads where it is seen edgewise
    if (deep > 0.0004 && eye.z > 0.03) {
      float edge = span.z > 0.1 ? 0.45 : 0.10; vec2 slope = eye.xy / max(eye.z, edge) * deep / span.xy; float steps = mix(22.0, 9.0, eye.z), layerH = 1.0 / steps, h = 1.0, was = 1.0, seen = textureGrad(uColour, vec3(uv + a, l), dx, dy).a, before = seen;
      for (int i = 0; i < 22 && seen < h; i++) { was = h; before = seen; h -= layerH; seen = textureGrad(uColour, vec3(uv + a + slope * (1.0 - h), l), dx, dy).a; }
      float k = was == h ? 0.0 : (was - before) / max((was - before) + (seen - h), 1e-4); h = mix(was, h, clamp(k, 0.0, 1.0));
      s.shift = slope * (1.0 - h) * span.xy; uv += slope * (1.0 - h);
      if (sun.z > 0.02) {
        // Walk towards the sun over the relief; anything higher on the way casts a shadow here.
        vec2 to = sun.xy / max(sun.z, span.z > 0.1 ? 0.30 : 0.08) * deep / span.xy; float block = 0.0;
        for (int i = 1; i <= 8; i++) { float t = float(i) / 8.0; t *= t; block = max(block, (textureGrad(uColour, vec3(uv + a + to * t * (1.0 - h), l), dx, dy).a - (h + t * (1.0 - h))) * 7.0 * (1.2 - t)); }
        s.lit = 1.0 - clamp(block, 0.0, 1.0) * (1.0 - smoothstep(10.0, 28.0, away));
      }
    }
    vec4 c = textureGrad(uColour, vec3(uv + a, l), dx, dy), r = textureGrad(uRelief, vec3(uv + a, l), dx, dy);
    if (mixed > 0.01) { c = mix(c, textureGrad(uColour, vec3(uv + b, l), dx, dy), mixed); r = mix(r, textureGrad(uRelief, vec3(uv + b, l), dx, dy), mixed); }
    vec2 n = (r.xy * 2.0 - 1.0); s.normal = vec3(n, sqrt(max(1.0 - dot(n, n), 0.05))); s.colour = c.rgb * c.rgb; s.height = c.a; s.rough = r.z; s.open = r.w;
    return s;
  }`;

/** The scene's sunlight scaled by `lit`, and sky light by `open`, both computed per pixel. */
export const SHADED = (lit: string, open: string) => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin, at = chunk.indexOf('#if ( NUM_SUN_LIGHTS > 0 )'), call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const from = chunk.indexOf(call, at);
  return { begin: `${chunk.slice(0, from)}directLight.color *= ${lit};\n${chunk.slice(from)}`, end: `#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= ${open}; reflectedLight.indirectSpecular *= ${open};` };
};
