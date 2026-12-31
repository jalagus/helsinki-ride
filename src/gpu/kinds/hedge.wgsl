// A hedge from afar, where its leaves are no longer drawn, as `speckled` in src/world/props.ts. Change both together.
#include "lib/kind.wgsl"
@group(2) @binding(0) var noise: texture_2d<f32>;
fn laid(c: Corner, _t: Thing, q: Point) -> Point { var p = q; p.more = vec4f(c.at, 0.0); return p; }
fn surface(p: Point) -> Surface {
  var s = plainSurface(p); let q = vec2f(p.more.x + p.more.z, p.more.y * 1.3 + p.more.x * 0.2) * 0.5;
  s.colour *= 1.0 + looks[p.look].own[0].x * (textureSample(noise, smooth_, q).b + 0.6 * textureSample(noise, smooth_, q * 3.1).b - 0.85); return s;
}
