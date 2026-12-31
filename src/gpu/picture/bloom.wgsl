// Ever smaller and softer copies of the picture (`down`), then added up again from the smallest (`up`, which adds by the blending of its pipeline). After DOWN and UP in src/world/post.ts.
#include "lib/whole.wgsl"
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var by: sampler;
/** The first step holds single very bright points back, or they flicker as large spots. */
override FIRST = false;
fn look(uv: vec2f, x: f32, y: f32, point: vec2f) -> vec3f { let c = textureSampleLevel(picture, by, uv + vec2f(x, y) * point, 0.0).rgb; if (FIRST) { return c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12); } return c; }
@fragment fn down(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(picture)); let p = 1.0 / size; let uv = at.xy / max(floor(size * 0.5), vec2f(1.0));
  let c = look(uv, 0.0, 0.0, p) * 0.125 + (look(uv, -1.0, -1.0, p) + look(uv, 1.0, -1.0, p) + look(uv, -1.0, 1.0, p) + look(uv, 1.0, 1.0, p)) * 0.125
    + (look(uv, -2.0, 0.0, p) + look(uv, 2.0, 0.0, p) + look(uv, 0.0, -2.0, p) + look(uv, 0.0, 2.0, p)) * 0.0625 + (look(uv, -2.0, -2.0, p) + look(uv, 2.0, -2.0, p) + look(uv, -2.0, 2.0, p) + look(uv, 2.0, 2.0, p)) * 0.03125;
  return vec4f(c, 1.0);
}
@group(0) @binding(2) var<uniform> larger: vec4f; // 1 over the size of the copy drawn into
@fragment fn up(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = 1.0 / vec2f(textureDimensions(picture)); let uv = at.xy * larger.xy; var c = vec3f(0.0);
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { c += textureSampleLevel(picture, by, uv + vec2f(f32(x), f32(y)) * p, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))); } }
  return vec4f(c / 16.0, 1.0);
}
