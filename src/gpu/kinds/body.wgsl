// What people are painted with, whoever draws them: noise, the paint of a face, wrinkles of cloth. A port of `NOISE_GLSL`, `FACE_GLSL` and `CREASE_GLSL` in src/game/head.ts: change both together.
#include "lib/bump.wgsl"
fn h3(p0: vec3f) -> f32 { var p = p0; p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
fn n3(p: vec3f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3f(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3f(0.0, 1.0, 0.0)), h3(i + vec3f(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(h3(i + vec3f(0.0, 0.0, 1.0)), h3(i + vec3f(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3f(0.0, 1.0, 1.0)), h3(i + vec3f(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
fn hairline(a: f32) -> f32 { return 1.664 - 0.026 * rise(0.30, 0.85, a) - 0.055 * rise(0.80, 1.03, a) + 0.022 * rise(1.08, 1.22, a) - 0.034 * rise(1.62, 1.85, a) - 0.050 * rise(1.85, 2.5, a); }
fn paintSkin(c: vec3f, q: vec3f, near: f32, bump: ptr<function, f32>) -> vec3f {
  let blot = 0.5 + 0.55 * (n3(q * 38.0) * 0.6 + n3(q * 95.0) * 0.4 - 0.5); let pore = n3(q * 900.0);
  (*bump) = 0.00006 * pore + 0.00010 * n3(q * 330.0);
  return c * mix(vec3f(1.09, 0.95, 0.91), vec3f(0.93, 1.02, 1.06), blot) * (0.93 + 0.07 * blot + 0.10 * pore * near) * (1.0 - 0.10 * near * rise(0.80, 0.95, n3(q * 190.0)));
}
fn paintFace(c0: vec3f, f0: vec3f, hair: vec3f, beard: f32, soft: f32, age: f32, near: f32, bump: ptr<function, f32>) -> vec3f { var c = c0; var f = f0;
  let high = f.y; { let t = 1.583 - f.y; if (t > 0.0) { f.y += 0.1667 * (t - 0.006 * (1.0 - exp(-t / 0.006))); } }
  let X = abs(f.x); let front = rise(0.255, 0.275, f.z);
  // Blood shows at the nose, the cheeks, the ears and round the eyes.
  let warm = rise(0.024, 0.0, length(f - vec3f(0.0, 1.560, 0.334))) * 0.55 + rise(0.046, 0.0, length((vec3f(X, f.yz) - vec3f(0.040, 1.554, 0.296)) * vec3f(1.0, 1.25, 1.0))) * (0.20 + 0.16 * soft) + rise(0.071, 0.080, X) * 0.55 + 0.2 * rise(0.02, 0.0, length(f - vec3f(0.0, 1.502, 0.318)));
  c *= mix(vec3f(1.0), vec3f(1.06, 0.86, 0.82), saturate(warm));
  let u = X - 0.0315; let v = high - 1.5885; let w_ = max(0.0, 1.0 - u * u / 0.000216); let open = 0.0044 * pow(w_, 0.8) * (1.0 - 9.0 * u); let shut = 0.0049 * w_ * (1.0 + 9.0 * u); let eye = front * rise(0.024, 0.012, abs(u));
  c *= 1.0 - eye * 0.13 * rise(0.016, 0.004, abs(v)) * (1.0 - 0.4 * soft + 0.8 * age);
  // Lashes along the upper lid, a crease above it, a soft shade along the lower one.
  let up = v - open;
  c *= 1.0 - eye * rise(0.0172, 0.0155, abs(u)) * (0.85 * rise(0.0022, 0.0009, abs(up - 0.0006)) + 0.28 * rise(0.0012, 0.0, abs(up - 0.0030)) + (0.25 + 0.15 * soft) * rise(0.0016, 0.0, abs(v + shut + 0.0006)));
  // Brows: thick by the nose, thin at the temple, made of hairs.
  let b = saturate((X - 0.0115) / 0.0385); let mid = 1.6035 + mix(0.0040, 0.0060, soft) * sin(b * 2.45) + 0.0015 * soft; let thick = mix(0.0042, 0.0014, b * b) * mix(1.0, 0.62, soft); let hairs = n3(vec3f(X * 1500.0 - f.y * 1100.0, f.y * 500.0 + X * 260.0, 3.0));
  let brow = front * rise(0.0, 0.14, b + 0.08 * (hairs - 0.5)) * rise(1.0, 0.85, b) * rise(thick * 1.7, thick * 0.3, abs(f.y - mid) + 0.0030 * (hairs - 0.5) * near);
  c = mix(c, hair * 0.9, brow * (0.45 + 0.40 * hairs)); (*bump) += 0.0005 * hairs * brow;
  // Lips.
  let w = X / 0.0238; let hi = 1.5300 + 0.0066 * (1.0 - w * w) - 0.0014 * rise(0.004, 0.0, X); let lo = 1.5296 - 0.0076 * (1.0 - w * w); let lips = front * rise(1.0, 0.86, w) * rise(-0.0009, 0.0007, min(hi - f.y, f.y - lo));
  c *= mix(vec3f(1.0), mix(vec3f(0.90, 0.70, 0.67), vec3f(0.88, 0.58, 0.57), soft), lips * 0.85); c *= 1.0 - 0.45 * front * rise(1.02, 0.9, w) * rise(0.0011, 0.0003, abs(f.y - 1.5298));
  // Beard: chin, jaw and lip, ending in an uneven line on the cheek.
  let dots = n3(f * vec3f(1700.0, 900.0, 1700.0)); let edge = 1.549 - 0.018 * rise(0.020, 0.045, X) + 0.030 * rise(0.050, 0.066, X); let jaw = rise(0.010, -0.009, f.y - edge - 0.005 * (n3(f * 260.0) - 0.5)) * rise(1.482, 1.497, f.y + 0.25 * (0.30 - f.z)) * rise(0.212, 0.242, f.z) * (1.0 - lips) * rise(0.004, 0.009, length(vec2f(X * 0.5, f.y - 1.5165)) + 0.004);
  c = mix(c, mix(c, hair, 0.75) * (0.75 + 0.5 * dots), jaw * saturate(beard * 1.15 - 0.25 * (1.0 - dots))); (*bump) += 0.00016 * dots * jaw * beard;
  // Lines of age across the forehead, beside the eyes and from the nose to the mouth.
  if (age > 0.01) { let g = 0.5 + 0.5 * sin((f.y + 0.004 * sin(f.x * 60.0)) * 720.0); let lines = front * rise(1.618, 1.626, f.y) * rise(1.658, 1.650, f.y) * rise(0.05, 0.035, X) * pow(g, 6.0) + front * rise(0.0016, 0.0, abs((X - 0.0165) - (1.555 - f.y) * 0.62)) * rise(1.558, 1.552, f.y) * rise(1.524, 1.530, f.y);
    c *= 1.0 - 0.22 * age * lines; (*bump) -= 0.0008 * age * lines; }
  return c;
}
/** How much of the skin is under hair cut to the usual line. */
fn scalp(f: vec3f) -> f32 { let a = atan2(abs(f.x), f.z - 0.212); let s = n3(vec3f(f.x * 500.0, f.y * 60.0, f.z * 500.0)); return rise(-0.002, 0.018, f.y - hairline(a) - 0.014 * (s - 0.5)) * step(abs(f.x), 0.0795); }
// Wrinkles of cloth: long soft ridges that run aslant in two directions, and end.
fn crease(p: vec3f) -> f32 { let w = p + 0.022 * vec3f(n3(p * 12.0), n3(p * 12.0 + 9.0), n3(p * 12.0 + 21.0));
  let a = n3(vec3f(dot(w, vec3f(0.80, 0.60, 0.25)) * 8.0, dot(w, vec3f(-0.60, 0.80, 0.10)) * 34.0, w.z * 13.0)); let b = n3(vec3f(dot(w, vec3f(0.80, -0.60, 0.25)) * 8.0, dot(w, vec3f(0.60, 0.80, 0.10)) * 34.0, w.z * 13.0 + 5.0));
  return rise(0.42, 1.0, a) * 0.65 + rise(0.42, 1.0, b) * 0.65; }
