// Light thrown back by whatever it falls on, in a block of points round the viewer, as src/world/bounce.ts works it out for WebGL (its comments say why).
#include "lib/open.wgsl"
#include "sky/lookup.wgsl"
#include "sky/shine.wgsl"
#include "lib/clouds.wgsl"
struct Own {
  mid: vec2f, half: f32, level: f32, // of the maps of houses, trees and ground
  seen: vec2f, seenHalf: f32, layer: u32, // of the sky view
  old: vec2f, at: vec2f, // middle of the block that is shown, and of the new one
  sun: vec3f, windows: f32, light: vec3f, share: f32, // the sun's colour times its power
  shift: vec2i, first: u32, fresh: f32,
  lampMid: vec2f, lampHalf: f32, lampOn: f32,
}
@group(0) @binding(0) var<uniform> own: Own;
@group(0) @binding(1) var by: sampler;
@group(0) @binding(2) var top: texture_2d<f32>;
@group(0) @binding(3) var wood: texture_2d<f32>;
@group(0) @binding(4) var landMap: texture_2d<f32>;
@group(0) @binding(5) var groundMap: texture_2d<f32>;
@group(0) @binding(6) var walls: texture_2d<f32>;
@group(0) @binding(7) var seenMap: texture_2d_array<f32>;
@group(0) @binding(8) var before: texture_3d<f32>;
@group(0) @binding(9) var made: texture_storage_3d<rgba16float, write>;
@group(0) @binding(10) var<uniform> heaven: Heaven;
@group(0) @binding(11) var skyMap: texture_2d<f32>;
@group(0) @binding(12) var auroraMap: texture_2d<f32>;
@group(0) @binding(13) var skyBy: sampler;
@group(0) @binding(14) var skyShine: texture_cube<f32>;
@group(0) @binding(15) var fresh: texture_3d<f32>;
@group(0) @binding(16) var lampMap: texture_2d<f32>;

fn hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn uvOf(p: vec2f) -> vec2f { return (p - own.mid) / (2.0 * own.half) + 0.5; }
fn spot(p: vec2f) -> vec2i { let n = vec2i(textureDimensions(top)); return clamp(vec2i(floor(uvOf(p) * vec2f(n))), vec2i(0), n - 1); }
fn land(p: vec2f) -> f32 { return textureSampleLevel(landMap, by, ((p - own.mid + own.half) / GRID + 0.5) / vec2f(textureDimensions(landMap)), 0.0).r; }
fn shut(y: f32, h: vec2f) -> bool { return y < h.r && y > h.g; }
fn house(p: vec2f) -> vec2f { return textureLoad(top, spot(p), 0).rg; }
fn roofAt(p: vec2f) -> f32 { return house(p).r; }
/** How much of the sun gets to a point. */
fn sunTo(p: vec3f) -> f32 {
  if (max(own.light.r, own.light.b) <= 0.0) { return 0.0; } var s = cloudShade(p.xz); var t = 1.6;
  for (var k = 0; k < 11; k++) {
    let q = p + own.sun * t; if (q.y > 95.0) { break; } if (q.y < land(q.xz) || shut(q.y, house(q.xz))) { return 0.0; }
    let w = textureLoad(wood, spot(q.xz), 0).rgb; if (q.y < w.r && q.y > w.g) { s *= exp(-w.b * min(t * 0.40, 7.0)); } t *= 1.44;
  }
  return s;
}
/** The light on a surface at p facing n, all but its own colour. */
fn litAt(p: vec3f, n: vec3f, above: vec3f) -> vec3f {
  let h = p.y - land(p.xz); let l = saturate(h / 45.0); var v = textureSampleLevel(seenMap, by, (p.xz - own.seen) / (2.0 * own.seenHalf) + 0.5, select(select(4, 2, l < 0.28), 0, l < 0.05), 0.0); v = vec4f(v.x, v.yzw * 2.0 - 1.0);
  let nl = dot(n, own.sun); var sum = above * saturate(v.x * 0.5 + dot(v.yzw, n)); if (nl > 0.0) { sum += own.light * 0.31831 * nl * sunTo(p); }
  if (own.lampOn > 0.001) { let m = textureSampleLevel(lampMap, by, (p.xz - own.lampMid) / (2.0 * own.lampHalf) + 0.5, 0.0); sum += vec3f(1.0, 0.66, 0.36) * (m.b * m.b * own.lampOn * select(0.4, 0.8, n.y > 0.5) * smoothstep(-2.0, 1.0, m.a * 64.0 - p.y)); }
  let uv = (p.xz - own.old) / (FLOW * GRID) + 0.5; if (own.fresh < 0.5 && all(abs(uv - 0.5) < vec2f(0.49))) { let f = flowIn(before, by, uv, levelOf(h)); sum += max(f.mean + 2.0 * along(f, n), vec3f(0.0)); }
  return sum;
}
@compute @workgroup_size(8, 8) fn trace(@builtin(global_invocation_id) g: vec3u) {
  let cell = vec3u(g.x, g.y + own.first, own.layer); let here = own.at + ((vec2f(cell.xy) + 0.5) / FLOW - 0.5) * FLOW * GRID; let at = vec3f(here.x, land(here) + own.level, here.y);
  // Nothing to see inside a house; marked so, and filled from the neighbours.
  if (shut(at.y + 0.3, house(here)) || max(abs(here.x - own.mid.x), abs(here.y - own.mid.y)) > own.half - 4.0) { textureStore(made, cell, vec4f(-1.0, 0.0, 0.0, 0.0)); textureStore(made, cell + vec3u(0, 0, 6), vec4f(0.0)); textureStore(made, cell + vec3u(0, 0, 12), vec4f(0.0)); return; }
  let above = skyLight(vec3f(0.0, 1.0, 0.0)); let turn = hash(here * 0.37 + own.level * 7.0); var r = vec4f(0.0); var g_ = r; var b = r;
  for (var i = 0; i < 40; i++) {
    // Even all round.
    let up = 1.0 - (f32(i) + 0.5) / 20.0; let phi = f32(i) * 2.3999632 + turn * 6.2831853; let across = sqrt(1.0 - up * up); let d = vec3f(cos(phi) * across, up, sin(phi) * across); var t = 0.9; var open = 1.0; var got = vec3f(0.0); var last = at;
    for (var k = 0; k < 15; k++) {
      let p = at + d * t; if (p.y > 95.0 && up > 0.0) { break; } let h = house(p.xz); let low = land(p.xz);
      if (shut(p.y, h)) {
        if (last.y > h.r) { got += open * vec3f(0.12, 0.11, 0.10) * litAt(vec3f(last.x, h.r + 0.2, last.z), vec3f(0.0, 1.0, 0.0), above); }
        // Up against what hangs overhead.
        else if (last.y <= h.g) { got += open * vec3f(0.30, 0.28, 0.25) * litAt(vec3f(last.x, h.g - 0.3, last.z), vec3f(0.0, -1.0, 0.0), above); }
        else {
          let ahead = normalize(d.xz + 1e-4); let e = vec2f(roofAt(p.xz + vec2f(3.0, 0.0)) - roofAt(p.xz - vec2f(3.0, 0.0)), roofAt(p.xz + vec2f(0.0, 3.0)) - roofAt(p.xz - vec2f(0.0, 3.0))); var away = select(e, -e, dot(e, d.xz) > 0.0); if (length(away) > 0.5) { away = normalize(away); } else { away = -ahead; }
          let w = textureSampleLevel(walls, by, uvOf(p.xz + ahead * 1.2), 0.0); let paint = select(vec3f(0.42, 0.36, 0.29), w.rgb / max(w.a, 0.01), w.a > 0.1); let n = vec3f(away.x, 0.0, away.y);
          // About a quarter of a wall is glass.
          got += open * (paint * 0.72 * litAt(last + n * 0.5, n, above) + vec3f(1.0, 0.62, 0.30) * own.windows);
        }
        open = 0.0; break;
      }
      if (p.y < low) {
        let a = max(last.y - land(last.xz), 0.0); let c = low - p.y; var q = mix(last, p, a / (a + c + 1e-3)); q.y = land(q.xz);
        got += open * textureSampleLevel(groundMap, by, uvOf(q.xz), 1.0).rgb * litAt(q + vec3f(0.0, 0.25, 0.0), vec3f(0.0, 1.0, 0.0), above); open = 0.0; break;
      }
      let w = textureLoad(wood, spot(p.xz), 0).rgb;
      if (p.y < w.r && p.y > w.g) {
        let keep = exp(-w.b * min(t * 0.32, 7.0)); let deep = exp(-w.b * (w.r - p.y) * 0.9);
        got += open * (1.0 - keep) * vec3f(0.105, 0.135, 0.045) * (own.light * 0.31831 * 0.55 * deep * cloudShade(p.xz) + above * (0.25 + 0.5 * deep)); open *= keep;
      }
      last = p; t *= 1.36;
    }
    got = min(got, vec3f(20.0)); r += vec4f(1.0, d) * got.r; g_ += vec4f(1.0, d) * got.g; b += vec4f(1.0, d) * got.b;
  }
  textureStore(made, cell, r / 40.0); textureStore(made, cell + vec3u(0, 0, 6), g_ / 40.0); textureStore(made, cell + vec3u(0, 0, 12), b / 40.0);
}
/** Move what is shown a step towards the newest, evening out what neighbours disagree about. */
@compute @workgroup_size(8, 8) fn blend(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let l = i32(id.z); let end = i32(FLOW) - 1; var r = vec4f(0.0); var g = r; var b = r; var all_ = 0.0; let mine = textureLoad(fresh, vec3i(p, l), 0).x;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = vec3i(clamp(p + vec2i(x, y), vec2i(0), vec2i(end)), l); let c = textureLoad(fresh, q, 0); if (c.x < 0.0) { continue; }
    let w = exp(-f32(x * x + y * y) * select(0.5, 0.8, mine >= 0.0)); r += c * w; g += textureLoad(fresh, q + vec3i(0, 0, 6), 0) * w; b += textureLoad(fresh, q + vec3i(0, 0, 12), 0) * w; all_ += w;
  } }
  if (all_ > 0.0) { r /= all_; g /= all_; b /= all_; }
  let o = p + own.shift; let share = select(own.share, 1.0, any(o < vec2i(0)) || any(o > vec2i(end)) || own.fresh > 0.5); let q = vec3i(clamp(o, vec2i(0), vec2i(end)), l);
  textureStore(made, vec3i(p, l), mix(textureLoad(before, q, 0), r, share)); textureStore(made, vec3i(p, l + 6), mix(textureLoad(before, q + vec3i(0, 0, 6), 0), g, share)); textureStore(made, vec3i(p, l + 12), mix(textureLoad(before, q + vec3i(0, 0, 12), 0), b, share));
}
