// Ground of the rough world, painted with the map; the land round about it; its bridges (src/world/sketchDraw.ts). Change both together.
#include "lib/kind.wgsl"
@group(2) @binding(0) var map: texture_2d<f32>;
@group(2) @binding(1) var gone: texture_2d<f32>;
@group(2) @binding(2) var noise: texture_2d<f32>;
#include "lib/rough.wgsl"
/** Keeps half a point of the size that is read away from the rim: `smooth_` wraps round, and the far side of the square would show as a pale line across a lake. */
fn inside(uv: vec2f, size: vec2f) -> vec2f { let wide = max(fwidth(uv) * size, vec2f(1.0)); let rim = min(max(wide.x, wide.y) / size, vec2f(0.5)); return clamp(uv, rim, 1.0 - rim); }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let box = looks[p.look].own[1]; let at = p.place.xz; let broad = textureSample(noise, smooth_, at * 0.017).r; let fine = textureSample(noise, smooth_, at * 0.11).g; let colour = textureSample(map, smooth_, inside((at - box.xy) / box.zw, vec2f(textureDimensions(map)))).rgb;
  if (!left(p)) { discard; } if (looks[p.look].layer == 0u) { s.colour *= colour * (0.50 + 0.22 * broad + 0.24 * fine); } return s;
}
