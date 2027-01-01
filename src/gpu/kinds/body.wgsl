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
  let ragged = n3(vec3f(X * 620.0 - f.y * 420.0, f.y * 300.0, 8.0)) - 0.5; let brow = front * rise(-0.02, 0.22, b + 0.20 * (hairs - 0.5)) * rise(1.05, 0.70, b) * rise(thick * 2.2, thick * 0.1, abs(f.y - mid) + (0.0034 * (hairs - 0.5) + 0.0024 * ragged) * near);
  c = mix(c, hair * 0.9, brow * (0.34 + 0.42 * hairs)); (*bump) += 0.0005 * hairs * brow;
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

// From here on for the renderer of our own alone.
/** How much of the sky the hollows of a face lose, 0 to 1: the sockets of the eyes, beside and under the nose, under the lower lip, behind the jaw and under the chin. Light from the whole sky does not know them by itself, and without them a head is a mannequin's. `f` as for `paintFace`. */
fn faceHollow(f: vec3f) -> f32 {
  let X = abs(f.x); let front = rise(0.24, 0.27, f.z); var h = 0.0; let g = vec2f(X, f.y);
  h = max(h, 0.52 * front * rise(0.020, 0.004, length((g - vec2f(0.0235, 1.5935)) * vec2f(0.85, 1.25)))); h = max(h, 0.40 * front * rise(0.019, 0.007, length((g - vec2f(0.0330, 1.5830)) * vec2f(0.75, 1.5))));
  h = max(h, 0.50 * front * rise(0.0125, 0.003, length((g - vec2f(0.0085, 1.5475)) * vec2f(0.9, 1.9)))); h = max(h, 0.16 * front * rise(0.0045, 0.0, abs(X - 0.0165 - (1.557 - f.y) * 0.55)) * rise(1.560, 1.552, f.y) * rise(1.526, 1.538, f.y));
  h = max(h, 0.42 * front * rise(0.0085, 0.0, abs(f.y - 1.5165)) * rise(0.022, 0.008, X)); h = max(h, 0.30 * front * rise(0.0040, 0.0, abs(f.y - 1.5298)) * rise(0.027, 0.020, X));
  let jaw = 1.4900 + 0.030 * rise(0.030, 0.070, X) + 0.10 * max(0.0, 0.285 - f.z) * rise(0.02, 0.06, X); h = max(h, 0.66 * rise(jaw + 0.010, jaw - 0.045, f.y) * rise(1.400, 1.455, f.y) * rise(0.16, 0.22, f.z));
  let ear = rise(0.0735, 0.0780, X); return max(h, 0.50 * ear * rise(0.014, 0.004, length((vec2f(f.z, f.y) - vec2f(0.214, 1.577)) * vec2f(1.2, 0.8))));
}
/** Skin is never one colour: yellower where bone lies under it, redder where blood does, greyer where a beard is shaved. */
fn livedSkin(c: vec3f, f: vec3f, man: f32, near: f32) -> vec3f {
  let X = abs(f.x); let front = rise(0.24, 0.28, f.z); let y = f.y; let blotch = n3(f * 62.0) * 0.6 + n3(f * 140.0) * 0.4 - 0.5;
  let cheek = front * rise(0.028, 0.006, length((vec2f(X, y) - vec2f(0.041, 1.556)) * vec2f(1.0, 1.2))); let tip = rise(0.018, 0.006, length(f - vec3f(0.0, 1.558, 0.334))); let brow = front * rise(1.612, 1.632, y); let chin = front * rise(1.520, 1.506, y) * (1.0 - cheek);
  var k = mix(vec3f(1.0), vec3f(1.06, 0.80, 0.74), saturate(0.20 * cheek + 0.14 * tip + 0.25 * blotch * (0.5 + cheek))); k *= mix(vec3f(1.0), vec3f(0.97, 0.985, 0.90), 0.6 * brow); k *= mix(vec3f(1.0), vec3f(0.84, 0.90, 0.96), 0.38 * man * max(chin, front * rise(0.016, 0.006, abs(y - 1.5415)) * rise(0.030, 0.020, X)));
  return c * k * (1.0 + 0.07 * blotch) * (1.0 - 0.05 * near * rise(0.78, 0.92, n3(f * 420.0)));
}
/** Strands: single hairs, half a millimetre apart, within soft differences a few centimetres broad. Where a point of the picture is broader than they are they melt into one even colour: streaks that outlast them look like grained wood. */
fn combing(f: vec3f, px: f32) -> f32 {
  let a = atan2(f.x, f.z - 0.165); let r = length(f.xz - vec2f(0.0, 0.165)); let fine = n3(vec3f(a * 190.0 + 3.0 * n3(f * 22.0), f.y * 9.0, r * 60.0)) - 0.5; let mid = n3(vec3f(a * 70.0, f.y * 7.0, r * 30.0)) - 0.5; let broad = n3(vec3f(a * 4.0, f.y * 9.0, 3.0)) - 0.5;
  return 1.0 + 0.75 * fine * rise(0.0010, 0.0003, px) + 0.34 * mid * rise(0.0024, 0.0008, px) + 0.16 * broad;
}
/** Ears and the wings of the nose are thin: the sun comes through them. */
fn lightThrough(f: vec3f) -> f32 { return max(rise(0.072, 0.079, abs(f.x)), rise(0.016, 0.008, length(f - vec3f(0.0, 1.553, 0.326)))); }
