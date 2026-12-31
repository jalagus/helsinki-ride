// A long lens for film shots: what lies nearer or further than the sharp distance melts into discs. After LENS in src/world/post.ts.
#include "picture/shot.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var by: sampler;
fn depthAt(uv: vec2f) -> f32 { return metres(textureLoad(depth, vec2i(clamp(uv * shot.size.xy, vec2f(0.0), shot.size.xy - 1.0)), 0)); }
fn disc(z: f32) -> f32 { return clamp(shot.blur * 0.011 * abs(1.0 - shot.focus / z), 0.0, 0.011); }
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let uv = at.xy * shot.out.zw; var sum = textureSampleLevel(picture, by, uv, 0.0).rgb; var z = depthAt(uv);
  // The soft rim of something sharp belongs to it, not to what is behind.
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.7854; let d = depthAt(uv + vec2f(cos(a), sin(a)) * 1.5 * shot.size.zw); if (d < z && disc(d) < 0.0012) { z = d; } }
  let mine = disc(z); var all = 1.0; let turn = ign(at.xy, shot.frame) * 6.2832; let tall = shot.size.y * shot.size.z;
  for (var i = 1; i <= 44; i++) {
    let r = 0.011 * sqrt(f32(i) / 44.0); let a = f32(i) * 2.39996 + turn; let q = uv + vec2f(cos(a) * tall, sin(a)) * r;
    // Nothing behind may spill over something sharp in front.
    let d = depthAt(q); var wide = disc(d); if (d > z) { wide = min(wide, mine * 2.0); }
    let w = ramp(r - 0.0012, r + 0.0012, wide); sum += mix(sum / all, textureSampleLevel(picture, by, q, 0.0).rgb, w); all += 1.0;
  }
  return vec4f(sum / all, 1.0);
}
