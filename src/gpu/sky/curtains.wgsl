// Northern lights: three folded curtains north of Helsinki, 100 to 300 km up, drawn into a picture of the northern half of the sky. Line by line after src/world/aurora.ts.
#include "sky/common.wgsl"
struct Night { time: f32, first: u32, past: u32 } // the columns drawn this time
@group(0) @binding(0) var<uniform> night: Night;
@group(0) @binding(1) var picture: texture_storage_2d<rgba16float, write>;
fn h1(x: f32) -> f32 { var n = fract(x * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
fn n1(x: f32) -> f32 { let i = floor(x); var f = x - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(h1(i), h1(i + 1.0), f); }
// How far a point (km) is in front of or behind a curtain. It hangs in large slow waves with smaller folds in them.
fn off(p: vec2f, away: f32, k: f32) -> f32 {
  let x = p.x + 16.0 * (n1(p.y / 24.0 + k * 7.0 + night.time * 0.020) - 0.5);
  return p.y - away - 74.0 * (n1(x / 96.0 + k * 31.7 + night.time * 0.012) - 0.5) - 30.0 * (n1(x / 31.0 - k * 17.3 - night.time * 0.022) - 0.5) - 9.0 * (n1(x / 9.0 + k * 5.1 + night.time * 0.045) - 0.5);
}
fn act(x: f32, f: f32) -> f32 { return ramp(0.30, 0.78, n1(x / 170.0 + f * 11.0 + night.time * 0.016)) * (0.55 + 0.45 * n1(night.time * 0.05 + f * 9.0)); }
/** The light where a ray goes through the sheet between two heights, one on each side of it. Seen along the sheet there is more of it, which draws its folds. */
fn sheet(low: f32, atLow: f32, high: f32, atHigh: f32, go: vec2f, slant: f32, away: f32, f: f32) -> vec3f {
  var h0 = low; var g0 = atLow; var h2 = high; var at = mix(low, high, atLow / (atLow - atHigh));
  for (var n = 0; n < 8; n++) { let gm = off(go * at, away, f); if (gm * g0 > 0.0) { h0 = at; g0 = gm; } else { h2 = at; } at = 0.5 * (h0 + h2); }
  let q = go * at; let x = q.x;
  // How steeply it goes through, measured close by.
  let lean = abs(off(go * (at + 0.4), away, f) - off(go * (at - 0.4), away, f)) / (0.8 * length(vec2f(slant, 1.0)));
  let edge = ramp(0.02, 0.22, lean) / sqrt(0.10 + lean * lean);
  // Bundles of rays, and single rays in the nearer curtains; far off they run together.
  let near = ramp(420.0, 130.0, length(q)); let broad = n1(x * 0.075 + f * 13.0 + night.time * 0.035); var ray = 0.42 * broad + 0.36 * n1(x * 0.24 + f * 3.0 + night.time * 0.10) + 0.22 * mix(0.5, n1(x * 0.72 - night.time * 0.17 + f * 19.0), near); ray = ramp(0.18, 0.86, ray);
  let foot = 97.0 + 9.0 * n1(x / 22.0 + f * 4.0); let up = at - foot;
  let body = ramp(-5.0, 9.0, up) * exp(-max(up, 0.0) / (17.0 + 58.0 * ray)) * (0.22 + 1.05 * ray * ray); let here = act(x, f);
  var c = mix(vec3f(0.20, 1.0, 0.36), vec3f(0.50, 0.24, 0.62), ramp(30.0, 130.0, up)); c = mix(c, vec3f(0.95, 0.34, 0.52), 0.45 * ramp(7.0, -1.0, up) * here);
  return c * body * here * edge * select(select(0.085, 0.115, f < 1.5), 0.135, f < 0.5);
}
const STEPS = 84; const LOW = 92.0; const HIGH = 330.0; const FOLD = 100.0;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let spot = vec2u(id.x + night.first, id.y); if (spot.x >= night.past) { return; } let uv = (vec2f(spot) + 0.5) / vec2f(textureDimensions(picture));
  let a = (uv.x - 1.0) * 3.14159265; let y = uv.y * uv.y; var sum = vec3f(0.0);
  if (y > 0.02 && y < 0.995) {
    // x east, y north, both per km of height.
    let slant = sqrt(1.0 - y * y) / y; let go = vec2f(cos(a), -sin(a)) * slant;
    for (var k = 0; k < 3; k++) {
      let f = f32(k); let away = select(select(350.0, 215.0, k == 1), 118.0, k == 0); var before = 0.0; var hBefore = LOW; var first = 0.0; var hFirst = LOW;
      // Only where the curtain can hang, or the steps are wider than its folds and rays break into teeth.
      let start = clamp((away - FOLD) / max(go.y, 1e-3), LOW, HIGH); let end = clamp((away + FOLD) / max(go.y, 1e-3), LOW, HIGH); if (end - start < 0.01) { continue; }
      for (var i = 0; i <= STEPS; i++) {
        let s = f32(i) / f32(STEPS); let h = start + (end - start) * s * (0.45 + 0.55 * s); let p = go * h; let g = off(p, away, f);
        if (i > 0) {
          // A faint veil round the curtain.
          let veil = exp(-g * g / 500.0) * ramp(94.0, 112.0, h) * exp(-(h - 98.0) / 42.0) * (h - hBefore) * 0.0021; sum += veil * act(p.x, f) * vec3f(0.16, 1.0, 0.46);
          if (g * before < 0.0) { sum += sheet(hBefore, before, h, g, go, slant, away, f); }
          else if (i > 1 && first * before > 0.0 && abs(before) < abs(first) && abs(before) <= abs(g)) {
            // It came close and turned away: seen along a fold it may have gone in and out between two looks. Left out, such places came and went from row to row, and the rays had teeth.
            var a0 = hFirst; var a1 = h; let way = sign(before);
            for (var n = 0; n < 9; n++) { let p0 = mix(a0, a1, 0.38); let p1 = mix(a0, a1, 0.62); if (off(go * p0, away, f) * way < off(go * p1, away, f) * way) { a1 = p1; } else { a0 = p0; } }
            let turn = 0.5 * (a0 + a1); let low = off(go * turn, away, f);
            if (low * way < 0.0) { sum += sheet(hFirst, first, turn, low, go, slant, away, f) + sheet(turn, low, h, g, go, slant, away, f); }
          }
        }
        first = before; hFirst = hBefore; before = g; hBefore = h;
      }
    }
    // Thick air near the horizon, and nothing at the seams: due east and west, and straight up.
    sum *= ramp(0.03, 0.20, y) * ramp(0.0, 0.30, -sin(a)) * ramp(0.985, 0.90, y);
  }
  textureStore(picture, spot, vec4f(sum, 1.0));
}
