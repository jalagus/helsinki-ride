// How much of the sky each place sees, as src/world/skyView.ts works it out for WebGL (its comments say why). First houses are drawn from above and from below, then every point looks past them, hills and crowns.
#include "lib/open.wgsl"
struct Piece { x: vec4f, y: vec4f, z: vec4f, half: f32 } // where it stands, counted from the middle of the square
@group(1) @binding(0) var<uniform> piece: Piece;
@group(1) @binding(2) var<storage, read> clusters: array<vec4u>;
#include "lib/heap.wgsl"
@group(0) @binding(0) var by: sampler;
@group(0) @binding(1) var landMap: texture_2d<f32>;

/** Heights are kept as depth: it finds the highest and the lowest by itself. */
const LOW = -200.0; const TALL = 1000.0;
fn landAt(p: vec2f, half: f32) -> f32 { return textureSampleLevel(landMap, by, ((p + half) / GRID + 0.5) / vec2f(textureDimensions(landMap)), 0.0).r; }

struct House { @builtin(position) at: vec4f, @location(0) place: vec3f, @location(1) paint: vec4f }
fn unfold(e: vec2f) -> vec3f { var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }
fn house(v: u32, k: u32, folded: bool) -> House {
  let c = clusterAt(k); if (v >= c.many * 3u) { return House(vec4f(0.0, 0.0, 0.0, 1.0), vec3f(0.0), vec4f(0.0)); } let a = c.corners + cornerOf(c, v) * c.stride; let p = word(a); let q = word(a + 1u); let k4 = unpack4x8unorm(word(a + 2u));
  let at = vec4f(c.start + vec3f(f32(p & 0xffffu), f32(p >> 16u), f32(q & 0xffffu)) * c.step, 1.0); let n0 = unfold(unpack4x8snorm(q >> 16u).xy); let n = normalize(vec3f(dot(piece.x.xyz, n0), dot(piece.y.xyz, n0), dot(piece.z.xyz, n0)));
  var w = vec3f(dot(piece.x, at), dot(piece.y, at), dot(piece.z, at)); let high = w.y;
  // Walls are folded inwards, so that their colour can be seen from above.
  if (folded) { var up = 0.0; var m = a + 3u; if ((c.has & 3u) != 0u) { m++; } if ((c.has & 4u) != 0u) { up = bitcast<f32>(word(m + 1u)); } let s = normalize(n.xz + 1e-5) * clamp(up, -0.5, 5.0); w.x -= s.x; w.z -= s.y; }
  return House(vec4f(w.x / piece.half, -w.z / piece.half, (high - LOW) / TALL, 1.0), w, vec4f(k4.rgb * k4.rgb, n.y));
}
@vertex fn above(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> House { return house(v, k, false); }
@vertex fn walled(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> House { return house(v, k, true); }
/** The lowest side that faces down, higher than a door. */
@fragment fn under(h: House) { let g = landAt(h.place.xz, piece.half); if (h.paint.a > -0.5 || h.place.y < g + 1.9) { discard; } }
@fragment fn wall(h: House) -> @location(0) vec4f { if (abs(h.paint.a) > 0.3) { discard; } return vec4f(h.paint.rgb, 1.0); }

@group(0) @binding(2) var roofs: texture_depth_2d;
@group(0) @binding(3) var undersides: texture_depth_2d;
@group(0) @binding(4) var free: texture_2d<f32>; // where one can walk
@group(0) @binding(5) var tops: texture_storage_2d<rg32float, write>;
/** The top of the house at a spot and, where one can go beneath it, the height of its underside. */
@compute @workgroup_size(8, 8) fn both(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(roofs))) { return; } let a = textureLoad(roofs, g.xy, 0); let b = textureLoad(undersides, g.xy, 0); let top = select(0.0, a * TALL + LOW, a > 0.0);
  let low = select(-1000.0, select(top - 0.4, b * TALL + LOW, b < 1.0), textureLoad(free, g.xy, 0).r > 0.5 && top > 0.0); textureStore(tops, g.xy, vec4f(top, low, 0.0, 0.0));
}

struct Level { half: f32, height: f32, layer: u32 }
@group(0) @binding(6) var<uniform> own: Level;
@group(0) @binding(7) var top: texture_2d<f32>;
@group(0) @binding(8) var wood: texture_2d<f32>; // highest and lowest leaves, light lost per metre
@group(0) @binding(9) var seen: texture_storage_2d_array<rgba8unorm, write>;
fn spot(p: vec2f) -> vec2i { return clamp(vec2i(floor((p / (2.0 * own.half) + 0.5) * vec2f(textureDimensions(top)))), vec2i(0), vec2i(textureDimensions(top)) - 1); }
fn shut(y: f32, h: vec2f) -> bool { return y < h.r && y > h.g; }
fn hash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
@compute @workgroup_size(8, 8) fn look(@builtin(global_invocation_id) g: vec3u) {
  let size = textureDimensions(seen); if (any(g.xy >= size)) { return; } let here = ((vec2f(g.xy) + 0.5) / vec2f(size) * 2.0 - 1.0) * own.half; let at = vec3f(here.x, landAt(here, own.half) + own.height, here.y); var sum = vec4f(0.0);
  // Inside a house there is nothing to see; such points are filled from their neighbours afterwards.
  if (shut(at.y + 0.3, textureLoad(top, spot(here), 0).rg)) { textureStore(seen, g.xy, own.layer, vec4f(0.0)); return; }
  let turn = hash(vec2f(g.xy) + 0.5 + own.height * 7.0);
  for (var a = 0; a < 8; a++) { for (var e = 0; e < 4; e++) {
    // Even over the half sphere above.
    let phi = (f32(a) + turn + f32(e) * 0.37) * 0.7853982; let up = (f32(e) + 0.5) / 4.0; let across = sqrt(1.0 - up * up); let d = vec3f(cos(phi) * across, up, sin(phi) * across); var free_ = 1.0; var t = 2.2;
    for (var k = 0; k < 14; k++) {
      let p = at + d * t; if (p.y > 95.0) { break; } let i = spot(p.xz); if (p.y < landAt(p.xz, own.half) || shut(p.y, textureLoad(top, i, 0).rg)) { free_ = 0.0; break; }
      let w = textureLoad(wood, i, 0).rgb; if (p.y < w.r && p.y > w.g) { free_ *= exp(-w.b * min(t * 0.32, 7.0)); } t *= 1.32;
    }
    sum += vec4f(d, 1.0) * free_;
  } }
  sum /= 32.0; textureStore(seen, g.xy, own.layer, vec4f(sum.w, sum.xyz * 0.5 + 0.5));
}

@group(0) @binding(10) var raw: texture_2d_array<f32>;
/** Smooth over the coarse sampling, or reach out of a house for the nearest open air. */
@compute @workgroup_size(8, 8) fn fill(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2i(textureDimensions(raw)); let p = vec2i(g.xy); let l = i32(g.z); if (any(p >= size)) { return; } var sum = vec4f(0.0); var all = 0.0; let mine = textureLoad(raw, p, l, 0).a;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let q = p + vec2i(x, y); if (any(q < vec2i(0)) || any(q >= size)) { continue; } let c = textureLoad(raw, q, l, 0); let w = select(exp(-f32(x * x + y * y) * select(0.5, 1.1, mine > 0.0)), 0.0, c.a <= 0.0); sum += c * w; all += w; } }
  textureStore(seen, p, l, select(vec4f(0.35, 0.5, 0.65, 0.5), sum / max(all, 1e-9), all > 0.0));
}
