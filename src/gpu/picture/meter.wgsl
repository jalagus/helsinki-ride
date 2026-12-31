// One point: how much brighter or darker than the hour's own exposure this view should be, following slowly as eyes do. After METER in src/world/post.ts.
#include "picture/shot.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(0) var<uniform> shot: Shot;
@group(0) @binding(1) var small: texture_2d<f32>;
@group(0) @binding(2) var before: texture_2d<f32>;
@group(0) @binding(3) var by: sampler;
@fragment fn main() -> @location(0) vec4f {
  var sum = 0.0; var all = 0.0; let exposure = shot.exposure * 0.5;
  for (var y = 0; y < 10; y++) { for (var x = 0; x < 14; x++) {
    // The middle and the ground count most; the sky alone should not darken everything. Here `uv` counts from the foot.
    let uv = (vec2f(f32(x), f32(y)) + 0.5) / vec2f(14.0, 10.0); let q = uv - vec2f(0.5, 0.42); let w = exp(-dot(q, q) * 5.0) * select(1.0, 0.45, uv.y > 0.62);
    sum += w * log2(clamp(luma(textureSampleLevel(small, by, vec2f(uv.x, 1.0 - uv.y), 0.0).rgb) * exposure, 0.004, 3.0)); all += w;
  } }
  // After dark it stays dark: eyes open up only so far.
  let want = clamp(-0.62 * (sum / all + 1.75), -0.35, mix(1.6, 0.80, ramp(1.2, 1.5, exposure))); if (shot.share >= 1.0) { return vec4f(want, 0.0, 0.0, 1.0); }
  return vec4f(mix(textureLoad(before, vec2i(0), 0).r, want, shot.share), 0.0, 0.0, 1.0);
}
