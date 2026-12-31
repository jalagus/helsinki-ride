// Exposure, glow in the lens, film-like tone and colour, and the way to the screen. After FINISH in src/world/post.ts: every number was judged by eye there, so none is to be changed here alone.
#include "picture/shot.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var meter: texture_2d<f32>;
@group(0) @binding(4) var by: sampler;
/** A film-like curve with a toe, a straight middle and a shoulder (Uchimura, Gran Turismo). */
fn curve(x: vec3f) -> vec3f {
  const P = 1.0; const a = 1.04; const m = 0.19; const l = 0.40; const c = 1.24; const l0 = (P - m) * l / a; const S0 = m + l0; const S1 = m + a * l0; const CP = -a * P / (P - S1);
  let w0 = 1.0 - smoothstep(vec3f(0.0), vec3f(m), x); let w2 = step(vec3f(S0), x); let w1 = 1.0 - w0 - w2;
  return m * pow(max(x, vec3f(0.0)) / m, vec3f(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(CP * (x - S0))) * w2;
}
fn film(c: vec3f) -> vec3f {
  var t = curve(c);
  // Very bright colours turn paler on film, but keep a little of their hue.
  t = mix(t, c / max(max(c.r, max(c.g, c.b)), 1e-5) * max(t.r, max(t.g, t.b)), 0.18);
  // At night eyes see less colour.
  t = max(mix(vec3f(luma(t)), t, mix(1.0, 0.84, ramp(2.2, 3.0, shot.exposure))), vec3f(0.0)); let g = pow(t, vec3f(0.4545));
  // Cool shadows, warm highlights.
  return g * mix(vec3f(0.976, 0.982, 1.046), vec3f(1.022, 1.0, 0.970), ramp(0.12, 0.72, dot(g, vec3f(0.333))));
}
/** The canvas turns light into what a screen is told by itself: take that off, for `film` has done it. */
fn undone(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn at_(uv: vec2f) -> vec3f { return textureSampleLevel(picture, by, uv, 0.0).rgb; }
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(picture)); let uv = at.xy * shot.out.zw; var c = at_(uv);
  // Sharpen, but never past the neighbours' own range.
  let a = at_(uv + vec2f(p.x, 0.0)); let b = at_(uv - vec2f(p.x, 0.0)); let d = at_(uv + vec2f(0.0, p.y)); let e = at_(uv - vec2f(0.0, p.y));
  c = clamp(c + (c * 4.0 - a - b - d - e) * 0.30, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
  // Glow in the lens: the blurred copies are added up, six of them.
  c = mix(c, textureSampleLevel(bloom, by, uv, 0.0).rgb / 6.0, 0.055); var light = shot.exposure * exp2(textureLoad(meter, vec2i(0), 0).r) * 0.74;
  // Lift dark parts of the view and hold back bright ones, as eyes do when they move from one to the other.
  let around = luma(textureSampleLevel(bloom, by, uv, 2.0).rgb) * 0.25 * light; light *= clamp(pow(0.20 / max(around, 1e-4), 0.22), 0.72, mix(1.45, 1.15, ramp(2.2, 3.0, shot.exposure)));
  let q = uv - 0.5; light *= 1.0 - dot(q, q) * 0.34; c = film(c * light);
  let n = fract(sin(dot(at.xy + fract(shot.time) * 61.0, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4f(undone(saturate((c + n * 0.009) * (1.0 - shot.dark))), 1.0);
}
