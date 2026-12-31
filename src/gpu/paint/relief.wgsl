// Second pass over a surface: which way each point faces, how rough it is, and how much of the sky it sees over its surroundings.
#include "lib/painting.wgsl"
#include "lib/whole.wgsl"
@group(0) @binding(1) var heights: texture_2d<f32>;
@group(0) @binding(2) var roughs: texture_2d<f32>;

@fragment fn fs(@builtin(position) spot: vec4f) -> @location(0) vec4f {
  let px = own.span / own.size; let h = at(spot.xy, vec2f(0.0));
  let dx = (at(spot.xy, vec2f(1.0, 0.0)) - at(spot.xy, vec2f(-1.0, 0.0))) * 2.0 + at(spot.xy, vec2f(1.0, 1.0)) - at(spot.xy, vec2f(-1.0, 1.0)) + at(spot.xy, vec2f(1.0, -1.0)) - at(spot.xy, vec2f(-1.0, -1.0));
  let dy = (at(spot.xy, vec2f(0.0, 1.0)) - at(spot.xy, vec2f(0.0, -1.0))) * 2.0 + at(spot.xy, vec2f(1.0, 1.0)) - at(spot.xy, vec2f(1.0, -1.0)) + at(spot.xy, vec2f(-1.0, 1.0)) - at(spot.xy, vec2f(-1.0, -1.0));
  var n = -vec2f(dx, dy) / (8.0 * px); n /= sqrt(1.0 + dot(n, n));
  var open = 0.0;
  for (var a = 0; a < 12; a++) {
    let d = vec2f(cos(f32(a) * 0.5236), sin(f32(a) * 0.5236)); var up = 0.0;
    for (var k = 1; k <= 6; k++) { let r = f32(k * k) * 0.8 + 0.5; up = max(up, (at(spot.xy, d * r) - h) / (r * px.x)); }
    open += 1.0 - up / sqrt(1.0 + up * up);
  }
  return vec4f(n * 0.5 + 0.5, textureLoad(roughs, vec2i(spot.xy), 0).r, open / 12.0);
}
/** Height in metres `o` points away. The picture goes on at its other side. */
fn at(spot: vec2f, o: vec2f) -> f32 { return textureLoad(heights, vec2i(floor(spot + o)) & vec2i(i32(own.size) - 1), 0).r * own.depth; }
