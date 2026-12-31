// Presses shoes and wheels into the map of the sand, and lets the wind smooth it. The first row of the map is where a place counts 0.
#include "lib/glsl.wgsl"
override SPAN = 32.0; // metres
const FOOT = 0; const CLEAR = 2; const STRIPES = 16.0;

struct Mark { @builtin(position) at: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) how: vec4f }
/** `at`: place and which way is ahead. `how`: half length, half width, kind, and depth in metres (below zero for a left foot). */
@vertex fn mark(@builtin(vertex_index) i: u32, @location(0) at: vec4f, @location(1) how: vec4f) -> Mark {
  let q = (vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0) * how.yx; let w = at.xy + at.zw * q.y + vec2f(at.w, -at.z) * q.x;
  return Mark(vec4f(w.x / SPAN * 2.0 - 1.0, 1.0 - w.y / SPAN * 2.0, 0.0, 1.0), q, how);
}
fn rod(p: vec2f, a: vec2f, b: vec2f, ra: f32, rb: f32) -> f32 { let v = b - a; let t = saturate(dot(p - a, v) / dot(v, v)); return length(p - a - v * t) - mix(ra, rb, t); }
@fragment fn pressed(m: Mark) -> @location(0) vec4f {
  let kind = i32(m.how.z + 0.5); if (kind == CLEAR) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let deep = abs(m.how.w); var d: f32; var h: f32;
  if (kind == FOOT) {
    // Heel, waist and ball of a shoe; the heel and the toes go deepest and push up a rim.
    let q = vec2f(m.q.x * sign(m.how.w), m.q.y); d = min(rod(q, vec2f(0.0, -0.095), vec2f(0.004, -0.02), 0.033, 0.028), rod(q, vec2f(0.004, -0.02), vec2f(-0.002, 0.075), 0.030, 0.045)); d = min(d, rod(q, vec2f(-0.004, 0.07), vec2f(-0.012, 0.105), 0.043, 0.030));
    let tread = 0.16 * rise(0.2, 0.8, abs(fract(q.y / 0.026) - 0.5) * 2.0) * rise(-0.004, -0.014, d);
    h = -deep * rise(0.013, -0.024, d) * (0.72 + 0.28 * rise(0.02, 0.10, abs(q.y)) - tread) + deep * 0.30 * exp(-(d - 0.024) * (d - 0.024) / 0.000225) * (1.0 + 0.8 * rise(0.0, 0.1, -q.y));
  } else { d = abs(m.q.x) - 0.026; h = -deep * rise(0.012, -0.018, d) * (0.88 + 0.12 * cos(m.q.x * 420.0)) + deep * 0.42 * exp(-(d - 0.024) * (d - 0.024) / 0.000256); }
  return vec4f(h, 1.0, 0.0, rise(0.065, 0.030, d));
}

struct Stripe { @builtin(position) at: vec4f, @location(0) @interpolate(flat) less: f32 }
/** Wind and trickling grains: `wind` holds where the stripe begins, 0 to 1, and the share of its depth that goes. */
@vertex fn stripe(@builtin(vertex_index) i: u32, @location(0) wind: vec4f) -> Stripe { return Stripe(vec4f(f32(i & 1u) * 2.0 - 1.0, 1.0 - (wind.x + f32(i >> 1u) / STRIPES) * 2.0, 0.0, 1.0), wind.y); }
@fragment fn blown(s: Stripe) -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, s.less); }
