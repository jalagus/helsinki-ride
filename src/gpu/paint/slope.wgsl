// Second pass over the larger relief: two numbers of slope, height, hollow.
#include "lib/painting.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(1) var heights: texture_2d<f32>;

@fragment fn fs(@builtin(position) spot: vec4f) -> @location(0) vec4f {
  let i = vec2i(spot.xy); let s = own.size / own.span.x / 8.0;
  let x = (at(i, 1, 0) - at(i, -1, 0)) * 2.0 + at(i, 1, 1) - at(i, -1, 1) + at(i, 1, -1) - at(i, -1, -1);
  let y = (at(i, 0, 1) - at(i, 0, -1)) * 2.0 + at(i, 1, 1) - at(i, 1, -1) + at(i, -1, 1) - at(i, -1, -1);
  return vec4f(x * s, y * s, textureLoad(heights, i, 0).rg);
}
fn at(i: vec2i, x: i32, y: i32) -> f32 { return textureLoad(heights, (i + vec2i(x, y)) & vec2i(i32(own.size) - 1), 0).r; }
