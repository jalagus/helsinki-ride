// Patterns that repeat without a seam: noise, cells, stems, footprints. The same numbers as in src/world/textures.ts.
#include "lib/glsl.wgsl"
fn h21(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn h22(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
/** Smooth noise that repeats after n cells. */
fn vn(uv: vec2f, n: vec2f, s: f32) -> f32 {
  let p = uv * n; let i = floor(p); var f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h21(wrap2(i, n) + s), h21(wrap2(i + vec2f(1.0, 0.0), n) + s), f.x), mix(h21(wrap2(i + vec2f(0.0, 1.0), n) + s), h21(wrap2(i + 1.0, n) + s), f.x), f.y);
}
/** Five of them, each half as large and half as strong as the one before. */
fn fbm(uv: vec2f, n0: f32, s: f32) -> f32 { var n = n0; var a = 0.5; var t = 0.0; for (var i = 0; i < 5; i++) { t += a * vn(uv, vec2f(n), s + f32(i) * 17.0); n *= 2.0; a *= 0.5; } return t / 0.96875; }
/** The same with its own number of cells each way, for streaks. */
fn fba(uv: vec2f, n0: vec2f, s: f32) -> f32 { var n = n0; var a = 0.5; var t = 0.0; for (var i = 0; i < 5; i++) { t += a * vn(uv, n, s + f32(i) * 17.0); n *= 2.0; a *= 0.5; } return t / 0.96875; }
/** Cells: distance to the centre, distance to the edge, random number. */
fn cells(uv: vec2f, n: vec2f, s: f32, loose: f32) -> vec3f {
  let p = uv * n; let i = floor(p); let f = fract(p); var mr: vec2f; var mg: vec2f; var md = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let g = vec2f(f32(x), f32(y)); let r = g + 0.5 + loose * (h22(wrap2(i + g, n) + s) - 0.5) - f; let d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } } }
  var e = 9.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let g = mg + vec2f(f32(x), f32(y)); let r = g + 0.5 + loose * (h22(wrap2(i + g, n) + s) - 0.5) - f; if (dot(mr - r, mr - r) > 1e-5) { e = min(e, dot(0.5 * (mr + r), normalize(r - mr))); } } }
  return vec3f(sqrt(md), e, h21(wrap2(i + mg, n) + s + 7.7));
}
/** Scattered stems or needles: how close the topmost one is, its random number, and its layer. */
fn straws(uv: vec2f, n: f32, s: f32, len: f32, w: f32) -> vec3f {
  let p = uv * n; let i = floor(p); let f = fract(p); var best = vec3f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
      let g = vec2f(f32(x), f32(y)); let id = wrap2(i + g, vec2f(n)) + s; let r = h22(id); let a = h21(id + 3.1) * 6.2832; let top = h21(id + 9.4);
      let d = vec2f(cos(a), sin(a)); let q = f - g - r; let t = clamp(dot(q, d), -len, len); let curve = (t * t / len - len * 0.3) * (r.x - 0.5) * 0.9;
      var k = 1.0 - abs(dot(q, vec2f(-d.y, d.x)) - curve) / (w * (1.0 - 0.7 * abs(t) / len)); k *= step(abs(dot(q, d)), len);
      if (k > 0.0 && top > best.z) { best = vec3f(sqrt(k), h21(id + 5.5), top); }
    }
  }
  return best;
}
/** Old footprints: oval hollows lying every way, each with a low rim. Below 0 in the hollows. */
fn trodden(uv: vec2f, n: f32, s: f32, keep: f32, size: f32) -> f32 {
  let p = uv * n; let i = floor(p); let f = fract(p); var t = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let id = wrap2(i + g, vec2f(n)) + s; let r = h22(id); if (h21(id + 4.4) > keep) { continue; }
      let a = h21(id + 2.2) * 6.2832; let wide = size * (0.7 + 0.5 * h21(id + 6.1)); let deep = 0.45 + 0.55 * h21(id + 8.3); var q = f - g - 0.5 - 0.7 * (r - 0.5); q = vec2f(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a));
      let d = length(q * vec2f(1.0, 1.35 + 0.6 * r.y)) / wide; t += deep * (-rise(1.25, 0.05, d) + 0.24 * exp(-(d - 1.3) * (d - 1.3) / 0.1296));
    }
  }
  return max(t, -1.3);
}
fn smoothBox(q: vec2f, h: vec2f, r: f32) -> f32 { let d = abs(q) - h + r; return r - length(max(d, vec2f(0.0))) - min(max(d.x, d.y), 0.0); }
